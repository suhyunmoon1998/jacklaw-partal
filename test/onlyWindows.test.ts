/**
 * A booking link that offers one person only some of the open times.
 * It can only take times away, and a mistyped link offers nothing.
 */
import { describe, expect, it } from 'vitest'
import { keepInside, parseOnly } from '@/lib/consultations/onlyWindows'

const days = [
  { date: '2026-12-23', slots: ['2026-12-23T17:00:00.000Z', '2026-12-23T17:30:00.000Z', '2026-12-23T18:00:00.000Z', '2026-12-23T18:30:00.000Z'] },
  { date: '2026-12-24', slots: ['2026-12-24T18:30:00.000Z', '2026-12-24T19:00:00.000Z', '2026-12-24T19:30:00.000Z'] },
  { date: '2026-12-28', slots: ['2026-12-28T17:00:00.000Z'] },
]

describe('parseOnly', () => {
  it('reads Pacific windows', () => {
    const w = parseOnly('2026-12-23_0930-1030,2026-12-24_1030-1130')!
    expect(w.map(x => [x.start.toISOString(), x.end.toISOString()])).toEqual([
      ['2026-12-23T17:30:00.000Z', '2026-12-23T18:30:00.000Z'],
      ['2026-12-24T18:30:00.000Z', '2026-12-24T19:30:00.000Z'],
    ])
  })

  it('is no restriction when absent, and nothing when unreadable', () => {
    expect(parseOnly(null)).toBeNull()
    expect(parseOnly('')).toBeNull()
    expect(parseOnly('tomorrow morning')).toEqual([])
    expect(keepInside(days, parseOnly('garbage')!).every(d => d.slots.length === 0)).toBe(true)
  })
})

describe('keepInside', () => {
  it('keeps only starts whose whole consultation fits a window', () => {
    const kept = keepInside(days, parseOnly('2026-12-23_0930-1030,2026-12-24_1030-1130')!)
    expect(kept).toEqual([
      { date: '2026-12-23', slots: ['2026-12-23T17:30:00.000Z', '2026-12-23T18:00:00.000Z'] },
      { date: '2026-12-24', slots: ['2026-12-24T18:30:00.000Z', '2026-12-24T19:00:00.000Z'] },
      { date: '2026-12-28', slots: [] },
    ])
  })

  it('never adds a time that was not open', () => {
    const kept = keepInside([{ date: '2026-12-23', slots: [] }], parseOnly('2026-12-23_0900-1700')!)
    expect(kept[0].slots).toEqual([])
  })
})
