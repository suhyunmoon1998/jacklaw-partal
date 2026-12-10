import { describe, expect, it } from 'vitest'
import { latestBirthDate } from '@/components/QuestionField'

describe('latestBirthDate', () => {
  it('is fourteen years before today, so today itself is never a date of birth', () => {
    const today = new Date(2026, 11, 9)
    expect(latestBirthDate(today)).toBe('2012-12-09')
    expect('2026-12-09' > latestBirthDate(today)).toBe(true)
    expect('1975-04-02' > latestBirthDate(today)).toBe(false)
  })
})
