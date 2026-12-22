import { NextRequest, NextResponse } from 'next/server'
import { isAdmin } from '@/lib/adminAuth'
import { getSupabase } from '@/lib/supabase'
import { listRecentMessages } from '@/lib/twilio'
import { toConversations } from '@/lib/inbox'
import { isEleanorMember } from '@/lib/eleanorTexts'
import { phoneKey, phoneVariants } from '@/lib/phoneNumber'

/**
 * The office's Inbox (lib/inbox.ts): every number the firm texts with, newest
 * first, each named by the client rows at that number. A number with no row is
 * listed too — that is the point: somebody the office texted before they were
 * a client can be read and answered here.
 */
export const maxDuration = 60

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const listed = await listRecentMessages()
  if (!listed.ok) {
    return NextResponse.json({
      conversations: [],
      error: listed.unconfigured ? 'Texting is not switched on for this portal.' : `Twilio could not list the texts: ${listed.error}`,
    })
  }

  const conversations = toConversations(
    listed.messages,
    process.env.TWILIO_FROM_NUMBER ?? '',
    number => isEleanorMember(`+1${number}`)
  )

  // Who is at each number. Several rows can share one — a client suing two
  // employers has a row per employer — and every name is shown.
  const variants = conversations.flatMap(c => phoneVariants(c.number))
  const people = new Map<string, { id: string; name: string; smsOptOut: boolean }[]>()
  if (variants.length) {
    const { data, error } = await getSupabase()
      .from('clients')
      .select('id, name, phone, sms_opt_out')
      .in('phone', variants)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    for (const row of data ?? []) {
      const key = phoneKey(String(row.phone ?? ''))
      const list = people.get(key) ?? []
      list.push({ id: row.id, name: row.name, smsOptOut: Boolean(row.sms_opt_out) })
      people.set(key, list)
    }
  }

  return NextResponse.json({
    conversations: conversations.map(c => ({ ...c, clients: people.get(c.number) ?? [] })),
  })
}
