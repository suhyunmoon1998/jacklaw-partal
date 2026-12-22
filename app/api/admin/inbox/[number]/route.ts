import { NextRequest, NextResponse } from 'next/server'
import { isAdmin } from '@/lib/adminAuth'
import { getSupabase } from '@/lib/supabase'
import { isConfigured, listMessagesWith, sendSms } from '@/lib/twilio'
import { replyProblem, toThread, withFirmName } from '@/lib/textThread'
import { toEnglishCached } from '@/lib/translationCache'
import { inboxNumber } from '@/lib/inbox'
import { isEleanorMember } from '@/lib/eleanorTexts'
import { phoneVariants } from '@/lib/phoneNumber'

/**
 * One Inbox conversation, by number: read it, and answer it.
 *
 * The client-row route (app/api/admin/clients/[id]/texts) only ever texts the
 * number on a client's row. This one texts a number from the address bar, so it
 * holds itself to the next-strictest rule: it answers only a number the firm
 * already has a conversation with. It cannot be used to text a stranger cold.
 */
export const maxDuration = 60

async function rowsAt(number: string) {
  const { data, error } = await getSupabase()
    .from('clients')
    .select('id, name, portal_lang, sms_opt_out')
    .in('phone', phoneVariants(number))
  if (error) throw new Error(error.message)
  return data ?? []
}

export async function GET(req: NextRequest, props: { params: Promise<{ number: string }> }) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const number = inboxNumber((await props.params).number)
  if (!number) return NextResponse.json({ error: 'That is not a phone number.' }, { status: 400 })

  try {
    const rows = await rowsAt(number)
    const lang = rows.find(r => r.portal_lang)?.portal_lang ?? ''
    const base = { smsOptOut: rows.some(r => r.sms_opt_out), lang, ready: isConfigured() }
    const listed = await listMessagesWith(number)
    if (!listed.ok) {
      return NextResponse.json({ ...base, texts: [], error: listed.unconfigured ? 'Texting is not switched on for this portal.' : `Twilio could not list the texts: ${listed.error}` })
    }
    const thread = toThread(listed.messages)
    // Without a row there is no language on file; the translator reads the
    // script of each text instead.
    const english = await toEnglishCached(thread.map(t => t.body), lang || null).catch(() => thread.map(() => ''))
    return NextResponse.json({ ...base, texts: thread.map((t, i) => ({ ...t, english: english[i] || '' })) })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

export async function POST(req: NextRequest, props: { params: Promise<{ number: string }> }) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const number = inboxNumber((await props.params).number)
  if (!number) return NextResponse.json({ error: 'That is not a phone number.' }, { status: 400 })
  if (isEleanorMember(`+1${number}`)) {
    return NextResponse.json({ error: 'That is a staff number. Text them from your own phone.' }, { status: 400 })
  }

  const { body } = await req.json().catch(() => ({}))
  const problem = replyProblem(body)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })

  try {
    // Asked to stop is asked to stop, whoever is writing and whatever about.
    if ((await rowsAt(number)).some(r => r.sms_opt_out)) {
      return NextResponse.json({ error: 'This number asked us to stop texting. Call them instead.' }, { status: 409 })
    }
    const history = await listMessagesWith(number, 1)
    if (!history.ok) return NextResponse.json({ error: `Twilio could not be read: ${history.error}` }, { status: 502 })
    if (history.messages.length === 0) {
      return NextResponse.json({ error: 'The firm has no texts with this number, so the Inbox will not start one.' }, { status: 409 })
    }

    const sent = await sendSms(`+1${number}`, withFirmName(body as string))
    if (!sent.ok) {
      return NextResponse.json(
        {
          error: sent.uncertain
            ? 'Twilio did not answer clearly, so the text may have gone out. Reload the conversation before sending it again.'
            : `The text was not sent: ${sent.error}`,
          uncertain: Boolean(sent.uncertain),
        },
        { status: 502 }
      )
    }
    return NextResponse.json({ ok: true, id: sent.id })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}
