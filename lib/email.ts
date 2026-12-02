/**
 * lib/email.ts
 *
 * Высокоуровневые функции отправки email + HTML-шаблоны.
 * Транспорт (Resend / SMTP) определяется в lib/mailer.ts через env-переменные.
 */

import { sendMail, getFromAddress } from './mailer'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

// Temple: APP_LOCALE=it-IT makes every client email Italian (this install is Italian-only).
const IT = (process.env.APP_LOCALE || '').toLowerCase().startsWith('it')
const tr = (en: string, it: string) => (IT ? it : en)

// ─── Shared layout ────────────────────────────────────────────────────────────

function layout(businessName: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="${IT ? 'it' : 'en'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${businessName}</title>
</head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;">
          <tr>
            <td style="background:#2563eb;padding:20px 32px;">
              <span style="color:#ffffff;font-size:20px;font-weight:700;">${businessName}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${body}
            </td>
          </tr>
          <tr>
            <td style="background:#f9fafb;padding:16px 32px;border-top:1px solid #e5e7eb;">
              <p style="margin:0;font-size:12px;color:#9ca3af;">
                ${tr('Powered by', 'Realizzato con')} <a href="${APP_URL}" style="color:#2563eb;text-decoration:none;">Pronto</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

function btn(text: string, href: string) {
  return `<a href="${href}" style="display:inline-block;margin-top:20px;padding:12px 24px;background:#2563eb;color:#fff;border-radius:8px;font-size:14px;font-weight:600;text-decoration:none;">${text}</a>`
}

function h1(text: string) {
  return `<h1 style="margin:0 0 8px;font-size:22px;font-weight:700;color:#111827;">${text}</h1>`
}

function p(text: string) {
  return `<p style="margin:8px 0;font-size:15px;color:#374151;line-height:1.6;">${text}</p>`
}

function info(rows: [string, string][]) {
  const cells = rows
    .map(
      ([label, value]) => `
    <tr>
      <td style="padding:8px 12px;font-size:14px;color:#6b7280;width:140px;border-bottom:1px solid #f3f4f6;">${label}</td>
      <td style="padding:8px 12px;font-size:14px;color:#111827;font-weight:500;border-bottom:1px solid #f3f4f6;">${value}</td>
    </tr>`
    )
    .join('')
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">${cells}</table>`
}

// ─── Booking confirmation ─────────────────────────────────────────────────────

export async function sendBookingConfirmation(opts: {
  to: string
  clientName: string
  businessName: string
  serviceName: string
  date: string
  time: string
  employeeName?: string
  address?: string
  calendarUrl?: string
}) {
  const body = `
    ${h1(tr('Booking confirmed!', 'Prenotazione confermata!'))}
    ${p(tr(`Hi ${firstName(opts.clientName)}, your appointment is confirmed.`, `Ciao ${firstName(opts.clientName)}, il tuo appuntamento è confermato.`))}
    ${info([
      [tr('Service', 'Servizio'), opts.serviceName],
      [tr('Date', 'Data'), opts.date],
      [tr('Time', 'Ora'), opts.time],
      ...(opts.employeeName ? [[tr('Employee', 'Barbiere'), opts.employeeName] as [string, string]] : []),
      ...(opts.address ? [[tr('Address', 'Indirizzo'), opts.address] as [string, string]] : []),
    ])}
    ${p(tr('See you soon!', 'A presto!'))}
    ${opts.calendarUrl ? p(`<a href="${opts.calendarUrl}" style="color:#2563eb;">${tr('Add to Google Calendar', 'Aggiungi a Google Calendar')}</a>`) : ''}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`Booking confirmed — ${opts.serviceName} at ${opts.time}`, `Prenotazione confermata — ${opts.serviceName} alle ${opts.time}`),
    html: layout(opts.businessName, body),
  })
}

// ─── Reminder ─────────────────────────────────────────────────────────────────

export async function sendReminder(opts: {
  to: string
  clientName: string
  businessName: string
  serviceName: string
  date: string
  time: string
  employeeName?: string
  address?: string
  isOneHour?: boolean
}) {
  const when = opts.isOneHour ? tr('in 1 hour', 'tra 1 ora') : tr('tomorrow', 'domani')
  const body = `
    ${h1(tr(`Reminder: your appointment is ${when}`, `Promemoria: il tuo appuntamento è ${when}`))}
    ${p(tr(`Hi ${firstName(opts.clientName)}, just a friendly reminder about your upcoming appointment.`, `Ciao ${firstName(opts.clientName)}, ti ricordiamo il tuo prossimo appuntamento.`))}
    ${info([
      [tr('Service', 'Servizio'), opts.serviceName],
      [tr('Date', 'Data'), opts.date],
      [tr('Time', 'Ora'), opts.time],
      ...(opts.employeeName ? [[tr('Employee', 'Barbiere'), opts.employeeName] as [string, string]] : []),
      ...(opts.address ? [[tr('Address', 'Indirizzo'), opts.address] as [string, string]] : []),
    ])}
    ${p(tr('We look forward to seeing you!', 'Ti aspettiamo!'))}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`Reminder: ${opts.serviceName} ${when} at ${opts.time}`, `Promemoria: ${opts.serviceName} ${when} alle ${opts.time}`),
    html: layout(opts.businessName, body),
  })
}

// ─── Thank-you ────────────────────────────────────────────────────────────────

export async function sendThankYou(opts: {
  to: string
  clientName: string
  businessName: string
  serviceName: string
  bookingUrl?: string
}) {
  const body = `
    ${h1(tr('Thank you for your visit!', 'Grazie per la visita!'))}
    ${p(tr(`Hi ${firstName(opts.clientName)}, thank you for choosing ${opts.businessName}. We hope to see you again!`, `Ciao ${firstName(opts.clientName)}, grazie per aver scelto ${opts.businessName}. Speriamo di rivederti presto!`))}
    ${p(tr(`You were in for: <strong>${opts.serviceName}</strong>`, `Servizio: <strong>${opts.serviceName}</strong>`))}
    ${opts.bookingUrl ? btn(tr('Book your next appointment', 'Prenota il prossimo appuntamento'), opts.bookingUrl) : ''}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`Thanks for visiting ${opts.businessName}!`, `Grazie per essere passato da ${opts.businessName}!`),
    html: layout(opts.businessName, body),
  })
}

// ─── Re-activation ────────────────────────────────────────────────────────────

export async function sendReactivation(opts: {
  to: string
  clientName: string
  businessName: string
  bookingUrl?: string
}) {
  const body = `
    ${h1(tr('We miss you!', 'Ci manchi!'))}
    ${p(tr(`Hi ${firstName(opts.clientName)}, it's been a while since your last visit to ${opts.businessName}.`, `Ciao ${firstName(opts.clientName)}, è passato un po' dalla tua ultima visita da ${opts.businessName}.`))}
    ${p(tr("We'd love to see you again. Book your next appointment anytime — it only takes a minute.", 'Ci farebbe piacere rivederti. Prenota quando vuoi, ci vuole un minuto.'))}
    ${opts.bookingUrl ? btn(tr('Book now', 'Prenota ora'), opts.bookingUrl) : ''}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`${opts.businessName} misses you — book your next visit`, `${opts.businessName} ti aspetta — prenota la prossima visita`),
    html: layout(opts.businessName, body),
  })
}

// ─── Birthday ─────────────────────────────────────────────────────────────────

export async function sendBirthday(opts: {
  to: string
  clientName: string
  businessName: string
  bookingUrl?: string
}) {
  const body = `
    ${h1(tr('🎂 Happy Birthday!', '🎂 Buon compleanno!'))}
    ${p(tr(`Hi ${firstName(opts.clientName)}, wishing you a wonderful birthday from the whole team at ${opts.businessName}!`, `Ciao ${firstName(opts.clientName)}, tanti auguri di buon compleanno da tutto il team di ${opts.businessName}!`))}
    ${p(tr('To celebrate, come in and treat yourself.', 'Per festeggiare, passa a trovarci e concediti un momento per te.'))}
    ${opts.bookingUrl ? btn(tr('Book a visit', 'Prenota una visita'), opts.bookingUrl) : ''}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`Happy Birthday from ${opts.businessName}! 🎂`, `Buon compleanno da ${opts.businessName}! 🎂`),
    html: layout(opts.businessName, body),
  })
}

// ─── Low-stock alert ──────────────────────────────────────────────────────────

export async function sendLowStockAlert(opts: {
  to: string
  businessName: string
  items: { name: string; quantity: number; unit: string; threshold: number }[]
}) {
  const rows = opts.items.map(
    (i) => [i.name, tr(`${i.quantity} ${i.unit} (threshold: ${i.threshold})`, `${i.quantity} ${i.unit} (soglia: ${i.threshold})`)] as [string, string]
  )
  const body = `
    ${h1(tr('Low-stock alert', 'Scorte in esaurimento'))}
    ${p(tr(`The following items in ${opts.businessName} are running low:`, `Questi prodotti di ${opts.businessName} stanno finendo:`))}
    ${info(rows)}
    ${btn(tr('Go to Inventory', 'Vai al magazzino'), `${APP_URL}/inventory`)}
  `
  return sendMail({
    from: getFromAddress(opts.businessName),
    to: opts.to,
    subject: tr(`Low-stock alert — ${opts.items.length} item${opts.items.length > 1 ? 's' : ''} running low`, `Scorte in esaurimento — ${opts.items.length} ${opts.items.length > 1 ? 'prodotti' : 'prodotto'}`),
    html: layout(opts.businessName, body),
  })
}

// ─── Name helpers ─────────────────────────────────────────────────────────────

/** "KONSTANTIN UMNOV" → "Konstantin Umnov", "kostya" → "Kostya" */
function toTitleCase(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

/** "Konstantin Umnov" → "Konstantin", "kostya" → "Kostya" */
function firstName(name: string): string {
  return toTitleCase(name).split(/\s+/)[0]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Temple: APP_LOCALE=it-IT gives Italian dates/times in WhatsApp, email and Telegram
const DATE_LOCALE = process.env.APP_LOCALE || 'en-US'

export function formatEmailDate(iso: string, timezone = 'UTC') {
  return new Date(iso).toLocaleDateString(DATE_LOCALE, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: timezone,
  })
}

export function formatEmailTime(iso: string, timezone = 'UTC') {
  return new Date(iso).toLocaleTimeString(DATE_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: timezone,
  })
}
