/**
 * The texts between the office and one client, and the office's answer to them.
 *
 * A client's text reached the office only as an email that said "somebody at
 * the office needs to answer", and the portal gave nobody a way to: the answer
 * went out from somebody's own phone, from a number the client had never seen,
 * or not at all. This is the office answering from the number the client
 * texted, inside the portal, with the conversation in front of them.
 *
 * What the office types is what the client reads. It is not translated on the
 * way out — a client only ever reads words a person wrote for them — so it is
 * written in the client's language by whoever answers. The panel shows the
 * English of both sides so anyone in the office can follow the conversation.
 *
 * Pure: no database, no network. The route is app/api/admin/clients/[id]/texts.
 */

import type { TwilioMessage } from '@/lib/twilio'

const FIRM = '866 JACK LAW'

/** A text this long is already eight SMS segments; anything longer belongs in a call. */
export const REPLY_MAX = 1000

export interface ThreadText {
  id: string
  /** `in` is the client writing; `out` is the firm, by hand or by the portal. */
  way: 'in' | 'out'
  body: string
  /** ISO time it was sent, or created when Twilio has not sent it yet. */
  at: string
  /** Twilio's word for where it got to: delivered, undelivered, failed, received… */
  status: string
  /** Photos or files that came with it, which the panel does not show. */
  files: number
  failed: boolean
}

/**
 * The two listings as one conversation, oldest first.
 *
 * Duplicates are dropped by sid: a number texting itself, or a listing that
 * overlaps another, would otherwise show the same text twice.
 */
export function toThread(messages: TwilioMessage[]): ThreadText[] {
  const seen = new Set<string>()
  const out: ThreadText[] = []
  for (const m of messages) {
    if (!m?.sid || seen.has(m.sid)) continue
    seen.add(m.sid)
    const at = toIso(m.date_sent) ?? toIso(m.date_created) ?? ''
    out.push({
      id: m.sid,
      way: String(m.direction ?? '').startsWith('inbound') ? 'in' : 'out',
      body: String(m.body ?? ''),
      at,
      status: String(m.status ?? ''),
      files: Number(m.num_media ?? 0) || 0,
      failed: m.status === 'failed' || m.status === 'undelivered',
    })
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}

/** Twilio writes RFC 2822 dates ("Wed, 09 Dec 2026 05:33:12 +0000"). */
function toIso(raw: string | null | undefined): string | null {
  if (!raw) return null
  const t = Date.parse(raw)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

/**
 * The text as it goes out: the firm's name first, as on every text the portal
 * sends — a message about "your case" from a number without a name is what a
 * scam looks like. Not added twice when whoever typed it began with it.
 */
export function withFirmName(body: string): string {
  const text = body.trim()
  return text.toUpperCase().startsWith(FIRM) ? text : `${FIRM}: ${text}`
}

/** Why this text cannot be sent, or null when it can. */
export function replyProblem(body: unknown): string | null {
  if (typeof body !== 'string' || !body.trim()) return 'Write the text first.'
  if (withFirmName(body).length > REPLY_MAX) return `A text can be at most ${REPLY_MAX} characters, with the firm's name.`
  return null
}
