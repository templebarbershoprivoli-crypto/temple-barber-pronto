/**
 * lib/temple-summary.ts — Milk Studio / Temple Barbershop
 *
 * 1. Evening recap on Telegram: at closing time the owner gets every
 *    appointment of the day that is still open, each with two buttons
 *    "✅ Passato" / "❌ Non passato". Appointments from the last 7 days that
 *    were never marked are included too, so nothing is lost.
 * 2. Monthly report: on the 1st of the month the owner gets, for the previous
 *    month, clients who came / did not come and the real vs potential takings.
 *
 * Both are called from /api/cron/notify (every 15 minutes) and deduplicated
 * through notification_log.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { computeEffectiveHours, isDateClosed } from '@/lib/booking-availability'

const TG = 'https://api.telegram.org/bot'

type Logged = (businessId: string, refId: string, type: string) => Promise<boolean>

// ─── Telegram helpers ─────────────────────────────────────────────────────────

export interface InlineButton { text: string; callback_data: string }

export async function tgSend(token: string, chatId: string, text: string, buttons?: InlineButton[][]) {
  const res = await fetch(`${TG}${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
  }).catch(() => null)
  return !!res && (await res.json().catch(() => ({ ok: false }))).ok === true
}

export async function tgEdit(token: string, chatId: string, messageId: number, text: string, buttons?: InlineButton[][]) {
  await fetch(`${TG}${token}/editMessageText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: buttons ?? [] },
    }),
  }).catch(() => null)
}

export async function tgAnswerCallback(token: string, callbackId: string, text: string) {
  await fetch(`${TG}${token}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  }).catch(() => null)
}

// ─── Time helpers (business timezone) ─────────────────────────────────────────

function localParts(d: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  const dowMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const hour = get('hour') === '24' ? '00' : get('hour')
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
    dow: dowMap[get('weekday')] ?? 0,
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
  }
}

export function formatTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

function formatDay(iso: string, tz: string) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function euro(n: number) {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)
}

// ─── Attendance buttons ───────────────────────────────────────────────────────

export function attendanceButtons(appointmentId: string): InlineButton[][] {
  return [[
    { text: '✅ Passato', callback_data: `att:d:${appointmentId}` },
    { text: '❌ Non passato', callback_data: `att:n:${appointmentId}` },
  ]]
}

export function undoButton(appointmentId: string): InlineButton[][] {
  return [[{ text: '↩️ Annulla', callback_data: `att:u:${appointmentId}` }]]
}

export function appointmentLine(a: { starts_at: string; clientName: string; serviceName: string; price: number | null }, tz: string, withDay = false) {
  const when = withDay ? `${formatDay(a.starts_at, tz)} ${formatTime(a.starts_at, tz)}` : formatTime(a.starts_at, tz)
  const price = a.price != null ? ` · ${euro(a.price)}` : ''
  return `<b>${when}</b> — ${escapeHtml(a.clientName)}\n${escapeHtml(a.serviceName)}${price}`
}

// ─── 1. Evening recap ─────────────────────────────────────────────────────────

export async function runDailySummaries(supabase: SupabaseClient, now: Date, logged: Logged): Promise<string[]> {
  const out: string[] = []
  const { data: businesses } = await supabase
    .from('businesses')
    .select('id, timezone, telegram_bot_token, telegram_chat_id, daily_summary_enabled')
    .not('telegram_bot_token', 'is', null)
    .not('telegram_chat_id', 'is', null)

  for (const biz of businesses ?? []) {
    if (biz.daily_summary_enabled === false) continue
    const tz = biz.timezone || 'Europe/Rome'
    const local = localParts(now, tz)

    const [{ data: hours }, { data: closures }] = await Promise.all([
      supabase.from('business_hours').select('day_of_week, is_open, open_time, close_time, break_start, break_end').eq('business_id', biz.id),
      supabase.from('business_closures').select('start_date, end_date').eq('business_id', biz.id).lte('start_date', local.date).gte('end_date', local.date),
    ])
    const day = computeEffectiveHours(hours ?? []).find((h) => h.day_of_week === local.dow)
    if (!day || !day.is_open || isDateClosed(local.date, closures)) continue
    if (local.time < day.close_time) continue

    if (!await logged(biz.id, `${biz.id}_summary_${local.date}`, 'daily_summary')) continue

    const since = new Date(now.getTime() - 7 * 86400_000).toISOString()
    const { data: appts } = await supabase
      .from('appointments')
      .select('id, starts_at, price, status, clients(name), services(name, price)')
      .eq('business_id', biz.id)
      .in('status', ['pending', 'confirmed'])
      .gte('starts_at', since)
      .lte('starts_at', now.toISOString())
      .order('starts_at')

    const token = biz.telegram_bot_token as string
    const chat = biz.telegram_chat_id as string
    const list = appts ?? []

    if (list.length === 0) {
      await tgSend(token, chat, `🌙 <b>Riepilogo di oggi</b>\n\nTutti gli appuntamenti sono già segnati. Buona serata!`)
      out.push(`daily_summary:${biz.id}:0`)
      continue
    }

    await tgSend(token, chat,
      `🌙 <b>Riepilogo di oggi</b>\n\nSegna chi è passato: ${list.length} ${list.length === 1 ? 'appuntamento' : 'appuntamenti'} da confermare.`)

    for (const a of list) {
      const client = (a.clients as unknown as { name: string } | null)?.name ?? 'Cliente'
      const service = a.services as unknown as { name: string; price: number | null } | null
      const isToday = localParts(new Date(a.starts_at), tz).date === local.date
      await tgSend(token, chat,
        appointmentLine({ starts_at: a.starts_at, clientName: client, serviceName: service?.name ?? '—', price: a.price ?? service?.price ?? null }, tz, !isToday),
        attendanceButtons(a.id))
    }
    out.push(`daily_summary:${biz.id}:${list.length}`)
  }
  return out
}

// ─── 2. Monthly report ────────────────────────────────────────────────────────

export interface MonthlyStats {
  from: string
  to: string
  passed: number
  noShow: number
  cancelled: number
  unmarked: number
  realRevenue: number
  potentialRevenue: number
  lostRevenue: number
  noShowRate: number
}

/** Stats for one calendar month (YYYY, 1-12) in the business timezone. */
export async function computeMonthlyStats(supabase: SupabaseClient, businessId: string, year: number, month: number, tz = 'Europe/Rome'): Promise<MonthlyStats> {
  // Month bounds: a few hours of slack, then exact filtering in the business timezone
  const from = new Date(Date.UTC(year, month - 1, 1) - 14 * 3600_000).toISOString()
  const to = new Date(Date.UTC(year, month, 1) + 14 * 3600_000).toISOString()
  const { data } = await supabase
    .from('appointments')
    .select('starts_at, status, price, services(price)')
    .eq('business_id', businessId)
    .gte('starts_at', from)
    .lt('starts_at', to)

  const key = `${year}-${String(month).padStart(2, '0')}`
  const rows = (data ?? []).filter((a) => localParts(new Date(a.starts_at), tz).date.startsWith(key))
  const priceOf = (a: (typeof rows)[number]) => Number(a.price ?? (a.services as unknown as { price: number | null } | null)?.price ?? 0)

  let passed = 0, noShow = 0, cancelled = 0, unmarked = 0, real = 0, lost = 0, open = 0
  for (const a of rows) {
    if (a.status === 'completed') { passed++; real += priceOf(a) }
    else if (a.status === 'no_show') { noShow++; lost += priceOf(a) }
    else if (a.status === 'cancelled') cancelled++
    else { unmarked++; open += priceOf(a) }
  }
  const marked = passed + noShow
  return {
    from: `${key}-01`, to: key,
    passed, noShow, cancelled, unmarked,
    realRevenue: real,
    potentialRevenue: real + lost + open,
    lostRevenue: lost,
    noShowRate: marked ? Math.round((noShow / marked) * 100) : 0,
  }
}

const MONTHS_IT = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']

export function monthlyReportText(s: MonthlyStats, year: number, month: number) {
  return [
    `📊 <b>Report di ${MONTHS_IT[month - 1]} ${year}</b>`,
    ``,
    `✅ Clienti passati: <b>${s.passed}</b>`,
    `❌ Non passati: <b>${s.noShow}</b> (${s.noShowRate}%)`,
    ...(s.cancelled ? [`🚫 Disdetti: ${s.cancelled}`] : []),
    ...(s.unmarked ? [`⚪ Non segnati: ${s.unmarked}`] : []),
    ``,
    `💶 Incasso reale: <b>${euro(s.realRevenue)}</b>`,
    `💭 Se fossero passati tutti: ${euro(s.potentialRevenue)}`,
    `📉 Perso per assenze: ${euro(s.lostRevenue)}`,
  ].join('\n')
}

export async function runMonthlyReports(supabase: SupabaseClient, now: Date, logged: Logged): Promise<string[]> {
  const out: string[] = []
  const { data: businesses } = await supabase
    .from('businesses')
    .select('id, timezone, telegram_bot_token, telegram_chat_id')
    .not('telegram_bot_token', 'is', null)
    .not('telegram_chat_id', 'is', null)

  for (const biz of businesses ?? []) {
    const tz = biz.timezone || 'Europe/Rome'
    const local = localParts(now, tz)
    if (local.day !== 1 || local.time < '09:00') continue
    const year = local.month === 1 ? local.year - 1 : local.year
    const month = local.month === 1 ? 12 : local.month - 1
    const ref = `${biz.id}_month_${year}-${String(month).padStart(2, '0')}`
    if (!await logged(biz.id, ref, 'monthly_report')) continue

    const stats = await computeMonthlyStats(supabase, biz.id, year, month, tz)
    await tgSend(biz.telegram_bot_token as string, biz.telegram_chat_id as string, monthlyReportText(stats, year, month))
    out.push(`monthly_report:${biz.id}:${year}-${month}`)
  }
  return out
}
