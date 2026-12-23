/**
 * A booking link that offers only some of the office's open times.
 *
 * The office sometimes tells one person "only these two hours this week": a
 * holiday week, an attorney in trial. /book?only=2026-12-23_0930-1030 shows
 * that person the open times inside those windows and nothing else. It only
 * ever takes times away — every time it leaves still has to be open on the
 * hosts' hours and calendars — so the link needs no secret: anybody can already
 * see the full page.
 *
 * Windows are Pacific wall-clock, written `YYYY-MM-DD_HHMM-HHMM`, comma
 * separated. A window that cannot be read is dropped; a link whose windows all
 * fail to read offers nothing rather than everything, so a mistyped link never
 * quietly opens the whole week.
 */

import { DURATION_MINUTES, OFFICE_TIME_ZONE } from './config'
import { zonedToUtc } from './time'
import type { DaySlots, Interval } from './slots'

const WINDOW = /^(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})-(\d{2})(\d{2})$/

export function parseOnly(raw: string | null | undefined, timeZone = OFFICE_TIME_ZONE): Interval[] | null {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const windows: Interval[] = []
  for (const part of text.split(',')) {
    const m = WINDOW.exec(part.trim())
    if (!m) continue
    const [, date, sh, sm, eh, em] = m
    if (+sh > 23 || +eh > 23 || +sm > 59 || +em > 59) continue
    const start = zonedToUtc(date, `${sh}:${sm}`, timeZone)
    const end = zonedToUtc(date, `${eh}:${em}`, timeZone)
    if (Number.isNaN(start.getTime()) || end <= start) continue
    windows.push({ start, end })
  }
  return windows
}

/** The days with only the starts whose whole consultation fits inside a window. */
export function keepInside(days: DaySlots[], windows: Interval[], durationMinutes = DURATION_MINUTES): DaySlots[] {
  const length = durationMinutes * 60_000
  return days.map(day => ({
    date: day.date,
    slots: day.slots.filter(iso => {
      const start = Date.parse(iso)
      return windows.some(w => start >= w.start.getTime() && start + length <= w.end.getTime())
    }),
  }))
}
