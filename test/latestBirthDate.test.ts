import { describe, expect, it } from 'vitest'
import { latestBirthDate, withoutImpossibleBirthDate } from '@/lib/birthDate'

describe('latestBirthDate', () => {
  it('is fourteen years before today, so today itself is never a date of birth', () => {
    const today = new Date(2026, 11, 9)
    expect(latestBirthDate(today)).toBe('2012-12-09')
    expect('2026-12-09' > latestBirthDate(today)).toBe(true)
    expect('1975-04-02' > latestBirthDate(today)).toBe(false)
  })
})

describe('withoutImpossibleBirthDate', () => {
  const today = new Date(2026, 11, 9)
  it("empties today's date and keeps every other answer", () => {
    expect(withoutImpossibleBirthDate({ dob: '2026-12-09', name: 'x' }, today)).toEqual({ dob: '', name: 'x' })
  })
  it('keeps a real date of birth, and answers with none', () => {
    const real = { dob: '1975-04-02' }
    expect(withoutImpossibleBirthDate(real, today)).toBe(real)
    const none = { name: 'x' }
    expect(withoutImpossibleBirthDate(none, today)).toBe(none)
  })
})
