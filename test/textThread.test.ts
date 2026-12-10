import { describe, expect, it } from 'vitest'
import { REPLY_MAX, replyProblem, toThread, withFirmName } from '@/lib/textThread'
import type { TwilioMessage } from '@/lib/twilio'

/* The office answering a client's text from the portal. Synthetic numbers only. */

const msg = (over: Partial<TwilioMessage>): TwilioMessage => ({
  sid: 'SM1',
  from: '+13105550100',
  to: '+18665550000',
  body: 'Hola',
  status: 'received',
  direction: 'inbound',
  date_sent: 'Wed, 09 Dec 2026 05:33:12 +0000',
  date_created: 'Wed, 09 Dec 2026 05:33:10 +0000',
  num_media: '0',
  error_code: null,
  ...over,
})

describe('toThread', () => {
  it('puts both directions in time order, oldest first', () => {
    const thread = toThread([
      msg({ sid: 'SM2', direction: 'outbound-api', status: 'delivered', date_sent: 'Wed, 09 Dec 2026 06:00:00 +0000' }),
      msg({ sid: 'SM1' }),
    ])
    expect(thread.map(t => [t.id, t.way])).toEqual([['SM1', 'in'], ['SM2', 'out']])
  })

  it('drops a text listed twice', () => {
    expect(toThread([msg({}), msg({})])).toHaveLength(1)
  })

  it('marks a text that never arrived', () => {
    const [t] = toThread([msg({ direction: 'outbound-api', status: 'undelivered' })])
    expect(t.failed).toBe(true)
  })

  it('falls back to when it was created for a text not yet sent', () => {
    const [t] = toThread([msg({ date_sent: null })])
    expect(t.at).toBe('2026-12-09T05:33:10.000Z')
  })
})

describe('withFirmName', () => {
  it('names the firm first', () => {
    expect(withFirmName(' Hola ')).toBe('866 JACK LAW: Hola')
  })
  it('does not name it twice', () => {
    expect(withFirmName('866 JACK LAW: Hola')).toBe('866 JACK LAW: Hola')
  })
})

describe('replyProblem', () => {
  it('refuses an empty text', () => {
    expect(replyProblem('  ')).not.toBeNull()
    expect(replyProblem(undefined)).not.toBeNull()
  })
  it('refuses a text too long once the firm name is on it', () => {
    expect(replyProblem('a'.repeat(REPLY_MAX))).not.toBeNull()
    expect(replyProblem('a'.repeat(100))).toBeNull()
  })
})
