/**
 * The office's Inbox: every number the firm texts with, one conversation each.
 *
 * Texts were only readable one client at a time, from that client's row, and a
 * number with no row — somebody who called the office and was texted the intake
 * link — could not be read or answered in the portal at all. Their replies came
 * as an email with no button and no English. The Inbox lists conversations by
 * number, client or not, newest first, and marks the ones whose last word is
 * theirs.
 *
 * Pure: no database, no network. The routes are app/api/admin/inbox.
 */

import type { TwilioMessage } from '@/lib/twilio'
import { phoneKey } from '@/lib/phoneNumber'

export interface Conversation {
  /** The other party, as ten digits. */
  number: string
  /** ISO time of the newest text either way. */
  lastAt: string
  lastBody: string
  lastWay: 'in' | 'out'
  /** Their text is the newest one: nobody at the office has answered it yet. */
  needsReply: boolean
  /** How many of the listed texts are theirs. */
  received: number
  count: number
}

const at = (m: TwilioMessage): string => {
  const t = Date.parse(m.date_sent ?? '') || Date.parse(m.date_created ?? '')
  return Number.isNaN(t) || !t ? '' : new Date(t).toISOString()
}

/**
 * The listings as conversations, newest first.
 *
 * `firm` is the firm's own number, which is one side of every text and never a
 * conversation of its own. `skip` drops numbers that are not conversations with
 * the public — the firm's own staff, whose texts go to Eleanor.
 */
export function toConversations(
  messages: TwilioMessage[],
  firm: string,
  skip: (number: string) => boolean = () => false
): Conversation[] {
  const firmKey = phoneKey(firm)
  const seen = new Set<string>()
  const byNumber = new Map<string, Conversation>()

  for (const m of messages) {
    if (!m?.sid || seen.has(m.sid)) continue
    seen.add(m.sid)
    const way: 'in' | 'out' = String(m.direction ?? '').startsWith('inbound') ? 'in' : 'out'
    const number = phoneKey(way === 'in' ? m.from : m.to)
    if (number.length !== 10 || number === firmKey || skip(number)) continue

    const when = at(m)
    const c = byNumber.get(number) ?? {
      number,
      lastAt: '',
      lastBody: '',
      lastWay: way,
      needsReply: false,
      received: 0,
      count: 0,
    }
    c.count += 1
    if (way === 'in') c.received += 1
    if (when >= c.lastAt) {
      c.lastAt = when
      c.lastBody = String(m.body ?? '')
      c.lastWay = way
    }
    byNumber.set(number, c)
  }

  return Array.from(byNumber.values())
    .map(c => ({ ...c, needsReply: c.lastWay === 'in' }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

/** A number from the address bar, as ten digits, or null when it is not one. */
export function inboxNumber(raw: string): string | null {
  const key = phoneKey(decodeURIComponent(String(raw ?? '')))
  return /^\d{10}$/.test(key) ? key : null
}
