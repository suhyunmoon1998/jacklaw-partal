import { NextRequest, NextResponse } from 'next/server'
import { isAdmin } from '@/lib/adminAuth'
import { getSupabase } from '@/lib/supabase'
import { isConfigured, listMessagesWith, sendSms } from '@/lib/twilio'
import { replyProblem, toThread, withFirmName } from '@/lib/textThread'
import { toEnglishCached } from '@/lib/translationCache'
import { phoneKey } from '@/lib/phoneNumber'

/**
 * The texts between the office and one client (lib/textThread.ts).
 *
 * GET reads the conversation from Twilio, with the English of each text for
 * the office. POST sends what the office wrote, from the firm's number, to the
 * number on this client's row — never to a number the browser supplies, so the
 * panel cannot be used to text anybody who is not a client.
 */
export const maxDuration = 60

async function clientRow(id: string) {
  const { data, error } = await getSupabase()
    .from('clients')
    .select('id, name, phone, portal_lang, sms_opt_out')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const client = await clientRow(id)
    if (!client) return NextResponse.json({ error: 'No such client' }, { status: 404 })
    const base = { smsOptOut: Boolean(client.sms_opt_out), lang: client.portal_lang ?? '', ready: isConfigured() }
    if (phoneKey(String(client.phone ?? '')).length !== 10) {
      return NextResponse.json({ ...base, texts: [], error: 'There is no usable mobile number on file for this client.' })
    }
    const listed = await listMessagesWith(String(client.phone))
    if (!listed.ok) return NextResponse.json({ ...base, texts: [], error: listed.unconfigured ? 'Texting is not switched on for this portal.' : `Twilio could not list the texts: ${listed.error}` })

    const thread = toThread(listed.messages)
    // English for the office; '' where a text is English already. A failed
    // translation is only a missing line, never a missing text.
    const english = await toEnglishCached(thread.map(t => t.body), client.portal_lang).catch(() => thread.map(() => ''))
    return NextResponse.json({ ...base, texts: thread.map((t, i) => ({ ...t, english: english[i] || '' })) })
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 })
  }
}

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { body } = await req.json().catch(() => ({}))
  const problem = replyProblem(body)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })

  try {
    const client = await clientRow(id)
    if (!client) return NextResponse.json({ error: 'No such client' }, { status: 404 })
    // Asked to stop is asked to stop, whoever is writing and whatever about.
    if (client.sms_opt_out) {
      return NextResponse.json({ error: 'This client asked us to stop texting. Call them instead.' }, { status: 409 })
    }
    const sent = await sendSms(String(client.phone ?? ''), withFirmName(body as string))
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
