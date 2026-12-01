import { describe, it, expect } from 'vitest'
import { isDateClosed } from '@/lib/booking-availability'
import { monthlyReportText, attendanceButtons } from '@/lib/temple-summary'

describe('isDateClosed (ferie/chiusure)', () => {
  const closures = [{ start_date: '2026-12-24', end_date: '2026-12-27' }, { start_date: '2027-01-06', end_date: '2027-01-06' }]
  it('blocks days inside a range, ends included', () => {
    expect(isDateClosed('2026-12-24', closures)).toBe(true)
    expect(isDateClosed('2026-12-27', closures)).toBe(true)
    expect(isDateClosed('2027-01-06', closures)).toBe(true)
  })
  it('leaves other days open', () => {
    expect(isDateClosed('2026-12-23', closures)).toBe(false)
    expect(isDateClosed('2026-12-28', closures)).toBe(false)
    expect(isDateClosed('2027-01-06', [])).toBe(false)
    expect(isDateClosed('2027-01-06', null)).toBe(false)
  })
})

describe('Telegram recap', () => {
  it('buttons fit Telegram 64-byte callback limit', () => {
    const id = '123e4567-e89b-12d3-a456-426614174000'
    for (const b of attendanceButtons(id)[0]) expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64)
  })
  it('monthly text shows real and potential takings', () => {
    const txt = monthlyReportText({ from: '2026-11-01', to: '2026-11', passed: 80, noShow: 8, cancelled: 2, unmarked: 0, realRevenue: 1600, potentialRevenue: 1760, lostRevenue: 160, noShowRate: 9 }, 2026, 11)
    expect(txt).toContain('novembre 2026')
    expect(txt).toContain('80')
    expect(txt).toContain('9%')
  })
})
