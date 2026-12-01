'use client'

// Temple / Milk Studio: holidays and closures.
// Days listed here disappear from the public booking page and /api/book refuses them.

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Trash2, CalendarOff } from 'lucide-react'

export interface ClosureRow { id: string; start_date: string; end_date: string; reason: string | null }

function fmt(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function ClosuresCard({ businessId, initial }: { businessId: string; initial: ClosureRow[] }) {
  const supabase = createClient()
  const today = new Date().toISOString().slice(0, 10)
  const [rows, setRows] = useState<ClosureRow[]>(initial)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')

  async function add() {
    setError(''); setWarning('')
    const endDate = end || start
    if (!start) { setError('Scegli almeno il giorno di inizio.'); return }
    if (endDate < start) { setError('La fine deve essere uguale o dopo l’inizio.'); return }
    setSaving(true)
    const { data, error: err } = await supabase
      .from('business_closures')
      .insert({ business_id: businessId, start_date: start, end_date: endDate, reason: reason.trim() || null })
      .select('id, start_date, end_date, reason')
      .single()
    if (err || !data) { setSaving(false); setError('Non sono riuscito a salvare, riprova.'); return }

    // Appointments already booked in those days: warn the owner
    const { count } = await supabase
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .in('status', ['pending', 'confirmed'])
      .gte('starts_at', `${start}T00:00:00`)
      .lte('starts_at', `${endDate}T23:59:59`)
    if (count && count > 0) {
      setWarning(`Attenzione: in quei giorni ci sono già ${count} ${count === 1 ? 'appuntamento' : 'appuntamenti'}. Avvisa i clienti e spostali dal calendario.`)
    }

    setRows((r) => [...r, data].sort((a, b) => a.start_date.localeCompare(b.start_date)))
    setStart(''); setEnd(''); setReason(''); setSaving(false)
  }

  async function remove(id: string) {
    await supabase.from('business_closures').delete().eq('id', id)
    setRows((r) => r.filter((x) => x.id !== id))
  }

  const upcoming = rows.filter((r) => r.end_date >= today)

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 mt-6">
      <h2 className="font-semibold text-gray-900 mb-1 flex items-center gap-2"><CalendarOff className="w-4 h-4" /> Ferie e chiusure</h2>
      <p className="text-xs text-gray-500 mb-5">Nei giorni bloccati i clienti non possono prenotare.</p>

      <div className="grid sm:grid-cols-3 gap-3 mb-3">
        <div>
          <label className="text-xs font-medium text-gray-500">Dal</label>
          <DatePicker value={start} onChange={setStart} minDate={today} className="mt-1" />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500">Al (facoltativo)</label>
          <DatePicker value={end} onChange={setEnd} minDate={start || today} className="mt-1" />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500">Motivo (facoltativo)</label>
          <input
            type="text" value={reason} maxLength={80}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ferie"
            className="w-full mt-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
      <Button onClick={add} disabled={saving}>{saving ? 'Salvo…' : 'Blocca giorni'}</Button>
      {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
      {warning && <p className="text-xs text-amber-600 mt-2">{warning}</p>}

      <ul className="mt-5 divide-y divide-gray-100">
        {upcoming.length === 0 && <li className="text-sm text-gray-400 py-2">Nessuna chiusura in programma.</li>}
        {upcoming.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              <span className="font-medium text-gray-900">
                {r.start_date === r.end_date ? fmt(r.start_date) : `${fmt(r.start_date)} → ${fmt(r.end_date)}`}
              </span>
              {r.reason && <span className="text-gray-500"> · {r.reason}</span>}
            </span>
            <button onClick={() => remove(r.id)} className="text-gray-400 hover:text-red-500 p-1" aria-label="Rimuovi chiusura">
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
