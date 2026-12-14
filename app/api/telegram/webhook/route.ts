/**
 * POST /api/telegram/webhook?bid={businessId}
 *
 * Telegram присылает сюда все сообщения боту.
 *
 * Flows:
 *  /start own_{token}   → owner connects (ONLY way): one-time token from Settings → Notifications, see lib/owner-chat-link.ts
 *  /start client_{uuid} → client opt-in, saves chat_id to clients.telegram_id
 *  /start (bare / other)→ changes nothing, explains the bot
 *  /link {phone}        → fallback: client links by phone number
 *  /today               → owner: appointments today
 *  /help                → command list
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { sendTelegramMessage, verifyTelegramWebhookSecret } from '@/lib/telegram'
import { parseStartCommand, classifyStartParam, verifyOwnerLinkToken, claimOwnerChat } from '@/lib/owner-chat-link'
import { botStrings, fillBotText, escapeHtml, resolveBotLocale, settingsNotificationsPath } from '@/lib/owner-link-strings'
import { tgAnswerCallback, tgEdit, appointmentLine, attendanceButtons, undoButton } from '@/lib/temple-summary'

function toTitleCase(name: string): string {
  return name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
}

export async function POST(req: NextRequest) {
  try {
    const businessId = req.nextUrl.searchParams.get('bid')
    if (!businessId) return NextResponse.json({ ok: false }, { status: 400 })

    // businessId is public (it's embedded in the booking-page URL), so without
    // this check anyone on the internet could POST a forged update straight to
    // this endpoint — no Telegram account or bot interaction required at all.
    // Telegram echoes back the secret_token registered in setWebhook via this
    // header on every real update.
    const secretHeader = req.headers.get('x-telegram-bot-api-secret-token')
    if (!verifyTelegramWebhookSecret(businessId, secretHeader)) {
      return NextResponse.json({ ok: false }, { status: 401 })
    }

    const body = await req.json()

    // ── Temple: buttons "Passato / Non passato" from the evening recap ────────
    if (body?.callback_query) {
      return handleAttendanceCallback(businessId, body.callback_query)
    }

    const message = body?.message
    if (!message) return NextResponse.json({ ok: true })

    const chatId = String(message.chat?.id)
    const text: string = message.text ?? ''
    const firstName: string = message.from?.first_name ?? 'there'

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

    const { data: biz } = await supabase
      .from('businesses')
      .select('id, name, notification_language, telegram_bot_token, telegram_chat_id')
      .eq('id', businessId)
      .single()

    if (!biz?.telegram_bot_token) return NextResponse.json({ ok: true })

    // ── /start ────────────────────────────────────────────────────────────────
    // /start, /start@Bot and /start <param> are the command; /startfoo is not (an unknown command).
    const start = parseStartCommand(text)
    if (start) {
      const intent = classifyStartParam(start.param)

      // Client opt-in: /start client_{uuid}
      if (intent.kind === 'client') {
        const clientId = intent.clientId
        {
          const { data: client } = await supabase
            .from('clients')
            .select('id, name, phone, email')
            .eq('id', clientId)
            .eq('business_id', businessId)
            .maybeSingle()

          if (client) {
            // Update this client and any duplicate records with the same phone/email
            // so one /start press covers all bookings made with the same contact info
            if (client.phone) {
              await supabase
                .from('clients')
                .update({ telegram_id: chatId })
                .eq('business_id', businessId)
                .eq('phone', client.phone)
            } else if (client.email) {
              await supabase
                .from('clients')
                .update({ telegram_id: chatId })
                .eq('business_id', businessId)
                .eq('email', client.email)
            } else {
              await supabase
                .from('clients')
                .update({ telegram_id: chatId })
                .eq('id', clientId)
            }

            await sendTelegramMessage(
              biz.telegram_bot_token,
              chatId,
              [
                `✅ Hi ${toTitleCase(client.name)}!`,
                ``,
                `Ora sei collegato a <b>${biz.name}</b>.`,
                `Qui riceverai in automatico i promemoria degli appuntamenti.`,
                ``,
                `A presto! 👋`,
              ].join('\n')
            )
          } else {
            await sendTelegramMessage(
              biz.telegram_bot_token,
              chatId,
              `❌ Link non valido. Usa il link che trovi nella conferma della prenotazione.`
            )
          }
          return NextResponse.json({ ok: true })
        }
      }
      if (intent.kind === 'client_invalid') {
        // A mangled or hand-typed link: "link not found". Never an owner connect.
        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          `❌ Link non valido. Usa il link che trovi nella conferma della prenotazione.`
        )
        return NextResponse.json({ ok: true })
      }

      const ownerConnected = [
        `👋 Ciao ${firstName}!`,
        ``,
        `Ora sei collegato a <b>${biz.name}</b> su Pronto.`,
        ``,
        `Qui riceverai:`,
        `• 📅 Le nuove prenotazioni`,
        `• 🔔 I promemoria degli appuntamenti`,
        `• 🌙 Il riepilogo serale con Passato / Non passato`,
        `• 📊 Il report del mese`,
        ``,
        `Scrivi /help per vedere i comandi.`,
      ].join('\n')
      const currentOwnerChat = biz.telegram_chat_id || null
      const lang = resolveBotLocale(biz.notification_language)

      // Owner connect: ONLY with a valid one-time own_ token issued by the dashboard (lib/owner-chat-link.ts).
      // Valid = our signature, not expired, and still the chat id it was issued against; the write is a
      // compare-and-set on that value, so a second use or a race cannot rebind the chat.
      if (intent.kind === 'owner') {
        const check = verifyOwnerLinkToken(intent.token, { channel: 'telegram', businessId, currentChatId: currentOwnerChat })
        const claimed =
          check === 'ok' &&
          (await claimOwnerChat(supabase, { businessId, column: 'telegram_chat_id', expected: currentOwnerChat, chatId }))
        if (!claimed) {
          await sendTelegramMessage(
            biz.telegram_bot_token,
            chatId,
            fillBotText(botStrings[lang].ownerLinkExpired, { settingsPath: await settingsNotificationsPath(lang) })
          )
          return NextResponse.json({ ok: true })
        }
        await sendTelegramMessage(biz.telegram_bot_token, chatId, ownerConnected)
        return NextResponse.json({ ok: true })
      }

      // Bare /start (or one with a parameter we do not know). It changes NOTHING. The connected owner chat gets the
      // connection summary back; anyone else (most likely a client) is told what this bot is and how to get reminders.
      if (currentOwnerChat && chatId === currentOwnerChat) {
        await sendTelegramMessage(biz.telegram_bot_token, chatId, ownerConnected)
      } else {
        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          fillBotText(botStrings[lang].startBare, {
            business: escapeHtml(biz.name),
            settingsPath: await settingsNotificationsPath(lang),
          })
        )
      }
      return NextResponse.json({ ok: true })
    }

    // ── /link {phone} — fallback client opt-in by phone number ────────────────
    if (text.startsWith('/link')) {
      const phone = text.replace('/link', '').trim()
      if (!phone) {
        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          `Scrivi anche il tuo numero di telefono.\nEsempio: /link +39 333 123 4567`
        )
        return NextResponse.json({ ok: true })
      }

      const { data: clients } = await supabase
        .from('clients')
        .select('id, name')
        .eq('business_id', businessId)
        .eq('phone', phone)

      if (clients && clients.length > 0) {
        // Update all records with this phone (covers duplicate client entries)
        await supabase
          .from('clients')
          .update({ telegram_id: chatId })
          .eq('business_id', businessId)
          .eq('phone', phone)

        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          `✅ Ciao ${toTitleCase(clients[0].name)}! Telegram collegato: qui riceverai i promemoria degli appuntamenti.`
        )
      } else {
        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          `❌ Numero non trovato. Usa lo stesso numero che hai dato quando hai prenotato.`
        )
      }
      return NextResponse.json({ ok: true })
    }

    // ── /today — appointments today (owner only) ───────────────────────────────
    // chatId must be the already-connected owner chat — otherwise anyone who
    // messages this bot (or, before the secret_token check above, anyone who
    // knew the public businessId) could pull the day's schedule (client names
    // + services) for a business they have no relationship with.
    if (text.startsWith('/today') && chatId === biz.telegram_chat_id) {
      const today = new Date()
      const start = new Date(today.setHours(0, 0, 0, 0)).toISOString()
      const end = new Date(today.setHours(23, 59, 59, 999)).toISOString()

      const { data: appts } = await supabase
        .from('appointments')
        .select('starts_at, status, clients(name), services(name)')
        .eq('business_id', businessId)
        .gte('starts_at', start)
        .lte('starts_at', end)
        .order('starts_at')

      if (!appts || appts.length === 0) {
        await sendTelegramMessage(biz.telegram_bot_token, chatId, '📅 Oggi nessun appuntamento.')
      } else {
        const statusEmoji: Record<string, string> = {
          confirmed: '🔵', pending: '🟡', completed: '🟢', cancelled: '🔴', no_show: '❌',
        }
        const lines = appts.map((a) => {
          const time = new Date(a.starts_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Rome' })
          const rawName = (a.clients as unknown as { name: string } | null)?.name ?? 'Senza prenotazione'
          const client = toTitleCase(rawName)
          const service = (a.services as unknown as { name: string } | null)?.name ?? '—'
          return `${statusEmoji[a.status] ?? '⚪'} ${time} — ${client} (${service})`
        })
        const statuses = new Set(appts.map((a) => a.status))
        const legend = [
          '🔵 Confermato',
          '🟢 Passato',
          ...(statuses.has('cancelled') ? ['🔴 Annullato'] : []),
        ].join('  ')
        await sendTelegramMessage(
          biz.telegram_bot_token,
          chatId,
          `📅 <b>Appuntamenti di oggi (${appts.length})</b>\n\n${lines.join('\n')}\n\n${legend}`
        )
      }
      return NextResponse.json({ ok: true })
    }

    // ── /help ─────────────────────────────────────────────────────────────────
    if (text.startsWith('/help')) {
      await sendTelegramMessage(
        biz.telegram_bot_token,
        chatId,
        [
          `<b>Comandi disponibili:</b>`,
          ``,
          `/today — appuntamenti di oggi (solo titolare)`,
          `/link {telefono} — collega Telegram alla tua scheda cliente`,
          `  Esempio: /link +39 333 123 4567`,
          `/help — questo messaggio`,
        ].join('\n')
      )
      return NextResponse.json({ ok: true })
    }

    // Fallback
    if (biz.telegram_chat_id === chatId) {
      await sendTelegramMessage(biz.telegram_bot_token, chatId, 'Scrivi /help per vedere i comandi.')
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[telegram/webhook]', err)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}

// ─── Temple: attendance buttons ───────────────────────────────────────────────
// callback_data: att:d:{id} = passato, att:n:{id} = non passato, att:u:{id} = annulla
async function handleAttendanceCallback(
  businessId: string,
  cq: { id: string; data?: string; message?: { message_id: number; chat: { id: number | string } } }
) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: biz } = await supabase
    .from('businesses')
    .select('id, timezone, telegram_bot_token, telegram_chat_id')
    .eq('id', businessId)
    .single()
  if (!biz?.telegram_bot_token) return NextResponse.json({ ok: true })

  const token = biz.telegram_bot_token as string
  const chatId = String(cq.message?.chat?.id ?? '')
  // Only the connected owner chat may change appointments
  if (!chatId || chatId !== biz.telegram_chat_id) {
    await tgAnswerCallback(token, cq.id, 'Non autorizzato')
    return NextResponse.json({ ok: true })
  }

  const m = /^att:([dnu]):([0-9a-f-]{36})$/.exec(cq.data ?? '')
  if (!m) {
    await tgAnswerCallback(token, cq.id, 'Comando non valido')
    return NextResponse.json({ ok: true })
  }
  const [, action, appointmentId] = m
  const status = action === 'd' ? 'completed' : action === 'n' ? 'no_show' : 'confirmed'

  const { data: appt } = await supabase
    .from('appointments')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', appointmentId)
    .eq('business_id', businessId)
    .select('id, starts_at, price, clients(name), services(name, price)')
    .maybeSingle()

  if (!appt) {
    await tgAnswerCallback(token, cq.id, 'Appuntamento non trovato')
    return NextResponse.json({ ok: true })
  }

  const tz = biz.timezone || 'Europe/Rome'
  const service = appt.services as unknown as { name: string; price: number | null } | null
  const line = appointmentLine({
    starts_at: appt.starts_at,
    clientName: (appt.clients as unknown as { name: string } | null)?.name ?? 'Cliente',
    serviceName: service?.name ?? '—',
    price: appt.price ?? service?.price ?? null,
  }, tz)

  if (cq.message) {
    if (action === 'u') {
      await tgEdit(token, chatId, cq.message.message_id, line, attendanceButtons(appointmentId))
    } else {
      const label = action === 'd' ? '✅ Passato' : '❌ Non passato'
      await tgEdit(token, chatId, cq.message.message_id, `${line}\n\n${label}`, undoButton(appointmentId))
    }
  }
  await tgAnswerCallback(token, cq.id, action === 'd' ? 'Segnato come passato' : action === 'n' ? 'Segnato come non passato' : 'Annullato')
  return NextResponse.json({ ok: true })
}
