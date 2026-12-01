// Temple / Milk Studio: monthly report — who came, who didn't, real vs potential takings.
import { createClient } from '@/lib/supabase/server'
import { Header } from '@/components/layout/header'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { getAuthUser } from '@/lib/auth-user'
import { getBusinessForOwner } from '@/lib/business'
import { computeMonthlyStats, euro } from '@/lib/temple-summary'

const MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre']

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const user = await getAuthUser()
  if (!user) redirect('/login')
  const business = await getBusinessForOwner(user.id)
  if (!business) redirect('/onboarding')

  const tz = business.timezone || 'Europe/Rome'
  const now = new Date()
  const { m } = await searchParams
  const match = /^(\d{4})-(\d{2})$/.exec(m ?? '')
  const year = match ? Number(match[1]) : now.getFullYear()
  const month = match ? Number(match[2]) : now.getMonth() + 1

  const supabase = await createClient()
  const s = await computeMonthlyStats(supabase, business.id, year, month, tz)

  const prev = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`
  const isCurrent = year === now.getFullYear() && month === now.getMonth() + 1
  const realShare = s.potentialRevenue ? Math.round((s.realRevenue / s.potentialRevenue) * 100) : 0

  const tiles = [
    { label: 'Clienti passati', value: String(s.passed), tone: 'text-green-700' },
    { label: 'Non passati', value: `${s.noShow}`, sub: `${s.noShowRate}% delle visite segnate`, tone: 'text-red-600' },
    { label: 'Incasso reale', value: euro(s.realRevenue), tone: 'text-gray-900' },
    { label: 'Se fossero passati tutti', value: euro(s.potentialRevenue), sub: `perso per assenze: ${euro(s.lostRevenue)}`, tone: 'text-gray-500' },
  ]

  return (
    <>
      <Header title="Report mensile" />
      <div className="p-4 md:p-6 max-w-4xl">
        <div className="flex items-center justify-between mb-6">
          <Link href={`/report?m=${prev}`} className="text-sm text-gray-500 hover:text-gray-900">← Mese prima</Link>
          <h2 className="text-lg font-semibold text-gray-900">{MONTHS[month - 1]} {year}</h2>
          {isCurrent ? <span className="w-24" /> : <Link href={`/report?m=${next}`} className="text-sm text-gray-500 hover:text-gray-900">Mese dopo →</Link>}
        </div>

        <div className="grid grid-cols-2 gap-3 mb-6">
          {tiles.map((t) => (
            <div key={t.label} className="bg-white rounded-xl border border-gray-200 p-4">
              <p className="text-xs text-gray-500">{t.label}</p>
              <p className={`text-2xl font-semibold mt-1 ${t.tone}`}>{t.value}</p>
              {t.sub && <p className="text-xs text-gray-400 mt-1">{t.sub}</p>}
            </div>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex justify-between text-xs text-gray-500 mb-2">
            <span>Incassato</span><span>{realShare}% del possibile</span>
          </div>
          <div className="h-3 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-full bg-green-600" style={{ width: `${realShare}%` }} />
          </div>
          {(s.unmarked > 0 || s.cancelled > 0) && (
            <p className="text-xs text-gray-500 mt-3">
              {s.unmarked > 0 && <>{s.unmarked} appuntamenti non ancora segnati. </>}
              {s.cancelled > 0 && <>{s.cancelled} disdetti (non contano nel possibile).</>}
            </p>
          )}
        </div>
      </div>
    </>
  )
}
