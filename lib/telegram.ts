/**
 * lib/telegram.ts
 * Telegram Bot API — отправка сообщений и регистрация вебхука.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

const BASE = 'https://api.telegram.org/bot'

// ─── Подпись вебхука ───────────────────────────────────────────────────────────
// Telegram сам не подписывает апдейты, но setWebhook принимает secret_token —
// значение, которое Telegram затем кладёт в заголовок
// X-Telegram-Bot-Api-Secret-Token каждого запроса на этот URL. Без сверки этого
// значения /api/telegram/webhook?bid=<businessId> принимает POST от кого угодно
// в интернете (businessId — публичный, уходит на страницу записи), а не только
// от настоящего Telegram. Секрет выводится детерминированно из businessId +
// серверного ключа — так set-webhook (при подключении) и webhook (при приёме)
// всегда согласны, без отдельной колонки в БД.
function webhookSigningKey(): string {
  const key = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!key) throw new Error('TELEGRAM_WEBHOOK_SECRET is not set')
  return key
}

/** secret_token для конкретного бизнеса, передаётся в setWebhook. */
export function telegramWebhookSecretToken(businessId: string): string {
  // hex — гарантированно укладывается в разрешённый Telegram алфавит A-Z a-z 0-9 _ -
  return createHmac('sha256', webhookSigningKey()).update(businessId).digest('hex')
}

/** Сверяет заголовок X-Telegram-Bot-Api-Secret-Token входящего запроса. */
export function verifyTelegramWebhookSecret(businessId: string, headerValue: string | null): boolean {
  if (!headerValue) return false
  try {
    const expected = Buffer.from(telegramWebhookSecretToken(businessId))
    const actual = Buffer.from(headerValue)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

// ─── Отправить текстовое сообщение ────────────────────────────────────────────

export async function sendTelegramMessage(
  token: string,
  chatId: string,
  text: string,
  parseMode: 'HTML' | 'Markdown' = 'HTML'
): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: parseMode,
        disable_web_page_preview: true,
      }),
    })
    const json = await res.json()
    if (!json.ok) {
      console.error('[telegram] sendMessage error:', json.description)
      return false
    }
    return true
  } catch (err) {
    console.error('[telegram] sendMessage exception:', err)
    return false
  }
}

// ─── Зарегистрировать вебхук ───────────────────────────────────────────────────

export async function setTelegramWebhook(
  token: string,
  webhookUrl: string,
  secretToken: string
): Promise<{ ok: boolean; description?: string }> {
  try {
    const res = await fetch(`${BASE}${token}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: webhookUrl, secret_token: secretToken, allowed_updates: ['message', 'callback_query'] }),
    })
    return await res.json()
  } catch (err) {
    return { ok: false, description: String(err) }
  }
}

// ─── Получить информацию о боте ───────────────────────────────────────────────

export async function getTelegramBotInfo(
  token: string
): Promise<{ ok: boolean; result?: { username: string; first_name: string } }> {
  try {
    const res = await fetch(`${BASE}${token}/getMe`)
    return await res.json()
  } catch {
    return { ok: false }
  }
}

// ─── Шаблоны сообщений ────────────────────────────────────────────────────────

export function tplNewBooking(opts: {
  clientName: string
  serviceName: string
  date: string
  time: string
  employeeName?: string
  source?: string
}): string {
  const source = opts.source === 'online' ? ' 🌐 online' : ''
  return [
    `📅 <b>Nuova prenotazione${source}</b>`,
    ``,
    `👤 Cliente: ${opts.clientName}`,
    `✂️ Servizio: ${opts.serviceName}`,
    `🕐 ${opts.date} alle ${opts.time}`,
    opts.employeeName ? `👷 Barbiere: ${opts.employeeName}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

export function tplReminder(opts: {
  clientName: string
  serviceName: string
  date: string
  time: string
  isOneHour?: boolean
}): string {
  const when = opts.isOneHour ? 'tra 1 ora ⏰' : 'domani 📅'
  return [
    `🔔 <b>Appuntamento ${when}</b>`,
    ``,
    `👤 ${opts.clientName}`,
    `✂️ ${opts.serviceName}`,
    `🕐 ${opts.date} alle ${opts.time}`,
  ].join('\n')
}

export function tplLowStock(opts: {
  itemName: string
  quantity: number
  unit: string
  threshold: number
}): string {
  return [
    `⚠️ <b>Scorte in esaurimento</b>`,
    ``,
    `📦 ${opts.itemName}`,
    `Disponibili: <b>${opts.quantity} ${opts.unit}</b> (soglia: ${opts.threshold})`,
  ].join('\n')
}

export function tplThankYou(opts: {
  clientName: string
  serviceName: string
}): string {
  return [
    `✅ <b>Visita completata</b>`,
    ``,
    `👤 ${opts.clientName}`,
    `✂️ ${opts.serviceName}`,
    `Messaggio di ringraziamento inviato al cliente.`,
  ].join('\n')
}

export function tplReactivation(opts: {
  clientName: string
}): string {
  return [
    `📤 <b>Riattivazione inviata</b>`,
    ``,
    `👤 ${opts.clientName}`,
    `Abbiamo invitato il cliente a tornare dopo 30 giorni senza visite.`,
  ].join('\n')
}

export function tplBirthday(opts: {
  clientName: string
}): string {
  return [
    `🎂 <b>Auguri di compleanno inviati</b>`,
    ``,
    `👤 ${opts.clientName}`,
    `Oggi gli abbiamo mandato gli auguri.`,
  ].join('\n')
}

// ─── Шаблоны для клиентов ─────────────────────────────────────────────────────

export function tplReminderClient(opts: {
  clientName: string
  serviceName: string
  date: string
  time: string
  businessName: string
  address?: string
  isOneHour?: boolean
}): string {
  const when = opts.isOneHour ? 'tra 1 ora ⏰' : 'domani 📅'
  const lines = [
    `🔔 <b>Promemoria appuntamento ${when}</b>`,
    ``,
    `👤 ${opts.clientName}`,
    `✂️ ${opts.serviceName}`,
    `🕐 ${opts.date} alle ${opts.time}`,
    `🏠 ${opts.businessName}`,
  ]
  if (opts.address) lines.push(`📍 ${opts.address}`)
  return lines.join('\n')
}

export function tplThankYouClient(opts: {
  clientName: string
  serviceName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `✅ <b>Grazie per la visita, ${opts.clientName}!</b>`,
    ``,
    `✂️ ${opts.serviceName}`,
    `🏠 ${opts.businessName}`,
    ``,
    `Ti aspettiamo presto!`,
  ]
  if (opts.bookingUrl) lines.push(``, `📅 Prenota di nuovo: ${opts.bookingUrl}`)
  return lines.join('\n')
}

export function tplReactivationClient(opts: {
  clientName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `👋 <b>${opts.clientName}, è da un po' che non ci vediamo!</b>`,
    ``,
    `Torna da ${opts.businessName}, ti aspettiamo!`,
  ]
  if (opts.bookingUrl) lines.push(``, `📅 Prenota ora: ${opts.bookingUrl}`)
  return lines.join('\n')
}

export function tplBirthdayClient(opts: {
  clientName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `🎂 <b>Buon compleanno, ${opts.clientName}!</b>`,
    ``,
    `Tanti auguri da tutto il team di ${opts.businessName}! 🎉`,
  ]
  if (opts.bookingUrl) lines.push(``, `🎁 Concediti un regalo: ${opts.bookingUrl}`)
  return lines.join('\n')
}
