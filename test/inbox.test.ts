/**
 * The Inbox's conversations, and who it will text.
 *
 * A number the office texted before it was a client — somebody who called in
 * and was sent the intake link — had nowhere in the portal to be read or
 * answered. The Inbox lists every number; it still answers only numbers the
 * firm already has a conversation with.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest'
import { inboxNumber, toConversations } from '@/lib/inbox'
import type { TwilioMessage } from '@/lib/twilio'

const FIRM = '+18665225529'

const msg = (sid: string, way: 'in' | 'out', other: string, date: string, body = sid): TwilioMessage => ({
  sid,
  from: way === 'in' ? other : FIRM,
  to: way === 'in' ? FIRM : other,
  body,
  status: way === 'in' ? 'received' : 'delivered',
  direction: way === 'in' ? 'inbound' : 'outbound-api',
  date_sent: date,
  date_created: date,
  num_media: '0',
  error_code: null,
})

describe('toConversations', () => {
  it('makes one conversation per number, newest first, marking the ones that wait on the office', () => {
    const list = toConversations(
      [
        msg('a1', 'out', '+16263621697', 'Tue, 22 Dec 2026 18:00:00 +0000', 'intake link'),
        msg('b1', 'out', '+13236372245', 'Wed, 16 Dec 2026 17:00:00 +0000'),
        msg('b2', 'in', '+13236372245', 'Wed, 16 Dec 2026 19:40:00 +0000', 'no me deja avanzar'),
      ],
      FIRM
    )
    expect(list.map(c => c.number)).toEqual(['6263621697', '3236372245'])
    expect(list[0]).toMatchObject({ needsReply: false, lastWay: 'out', received: 0, count: 1, lastBody: 'intake link' })
    expect(list[1]).toMatchObject({ needsReply: true, lastWay: 'in', received: 1, count: 2, lastBody: 'no me deja avanzar' })
  })

  it('is answered once the office writes after them', () => {
    const [c] = toConversations(
      [
        msg('1', 'in', '+13236372245', 'Wed, 16 Dec 2026 19:40:00 +0000'),
        msg('2', 'out', '+13236372245', 'Wed, 16 Dec 2026 19:45:00 +0000'),
      ],
      FIRM
    )
    expect(c.needsReply).toBe(false)
  })

  it('counts a text listed twice once, and leaves out the firm and staff numbers', () => {
    const list = toConversations(
      [
        msg('x', 'in', '+13236372245', 'Wed, 16 Dec 2026 19:40:00 +0000'),
        msg('x', 'in', '+13236372245', 'Wed, 16 Dec 2026 19:40:00 +0000'),
        msg('self', 'in', FIRM, 'Wed, 16 Dec 2026 19:41:00 +0000'),
        msg('staff', 'in', '+12135550100', 'Wed, 16 Dec 2026 19:42:00 +0000'),
      ],
      FIRM,
      n => n === '2135550100'
    )
    expect(list).toHaveLength(1)
    expect(list[0].count).toBe(1)
  })
})

describe('inboxNumber', () => {
  it('reads ten digits from any way of writing them, and nothing else', () => {
    expect(inboxNumber('6263621697')).toBe('6263621697')
    expect(inboxNumber('%2B16263621697')).toBe('6263621697')
    expect(inboxNumber('(626) 362-1697')).toBe('6263621697')
    expect(inboxNumber('12345')).toBeNull()
    expect(inboxNumber('../clients')).toBeNull()
  })
})

// ── The route: it answers only numbers the firm already texts with ──────────

const sendSms = vi.fn()
const listMessagesWith = vi.fn()
vi.mock('@/lib/twilio', () => ({
  isConfigured: () => true,
  sendSms: (...a: unknown[]) => sendSms(...a),
  listMessagesWith: (...a: unknown[]) => listMessagesWith(...a),
}))
vi.mock('@/lib/adminAuth', () => ({ isAdmin: () => true }))
vi.mock('@/lib/eleanorTexts', () => ({ isEleanorMember: (n: string) => n === '+12135550100' }))
let rows: { id: string; name: string; portal_lang: string | null; sms_opt_out: boolean }[] = []
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({ from: () => ({ select: () => ({ in: async () => ({ data: rows, error: null }) }) }) }),
}))

const post = async (number: string, body = 'hola') => {
  const { POST } = await import('@/app/api/admin/inbox/[number]/route')
  const req = new Request(`http://x/api/admin/inbox/${number}`, { method: 'POST', body: JSON.stringify({ body }) })
  return POST(req as never, { params: Promise.resolve({ number }) })
}

describe('POST /api/admin/inbox/[number]', () => {
  beforeEach(() => {
    sendSms.mockReset().mockResolvedValue({ ok: true, id: 'SM1' })
    listMessagesWith.mockReset()
    rows = []
  })

  it('answers a number the firm already has texts with, firm name first', async () => {
    listMessagesWith.mockResolvedValue({ ok: true, messages: [msg('a', 'out', '+16263621697', 'Tue, 22 Dec 2026 18:00:00 +0000')] })
    const res = await post('6263621697', '您好')
    expect(res.status).toBe(200)
    expect(sendSms).toHaveBeenCalledWith('+16263621697', '866 JACK LAW: 您好')
  })

  it('will not start a conversation with a number the firm has never texted', async () => {
    listMessagesWith.mockResolvedValue({ ok: true, messages: [] })
    const res = await post('6265550000')
    expect(res.status).toBe(409)
    expect(sendSms).not.toHaveBeenCalled()
  })

  it('will not text a number that asked us to stop', async () => {
    rows = [{ id: 'c', name: 'J', portal_lang: 'es', sms_opt_out: true }]
    listMessagesWith.mockResolvedValue({ ok: true, messages: [msg('a', 'in', '+13236372245', 'Wed, 16 Dec 2026 19:40:00 +0000')] })
    const res = await post('3236372245')
    expect(res.status).toBe(409)
    expect(sendSms).not.toHaveBeenCalled()
  })

  it('refuses anything that is not a phone number, and staff numbers', async () => {
    expect((await post('../../clients')).status).toBe(400)
    expect((await post('2135550100')).status).toBe(400)
    expect(sendSms).not.toHaveBeenCalled()
  })
})
