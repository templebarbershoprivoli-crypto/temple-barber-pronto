/**
 * lib/whatsapp.ts
 * Meta WhatsApp Cloud API — отправка сообщений клиентам.
 *
 * Requires env vars:
 *   META_WHATSAPP_PHONE_NUMBER_ID  — ID номера отправителя в Meta Dashboard
 *   META_WHATSAPP_ACCESS_TOKEN     — постоянный или временный токен доступа
 */

const BASE = 'https://graph.facebook.com/v23.0'

// ─── Нормализация номера ──────────────────────────────────────────────────────
// WhatsApp требует E.164 без '+': "79001234567", "12025551234" и т.д.

function normalizePhone(phone: string): string {
  return phone.replace(/^\+/, '').replace(/[\s\-().]/g, '')
}

// ─── Отправить текстовое сообщение ────────────────────────────────────────────

export async function sendWhatsAppMessage(
  to: string,
  message: string,
  credentials?: { phoneNumberId: string; accessToken: string }
): Promise<boolean> {
  const phoneNumberId = credentials?.phoneNumberId ?? process.env.META_WHATSAPP_PHONE_NUMBER_ID
  const accessToken = credentials?.accessToken ?? process.env.META_WHATSAPP_ACCESS_TOKEN

  if (!phoneNumberId || !accessToken) return false

  const normalizedTo = normalizePhone(to)
  if (!normalizedTo) return false

  try {
    const res = await fetch(`${BASE}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedTo,
        type: 'text',
        text: { body: message },
      }),
    })
    const json = await res.json()
    if (!res.ok) {
      console.error('[whatsapp] sendMessage error:', json?.error?.message ?? json)
      return false
    }
    return true
  } catch (err) {
    console.error('[whatsapp] sendMessage exception:', err)
    return false
  }
}

// ─── Шаблоны сообщений (plain text, без HTML) ────────────────────────────────

export function tplBookingConfirmation(opts: {
  clientName: string
  serviceName: string
  date: string
  time: string
  businessName: string
  employeeName?: string
  address?: string
}): string {
  const lines = [
    `✅ Booking confirmed!`,
    ``,
    `Hi ${opts.clientName},`,
    `Your appointment has been booked:`,
    ``,
    `Service: ${opts.serviceName}`,
    `Date: ${opts.date} at ${opts.time}`,
  ]
  if (opts.employeeName) lines.push(`Specialist: ${opts.employeeName}`)
  if (opts.address) lines.push(`Address: ${opts.address}`)
  lines.push(``, `See you soon — ${opts.businessName}`)
  return lines.join('\n')
}

export function tplReminder(opts: {
  clientName: string
  serviceName: string
  date: string
  time: string
  businessName: string
  isOneHour?: boolean
}): string {
  const when = opts.isOneHour ? 'in 1 hour ⏰' : 'tomorrow 📅'
  return [
    `🔔 Appointment reminder`,
    ``,
    `Hi ${opts.clientName},`,
    `Your appointment is ${when}:`,
    ``,
    `Service: ${opts.serviceName}`,
    `Date: ${opts.date} at ${opts.time}`,
    ``,
    `See you soon — ${opts.businessName}`,
  ].join('\n')
}

export function tplThankYou(opts: {
  clientName: string
  serviceName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `✅ Thank you for your visit!`,
    ``,
    `Hi ${opts.clientName},`,
    `It was a pleasure seeing you for ${opts.serviceName}.`,
    ``,
    `We look forward to your next visit!`,
  ]
  if (opts.bookingUrl) {
    lines.push(``, `Book your next appointment:`, opts.bookingUrl)
  }
  lines.push(``, `— ${opts.businessName}`)
  return lines.join('\n')
}

export function tplReactivation(opts: {
  clientName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `👋 We miss you, ${opts.clientName}!`,
    ``,
    `It's been a while since your last visit at ${opts.businessName}.`,
    `We'd love to see you again!`,
  ]
  if (opts.bookingUrl) {
    lines.push(``, `Book your appointment:`, opts.bookingUrl)
  }
  return lines.join('\n')
}

export function tplBirthday(opts: {
  clientName: string
  businessName: string
  bookingUrl?: string
}): string {
  const lines = [
    `🎂 Happy Birthday, ${opts.clientName}!`,
    ``,
    `Wishing you a wonderful day from all of us at ${opts.businessName}.`,
    `Treat yourself — you deserve it!`,
  ]
  if (opts.bookingUrl) {
    lines.push(``, `Book a special treat:`, opts.bookingUrl)
  }
  return lines.join('\n')
}

export function tplLowStock(opts: {
  itemName: string
  quantity: number
  unit: string
  threshold: number
}): string {
  return [
    `⚠️ Low stock alert`,
    ``,
    `📦 ${opts.itemName}`,
    `Current: ${opts.quantity} ${opts.unit} (threshold: ${opts.threshold})`,
    ``,
    `Please restock soon.`,
  ].join('\n')
}

// ─── Milk Studio / Temple: template messages (Meta-approved) ─────────────────
//
// Messages started by the business (confirmation, reminders, review request…)
// are only delivered by Meta when sent as an approved template. Free text works
// only inside the 24h window after the client wrote to the business.
// Template body parameters, in order, for each kind:
//   confirmation : {{1}} client name, {{2}} date, {{3}} time
//   reminder_24h : {{1}} client name, {{2}} time
//   reminder_1h  : {{1}} client name
//   review       : {{1}} client name, {{2}} Google review link
//   reactivation : {{1}} client name, {{2}} booking link
//   birthday     : {{1}} client name, {{2}} booking link

export type WaKind = 'confirmation' | 'reminder_24h' | 'reminder_1h' | 'review' | 'reactivation' | 'birthday'

export interface WaBusinessConfig {
  meta_whatsapp_phone_number_id?: string | null
  meta_whatsapp_access_token?: string | null
  wa_template_confirmation?: string | null
  wa_template_reminder?: string | null
  wa_template_reminder_1h?: string | null
  wa_template_thankyou?: string | null
  wa_template_reactivation?: string | null
  wa_template_birthday?: string | null
  wa_template_language?: string | null
}

/** Columns to select from businesses to use sendWhatsAppNotification. */
export const WA_BUSINESS_COLUMNS =
  'meta_whatsapp_phone_number_id, meta_whatsapp_access_token, wa_template_confirmation, wa_template_reminder, wa_template_reminder_1h, wa_template_thankyou, wa_template_reactivation, wa_template_birthday, wa_template_language'

function templateFor(kind: WaKind, biz: WaBusinessConfig): string | null {
  switch (kind) {
    case 'confirmation': return biz.wa_template_confirmation ?? null
    case 'reminder_24h': return biz.wa_template_reminder ?? null
    case 'reminder_1h':  return biz.wa_template_reminder_1h ?? null
    case 'review':       return biz.wa_template_thankyou ?? null
    case 'reactivation': return biz.wa_template_reactivation ?? null
    case 'birthday':     return biz.wa_template_birthday ?? null
  }
}

export async function sendWhatsAppTemplate(
  to: string,
  templateName: string,
  language: string,
  params: string[],
  credentials?: { phoneNumberId: string; accessToken: string }
): Promise<boolean> {
  const phoneNumberId = credentials?.phoneNumberId ?? process.env.META_WHATSAPP_PHONE_NUMBER_ID
  const accessToken = credentials?.accessToken ?? process.env.META_WHATSAPP_ACCESS_TOKEN
  if (!phoneNumberId || !accessToken) return false
  const normalizedTo = normalizePhone(to)
  if (!normalizedTo) return false

  try {
    const res = await fetch(`${BASE}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedTo,
        type: 'template',
        template: {
          name: templateName,
          language: { code: language },
          components: params.length
            ? [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }]
            : [],
        },
      }),
    })
    const json = await res.json()
    if (!res.ok) {
      console.error('[whatsapp] sendTemplate error:', templateName, json?.error?.message ?? json)
      return false
    }
    return true
  } catch (err) {
    console.error('[whatsapp] sendTemplate exception:', err)
    return false
  }
}

/**
 * Sends a notification to a client: the approved template when configured,
 * otherwise the plain-text fallback (delivered by Meta only inside the 24h window).
 */
export async function sendWhatsAppNotification(
  biz: WaBusinessConfig | null | undefined,
  to: string,
  kind: WaKind,
  params: string[],
  fallbackText: string
): Promise<boolean> {
  if (!biz) return false
  const credentials = biz.meta_whatsapp_phone_number_id && biz.meta_whatsapp_access_token
    ? { phoneNumberId: biz.meta_whatsapp_phone_number_id, accessToken: biz.meta_whatsapp_access_token }
    : undefined
  const template = templateFor(kind, biz)
  if (template) {
    return sendWhatsAppTemplate(to, template, biz.wa_template_language || 'it', params, credentials)
  }
  return sendWhatsAppMessage(to, fallbackText, credentials)
}

// ─── Italian plain-text versions (same wording as the Meta templates) ────────

export const itText = {
  confirmation: (name: string, date: string, time: string, shop: string) =>
    `Ciao ${name}, il tuo appuntamento da ${shop} è confermato per ${date} alle ${time}. A presto!`,
  reminder24h: (name: string, time: string, shop: string) =>
    `Ciao ${name}, ti ricordiamo l'appuntamento di domani alle ${time} da ${shop}. Se non riesci a venire, avvisaci qui.`,
  reminder1h: (name: string, shop: string) => `Ciao ${name}, ci vediamo tra un'ora da ${shop}!`,
  review: (name: string, shop: string, url: string) =>
    `Grazie ${name} per essere passato da ${shop}! Se ti sei trovato bene, ci lasci una recensione? ${url}`,
  reactivation: (name: string, shop: string, url: string) =>
    `Ciao ${name}, è un po' che non passi da ${shop}! Prenota il prossimo taglio qui: ${url}`,
  birthday: (name: string, shop: string, url: string) =>
    `Buon compleanno ${name} da tutto ${shop}! Prenota il tuo taglio qui: ${url}`,
}
