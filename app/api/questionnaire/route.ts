import { NextRequest, NextResponse, after } from 'next/server'
import { withoutImpossibleBirthDate } from '@/lib/birthDate'
import { getSupabase } from '@/lib/supabase'
import { sendIntakeNotificationEmails } from '@/lib/sendIntakeEmail'
import { origin } from '@/lib/assignmentInvite'
import { submissionLanguage } from '@/lib/machineTranslate'
import { denyClient } from '@/lib/clientAuth'
import { claimModule2Submission, readDamagesWhileTimeAllows } from '@/lib/damagesAuto'
import { wouldEraseAnswers } from '@/lib/answerGuard'

/**
 * Long enough for the damages reading begun after a Module 2 submission
 * (below). The client's request is answered first; only that work runs on.
 */
export const maxDuration = 300

/**
 * Both modules write here.
 *
 * The answers are one record — Module 2 asks nothing Module 1 established, and
 * its skip logic reads Module 1's answers directly, which only works if they
 * live together. What is kept apart is how far through each module the client
 * is, so finishing one says nothing about the other.
 */
type ModuleId = 'module1' | 'module2'

const PROGRESS_COLUMNS: Record<ModuleId, { sections: string; submitted: string; saved: string }> = {
  module1: { sections: 'completed_sections', submitted: 'submitted', saved: 'last_saved' },
  module2: { sections: 'm2_completed_sections', submitted: 'm2_submitted', saved: 'm2_last_saved' },
}

const asModule = (value: unknown): ModuleId => (value === 'module2' ? 'module2' : 'module1')

// GET /api/questionnaire?clientId=xxx
export async function GET(req: NextRequest) {
  const clientId = req.nextUrl.searchParams.get('clientId')
  if (!clientId) return NextResponse.json({ state: null }, { status: 400 })

  const denied = await denyClient(req, clientId)
  if (denied) return denied

  const { data, error } = await getSupabase()
    .from('questionnaire_states')
    .select('*')
    .eq('client_id', clientId)
    .maybeSingle()

  // A failed read is not a blank questionnaire. Answered as one, the page draws
  // an empty form and its autosave writes that emptiness over the client's file.
  if (error) {
    console.error('questionnaire read error:', error)
    return NextResponse.json({ error: 'Could not read the questionnaire.' }, { status: 500 })
  }

  if (!data) {
    return NextResponse.json({
      state: {
        answers: {},
        completedSections: [],
        submitted: false,
        lastSaved: '',
        module2: { completedSections: [], submitted: false, lastSaved: '' },
      },
    })
  }

  return NextResponse.json({
    state: {
      answers: data.answers,
      completedSections: data.completed_sections,
      submitted: data.submitted,
      lastSaved: data.last_saved ?? '',
      // Defaulted rather than assumed: a row written before Module 2 existed
      // has nulls here until the migration's defaults are applied.
      module2: {
        completedSections: data.m2_completed_sections ?? [],
        submitted: data.m2_submitted ?? false,
        lastSaved: data.m2_last_saved ?? '',
      },
    },
  })
}

// POST /api/questionnaire  { clientId, answers, completedSections, submitted }
/**
 * The most a save may carry. A full intake with every free-text answer written
 * out runs to tens of kilobytes; anything near this is not a questionnaire.
 */
const MAX_BODY_BYTES = 512 * 1024

export async function POST(req: NextRequest) {
  // The damages reading's clock (below) runs from here: maxDuration counts the
  // whole request, the emails sent before it included.
  const began = Date.now()
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'That is more than a questionnaire can hold.' }, { status: 413 })
  }
  const { clientId, answers: sent, completedSections, submitted, module } = await req.json()
  const answers = sent && typeof sent === 'object' ? withoutImpossibleBirthDate(sent) : sent
  if (!clientId) return NextResponse.json({ error: 'Missing clientId' }, { status: 400 })

  const denied = await denyClient(req, clientId)
  if (denied) return denied

  const moduleId = asModule(module)
  const column = PROGRESS_COLUMNS[moduleId]
  const supabase = getSupabase()

  const { data: existing, error: readError } = await supabase
    .from('questionnaire_states')
    .select('answers, submitted, m2_submitted')
    .eq('client_id', clientId)
    .maybeSingle()
  // Without this read a submitted file looks unsubmitted, and nothing below can
  // tell what the save is about to replace.
  if (readError) {
    console.error('questionnaire save: could not read the file first:', readError)
    return NextResponse.json({ error: 'Save failed' }, { status: 503 })
  }
  if (wouldEraseAnswers(existing?.answers, answers)) {
    console.error(`questionnaire save refused: a blank record over answers on file for ${clientId}`)
    return NextResponse.json({ error: 'Refused: this save would erase answers on file.' }, { status: 409 })
  }
  const wasSubmitted = Boolean(
    moduleId === 'module1' ? existing?.submitted : existing?.m2_submitted
  )
  // Submitted stays submitted. A save could once say `submitted: false` and
  // then `true` again, and every turn of that sent the firm its notification,
  // paid for a translation of every answer and — for Module 2, until the
  // submission time was recorded — started a paid damages reading. Reopening a
  // module is the office's to do, not a client's save.
  const nowSubmitted = wasSubmitted || submitted === true

  const { error } = await supabase
    .from('questionnaire_states')
    .upsert({
      client_id: clientId,
      answers,
      [column.sections]: completedSections,
      [column.submitted]: nowSubmitted,
      [column.saved]: new Date().toISOString(),
      // Every write touches last_saved so the office can see the file moved,
      // whichever module the client was in.
      last_saved: new Date().toISOString(),
    }, { onConflict: 'client_id' })

  if (error) {
    console.error('questionnaire save error:', error)
    return NextResponse.json({ error: 'Save failed' }, { status: 500 })
  }

  // Onboarding status speaks for Module 1, which is the questionnaire every
  // client receives. Module 2 progress shows on its own row in the admin panel.
  if (moduleId === 'module1') {
    const status = nowSubmitted ? 'completed' : completedSections.length > 0 ? 'in_progress' : 'not_started'
    await supabase.from('clients').update({ onboarding_status: status }).eq('id', clientId)
  }

  // Notify the firm the moment a client's intake first reaches 100% (submitted transitions false -> true).
  // Keyed off the DB's prior state rather than the client's request, so it fires exactly once even if
  // the client retries the save or the browser is closed right after submit.
  if (nowSubmitted && !wasSubmitted) {
    // A Step 2 handed over while Step 1 was unfinished has been locked until
    // this moment, so its reminders count from now. Counted from the day it was
    // handed over, a client who took three weeks over Step 1 would be rung about
    // Step 2 the next morning. A step they have already been into is left alone.
    if (moduleId === 'module1') {
      const { error: clockError } = await supabase
        .from('client_module_sends')
        .update({ sent_at: new Date().toISOString() })
        .eq('client_id', clientId)
        .eq('module_id', 'module2')
        .is('opened_at', null)
      if (clockError) console.error('questionnaire save: could not restart the Step 2 clock:', clockError)
    }

    const { data: client } = await supabase
      .from('clients')
      .select('name, case_type, portal_lang')
      .eq('id', clientId)
      .maybeSingle()

    if (client) {
      // Whichever says the client wrote in something other than English: the
      // portal language, or the answers themselves. One client reads
      // the portal in English and answered in Spanish, so neither alone is
      // enough.
      const lang = [client.portal_lang, submissionLanguage(answers)].find(l => l && l !== 'en') ?? 'en'
      await sendIntakeNotificationEmails(client.name, client.case_type, answers, moduleId, lang, {
        origin: origin(req),
        portalLang: client.portal_lang,
      })
    }

    // Module 2 is where the pay, the hours and the breaks are answered, so the
    // damages reading starts the moment it is submitted — once, on the same
    // false-to-true transition as the notice above (owner's decision,
    // 2026-10-03). After the client has their answer; whatever this request's
    // clock does not cover, the nightly run finishes (lib/damagesAuto.ts).
    //
    // The submission time is written once (migration 0025) and is what the
    // night reads; a request that finds it already written is a second submit
    // or a stale second tab, and does not begin the reading a second time.
    const claim = moduleId === 'module2' ? await claimModule2Submission(supabase, clientId) : 'again'
    if (moduleId === 'module2' && claim !== 'again') {
      try {
        after(async () => {
          try {
            const run = await readDamagesWhileTimeAllows(clientId, began)
            console.log(
              `damages on Module 2 for ${clientId}: ${run.ran ? `read ${run.stages.join(', ')}` : 'did not run'}` +
                `${run.next ? `; ${run.next} next` : ''}${run.reason ? ` (${run.reason})` : ''}`
            )
          } catch (err) {
            console.error(`damages on Module 2 for ${clientId} failed; the night will try:`, err)
          }
        })
      } catch (err) {
        // Outside a request (a test, a script) there is nothing to run after.
        console.warn('damages on Module 2 not scheduled:', err)
      }
    }
  }

  return NextResponse.json({ success: true })
}
