'use client'

import { safeAdminReturn } from '@/lib/adminReturn'
import { useEffect, useState, useCallback } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  setAdminSession,
  clearAdminSession,
  getSubmissionNotifications,
  getUnreadNotificationCount,
  markNotificationsRead,
  formatPhone,
  getIntakeSubmissions,
  markIntakeSubmissionReviewed,
  deleteIntakeSubmission,
  exportIntakeSubmissionsAsCSV,
  getGeneratedGFROGDraftForSubmission,
  type SubmissionNotification,
  type IntakeSubmission,
  type GeneratedGFROGDraft,
} from '@/lib/auth'
import CaseAnalysis from '@/components/admin/CaseAnalysis'
import CaseReading from '@/components/admin/CaseReading'
import FactLedger from '@/components/admin/FactLedger'
import FollowUps from '@/components/admin/FollowUps'

/** The client window's tabs. Analyse opens the window straight at 'analysis'. */
type DetailTab = 'progress' | 'analysis' | 'answers' | 'documents' | 'questionnaires'

interface AdminClient {
  id: string
  name: string
  phone: string
  caseType: string
  caseName: string
  /** The case folder this client sits in, or null while nobody has filed them. */
  caseFolderId: string | null
  /** This client's own name tags, on top of whatever the case carries. */
  tags: string[]
  /** The language the portal writes to them in; empty until one is known. */
  portalLang: string
  /** Texts and calls to this number are stopped (the client's STOP, or the office's). */
  smsOptOut?: boolean
  onboardingStatus: string
  createdAt: string
  questionnaire: { completedSections: number[]; submitted: boolean; lastSaved: string }
  documentCount: number
  /** Question sets this client can see, and how many they have finished. */
  assignments: AssignmentRollup
  /** Which steps have been handed over, and how far each one has got. */
  moduleSends: Partial<Record<ModuleId, ModuleSend>>
  moduleProgress: Partial<Record<ModuleId, ModuleProgress>>
}
import { QUESTIONNAIRE_SECTIONS } from '@/lib/questionnaireData'
import { legacyAnswerGroups, liveQuestionIds } from '@/lib/questionnaireLegacy'
import { answersForReading, readingSectionDone } from '@/lib/modules'
import { FLAG_LABEL, staffFlags } from '@/lib/staffFlags'
import { AssignmentRollup, STATUS_LABEL, clientProgressPercent, clientStatus } from '@/lib/clientProgress'
import { canonicalAnswers } from '@/lib/answerCompat'
import { AnswerValue, QuestionnaireState, UploadedDocument } from '@/types'
import CaseFoldersPanel from '@/components/admin/CaseFoldersPanel'
import QuestionSetsPanel from '@/components/admin/QuestionSetsPanel'
import FeeWaiverPanel from '@/components/admin/FeeWaiverPanel'
import ConsultationsPanel from '@/components/admin/ConsultationsPanel'
import InboxPanel from '@/components/admin/InboxPanel'
import ClientAssignments from '@/components/admin/ClientAssignments'
import { ModuleId } from '@/lib/modules'
import { ModuleProgress, ModuleSend } from '@/lib/moduleSteps'
import PasteQuestionsDialog from '@/components/admin/PasteQuestionsDialog'
import SendAssignmentDialog from '@/components/admin/SendAssignmentDialog'
import TextThreadDialog from '@/components/admin/TextThreadDialog'
import { LANGUAGES, LANG_ENGLISH_NAME, Lang, toLang } from '@/lib/langs'
import { answersLanguage } from '@/lib/machineTranslate'
import { englishFromServer } from '@/lib/translateInBrowser'

const DEFAULT_QUESTION_COUNT = QUESTIONNAIRE_SECTIONS.reduce((n, s) => n + s.questions.length, 0)




// ─── Admin Login ──────────────────────────────────────────────────────────────
function AdminLogin({ onLogin, notice }: { onLogin: () => void; notice?: string }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  /**
   * The password goes to the server and is checked there.
   *
   * It used to be compared here, against a constant compiled into this bundle
   * — so the password was published with the page that asked for it, and the
   * same constant was sent as the key on every admin request. What comes back
   * now is an HttpOnly cookie the browser cannot read.
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }).catch(() => null)
    setLoading(false)

    if (!res) {
      setError('Could not reach the server. Check your connection and try again.')
      return
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'Incorrect password.')
      return
    }
    // Kept only so the panel knows to draw itself rather than the login form.
    // The cookie is what the API believes.
    setAdminSession()
    onLogin()
  }

  return (
    <div className="min-h-screen bg-black flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <Image src="/logo.png" alt="866 JACK LAW" width={100} height={100} className="rounded-sm mb-4" />
          <span className="bg-gold text-white text-xs font-bold px-3 py-1 rounded-full tracking-widest uppercase">
            Admin Portal
          </span>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
          <p className="text-white font-semibold text-lg mb-1">Sign In</p>
          <p className="text-white/40 text-xs mb-5">Internal access only · Law Offices of Jack D. Josephson, APC</p>
          {notice && (
            <p className="text-amber-300 text-xs bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 mb-4">{notice}</p>
          )}


          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-white/70 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={e => { setPassword(e.target.value); setError('') }}
                placeholder="Enter admin password"
                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/30
                           focus:outline-none focus:ring-2 focus:ring-gold focus:border-transparent"
                autoFocus
                disabled={loading}
              />
            </div>
            {error && (
              <p className="text-red-400 text-sm">{error}</p>
            )}
            <button
              type="submit"
              disabled={loading || !password}
              className="w-full bg-gold text-white py-3 rounded-xl font-semibold hover:bg-gold-dark transition-colors
                         disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        </div>

        <p className="text-center text-white/20 text-xs mt-6">
          Law Offices of Jack D. Josephson, APC · California Employment Law
        </p>
      </div>
    </div>
  )
}

// ─── Client Detail Modal ──────────────────────────────────────────────────────
function ClientDetailModal({
  client,
  qState,
  documents,
  onClose,
  onRefresh,
  initialTab = 'progress',
}: {
  client: AdminClient
  qState: QuestionnaireState
  documents: UploadedDocument[]
  onClose: () => void
  /** Re-read the documents, so a file just taken shows as taken. */
  onRefresh: () => void
  /** Which tab to land on. Analyse opens this window straight at the reading. */
  initialTab?: DetailTab
}) {
  const [tab, setTab] = useState<DetailTab>(initialTab)
  const [expandedSection, setExpandedSection] = useState<number | null>(null)
  const [translatedAnswers, setTranslatedAnswers] = useState<Record<string, string> | null>(null)
  const [translating, setTranslating] = useState(false)
  /**
   * The record as the questionnaire would store it today. A client who answered
   * in Spanish before Module 1 has "Español" on file where the office expects
   * "Spanish"; this reads it as the choice it was, and leaves the row alone.
   */
  /**
   * Module 1 and Module 2 together, with this client's repeating wage-and-hour
   * branches expanded — and the answers split into what they stand behind and
   * what they took back by changing an earlier answer. Reading Module 1 alone
   * would push every Module 2 answer into the "earlier version" list at the
   * bottom; reading the raw record would file a retracted answer as a fact.
   */
  const reading = answersForReading(qState.answers)
  const readingSections = reading.sections
  /** Where Module 1's rows end and Module 2's begin in that one numbered run. */
  const module1Count = reading.module1Count
  /** A record written before Module 2 existed carries no module2 at all. */
  const module2State = qState.module2 ?? { submitted: false, completedSections: [] }
  const shownAnswers = reading.filed
  const retractedAnswers = reading.retracted
  const liveIds = liveQuestionIds(readingSections)
  const flags = staffFlags(shownAnswers)
  const totalSections = readingSections.length

  /**
   * The language this client answered in, or null if they answered in English.
   * A client who reads the portal in Spanish counts as Spanish: answers typed
   * without accents give no other sign.
   */
  const answeredIn = answersLanguage(qState.answers, client.portalLang)

  const handleTranslate = useCallback(async () => {
    setTranslating(true)
    setTranslatedAnswers(await englishFromServer(qState.answers, answeredIn))
    setTranslating(false)
  }, [qState.answers, answeredIn])

  // Auto-translate as soon as a non-English submission is detected, so staff
  // read English by default instead of having to remember to click Translate.
  useEffect(() => {
    if (answeredIn && Object.keys(qState.answers).length > 0 && !translatedAnswers && !translating) {
      handleTranslate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.id, answeredIn])
  const completedPct = qState.submitted
    ? 100
    : Math.round((qState.completedSections.length / totalSections) * 100)

  const hasAnyAnswers = Object.keys(qState.answers).length > 0

  const statusBadge = qState.submitted
    ? { label: 'Submitted', cls: 'bg-green-100 text-green-700' }
    : qState.completedSections.length > 0
    ? { label: 'In Progress', cls: 'bg-amber-100 text-amber-700' }
    : { label: 'Not Started', cls: 'bg-gray-100 text-gray-500' }

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-2 sm:p-4 animate-fade-in" onClick={onClose}>
      <div
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[95vh] overflow-hidden flex flex-col shadow-2xl animate-modal-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-black px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gold/20 rounded-xl flex items-center justify-center shrink-0">
              <svg className="w-5 h-5 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-white font-bold">{client.name}</h3>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-white/40 text-xs mt-0.5">{client.caseType} · {formatPhone(client.phone)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${completedPct === 100 ? 'bg-green-400' : 'bg-gold'}`} style={{ width: `${completedPct}%` }} />
              </div>
              <span className="text-white/50 text-xs">{completedPct}%</span>
            </div>
            <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 shrink-0 bg-gray-50">
          {([
            { key: 'progress', label: 'Progress' },
            { key: 'analysis', label: 'Analysis' },
            { key: 'answers', label: 'Answers' },
            { key: 'documents', label: `Documents (${documents.length})` },
            { key: 'questionnaires', label: 'Question Sets' },
          ] as const).map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              // Five tabs now. Small and unwrapped on a phone, so the row
              // stays one line rather than stacking into three.
              className={`flex-1 py-3 px-1 text-[11px] sm:text-sm font-medium whitespace-nowrap transition-colors ${
                tab === t.key
                  ? 'border-b-2 border-gold text-gold bg-white'
                  : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto">

          {/* ── Analysis tab ── */}
          {tab === 'analysis' && (
            <>
              <CaseAnalysis clientId={client.id} clientName={client.name} />
              {/* The ladder, bottom up: the answers become facts, the facts are
                  read against the authority, and the reading decides what to
                  ask next. */}
              <FactLedger clientId={client.id} />
              <CaseReading clientId={client.id} clientName={client.name} />
              {/* The same tab, because it is the same job: read the case, then
                  decide what to ask next. A sixth tab would also have broken
                  the row onto two lines on a phone. */}
              <FollowUps clientId={client.id} clientName={client.name} />
            </>
          )}

          {/* ── Progress tab ── */}
          {tab === 'progress' && (
            <div className="p-5 space-y-3">
              {/* Summary bar */}
              <div className="bg-gray-50 rounded-2xl p-4 flex items-center gap-4 border border-gray-100">
                <div className="relative w-14 h-14 shrink-0">
                  <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56">
                    <circle cx="28" cy="28" r="24" fill="none" stroke="#f3f4f6" strokeWidth="6" />
                    <circle
                      cx="28" cy="28" r="24" fill="none"
                      stroke={completedPct === 100 ? '#22c55e' : '#E07820'}
                      strokeWidth="6"
                      strokeDasharray={`${2 * Math.PI * 24}`}
                      strokeDashoffset={`${2 * Math.PI * 24 * (1 - completedPct / 100)}`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-black">{completedPct}%</span>
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-black text-sm">{client.name}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {qState.submitted
                      ? 'Questionnaire fully submitted'
                      : `${qState.completedSections.length} of ${totalSections} sections completed`}
                  </p>
                  {qState.lastSaved && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      Last saved: {new Date(qState.lastSaved).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  )}
                </div>
              </div>

              {/* Section checklist */}
              <div className="space-y-2">
                {readingSections.map((section, idx) => {
                  const isCompleted = readingSectionDone(
                    idx,
                    module1Count,
                    qState,
                    module2State
                  )
                  const answeredQs = section.questions.filter(q => {
                    const v = shownAnswers[q.id]
                    return v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
                  })
                  const isCurrent = !isCompleted && answeredQs.length > 0
                  return (
                    <div
                      key={section.id}
                      className={`flex items-center gap-3 p-3 rounded-xl border transition-colors cursor-pointer
                        ${isCompleted ? 'bg-green-50 border-green-200' : isCurrent ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-100'}`}
                      onClick={() => { setExpandedSection(expandedSection === idx ? null : idx); setTab('answers') }}
                    >
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold
                        ${isCompleted ? 'bg-green-500 text-white' : isCurrent ? 'bg-amber-400 text-white' : 'bg-gray-200 text-gray-400'}`}>
                        {isCompleted ? '✓' : idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium ${isCompleted ? 'text-green-800' : isCurrent ? 'text-amber-800' : 'text-gray-400'}`}>
                          {section.title}
                        </p>
                        <p className="text-xs text-gray-400">{answeredQs.length}/{section.questions.length} questions answered</p>
                      </div>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0
                        ${isCompleted ? 'bg-green-100 text-green-700' : isCurrent ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-400'}`}>
                        {isCompleted ? 'Done' : isCurrent ? 'In Progress' : 'Not Started'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Answers tab ── */}
          {tab === 'answers' && (
            <div className="p-5">
              {!hasAnyAnswers ? (
                <div className="text-center py-16">
                  <p className="text-4xl mb-3">📋</p>
                  <p className="text-gray-500 text-sm">No answers yet.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-end gap-2 mb-3">
                    {answeredIn && (
                      <span className="text-xs text-gray-400">
                        {translating
                          ? `Detected ${LANG_ENGLISH_NAME[answeredIn]} — translating…`
                          : translatedAnswers
                          ? `Auto-translated from ${LANG_ENGLISH_NAME[answeredIn]}`
                          : `${LANG_ENGLISH_NAME[answeredIn]} detected`}
                      </span>
                    )}
                    <button
                      onClick={() => translatedAnswers ? setTranslatedAnswers(null) : handleTranslate()}
                      disabled={translating}
                      className={`animate-glow flex items-center gap-2 text-sm font-bold px-6 py-3 rounded-xl border-2 transition-all duration-150 ease-out
                        hover:-translate-y-0.5 active:scale-[0.97] active:translate-y-0
                        disabled:opacity-60 disabled:cursor-not-allowed disabled:animate-none
                        focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 ${
                        translatedAnswers
                          ? 'bg-navy text-white border-navy hover:bg-navy-light'
                          : 'bg-gold text-white border-gold hover:bg-gold-dark'
                      }`}
                    >
                      {translating ? (
                        <>
                          <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          Translating…
                        </>
                      ) : translatedAnswers ? 'Show Original' : (
                        `Translate (${(answeredIn && LANGUAGES.find(l => l.code === answeredIn)?.short) ?? 'ES'}→EN)`
                      )}
                    </button>
                  </div>
                  {flags.length > 0 && (
                    <div className="mb-4 border border-amber-200 bg-amber-50/60 rounded-xl p-4">
                      <p className="text-xs font-bold tracking-wider uppercase text-amber-700 mb-2">
                        Worth a read · staff only
                      </p>
                      <div className="space-y-2.5">
                        {flags.map(f => (
                          <div key={f.flag}>
                            <p className="text-sm font-semibold text-amber-900">{FLAG_LABEL[f.flag]}</p>
                            <ul className="mt-0.5 space-y-0.5">
                              {f.because.map((reason, i) => (
                                <li key={i} className="text-xs text-amber-800/90">· {reason}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-amber-700/80 mt-2.5">
                        Raised from the client&apos;s own answers. Not a conclusion, and never shown to them.
                      </p>
                    </div>
                  )}

                  <div className="space-y-3">
                    {readingSections.map((section, idx) => {
                      const filled = section.questions.filter(q => {
                        const v = shownAnswers[q.id]
                        return v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
                      })
                      if (!filled.length) return null
                      const isCompleted = readingSectionDone(
                    idx,
                    module1Count,
                    qState,
                    module2State
                  )
                      const isOpen = expandedSection === idx

                      return (
                        <div key={section.id} className="border border-gray-100 rounded-xl overflow-hidden">
                          <button
                            className="w-full flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
                            onClick={() => setExpandedSection(isOpen ? null : idx)}
                          >
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0
                              ${isCompleted ? 'bg-green-500 text-white' : 'bg-amber-400 text-white'}`}>
                              {isCompleted ? '✓' : idx + 1}
                            </div>
                            <span className="flex-1 text-sm font-semibold text-black">{section.title}</span>
                            <span className="text-xs text-gray-400">{filled.length} answers</span>
                            <svg className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>

                          {isOpen && (
                            <div className="divide-y divide-gray-50">
                              {filled.map(q => {
                                const val = shownAnswers[q.id]
                                const raw = Array.isArray(val)
                                  ? val.map(v => `• ${v}`).join('\n')
                                  : val === 'yes' ? '✓ Yes' : val === 'no' ? '✗ No' : String(val)
                                const display = translatedAnswers ? (translatedAnswers[q.id] ?? raw) : raw
                                return (
                                  <div key={q.id} className="px-4 py-3">
                                    <p className="text-xs text-gray-400 mb-1">{q.label}</p>
                                    <p className="text-sm text-gray-800 whitespace-pre-line font-medium">{display}</p>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {Object.keys(retractedAnswers).length > 0 && (
                      <div className="border border-amber-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 bg-amber-50/70 border-b border-amber-100">
                          <p className="text-sm font-semibold text-amber-900">Taken back by the client</p>
                          <p className="text-xs text-amber-800/80 mt-0.5">
                            Answered, then withdrawn by changing an earlier answer. Not part of what
                            they submitted.
                          </p>
                        </div>
                        <div className="divide-y divide-amber-50">
                          {readingSections.flatMap(section =>
                            section.questions
                              .filter(q => q.id in retractedAnswers)
                              .map(q => {
                                const val = retractedAnswers[q.id]
                                const shown = Array.isArray(val)
                                  ? val.map(v => `• ${v}`).join('\n')
                                  : val === 'yes' ? '✓ Yes' : val === 'no' ? '✗ No' : String(val)
                                return (
                                  <div key={q.id} className="px-4 py-3">
                                    <p className="text-xs text-gray-400 mb-1">{q.label}</p>
                                    <p className="text-sm text-gray-500 whitespace-pre-line line-through decoration-gray-300">
                                      {shown}
                                    </p>
                                  </div>
                                )
                              })
                          )}
                        </div>
                      </div>
                    )}

                    {/* Answers to questions the questionnaire no longer asks.
                        Module 1 narrowed it; without this the office would open
                        a client's file and find half of it gone. */}
                    {legacyAnswerGroups(qState.answers, liveIds).map(group => (
                      <div key={group.section} className="border border-gray-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 bg-gray-50 border-b border-gray-100">
                          <p className="text-sm font-semibold text-black">{group.section}</p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            From an earlier version of the questionnaire · {group.entries.length}{' '}
                            {group.entries.length === 1 ? 'answer' : 'answers'}
                          </p>
                        </div>
                        <div className="divide-y divide-gray-50">
                          {group.entries.map(entry => {
                            const val = entry.value
                            const shown = Array.isArray(val)
                              ? val.map(v => `• ${v}`).join('\n')
                              : val === 'yes' ? '✓ Yes' : val === 'no' ? '✗ No'
                              : val === 'not_sure' ? '? Not Sure' : String(val)
                            return (
                              <div key={entry.id} className="px-4 py-3">
                                <p className="text-xs text-gray-400 mb-1">{entry.label}</p>
                                <p className="text-sm text-gray-800 whitespace-pre-line font-medium">{shown}</p>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── Question Sets tab ── */}
          {tab === 'questionnaires' && (
            <ClientAssignments
              clientId={client.id}
              clientName={client.name}
              portalLang={client.portalLang}
              caseType={client.caseType}
              defaultState={qState}
              defaultQuestionCount={DEFAULT_QUESTION_COUNT}
              module2State={qState.module2 ?? { completedSections: [], submitted: false }}
            />
          )}

          {/* ── Documents tab ── */}
          {tab === 'documents' && (
            <div className="p-5">
              {documents.length === 0 ? (
                <div className="text-center py-16">
                  <p className="text-4xl mb-3">📁</p>
                  <p className="text-gray-500 text-sm">No documents uploaded yet.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc, i) => {
                    const d = doc as UploadedDocument & { id?: number; hasFile?: boolean }
                    // A file the office has already taken a copy of. Five files
                    // in a case look identical on this list, so without this the
                    // only way to know was to download it again and look in the
                    // downloads folder.
                    const taken = Boolean(d.downloadedAt)
                    return (
                    <div
                      key={i}
                      className={`flex items-center gap-3 rounded-xl p-3 border transition-colors ${
                        taken
                          ? 'bg-green-50/70 border-green-200'
                          : 'bg-gray-50 border-gray-100'
                      }`}
                    >
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${taken ? 'bg-green-100' : 'bg-gold/10'}`}>
                        <svg className={`w-4 h-4 ${taken ? 'text-green-600' : 'text-gold'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{doc.name}</p>
                        <p className="text-xs text-gray-400">
                          {doc.category}
                          {taken && (
                            <span className="text-green-700 font-semibold">
                              {' · '}Downloaded{' '}
                              {new Date(d.downloadedAt as string).toLocaleDateString('en-US', {
                                month: 'short', day: 'numeric',
                              })}
                              {(d.downloadCount ?? 0) > 1 && ` (${d.downloadCount}×)`}
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {taken && (
                          <span
                            title={`Last downloaded ${new Date(d.downloadedAt as string).toLocaleString()}`}
                            className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-green-700 bg-green-100 border border-green-200 rounded px-1.5 py-0.5"
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            Saved
                          </span>
                        )}
                        <p className="text-xs text-gray-400">
                          {new Date(doc.uploadedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                        {d.hasFile && d.id && (
                          <>
                            <a
                              href={`/api/documents/${d.id}/view`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1 bg-gold text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg hover:bg-gold-dark transition-colors"
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                              View
                            </a>
                            <a
                              href={`/api/documents/${d.id}/download`}
                              onClick={() => { setTimeout(onRefresh, 1500) }}
                              className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors ${
                                taken
                                  ? 'bg-white text-gray-500 border border-gray-200 hover:bg-gray-700 hover:text-white'
                                  : 'bg-gray-100 text-gray-600 hover:bg-gray-700 hover:text-white'
                              }`}
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1M7 10l5 5 5-5M12 15V3" />
                              </svg>
                              {taken ? 'Download again' : 'Download'}
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  )})}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  )
}

const CASE_TYPES = [
  'Wage & Hour',
  'Wrongful Termination',
  'Harassment / Discrimination',
  'Retaliation',
  'FMLA / Leave Violation',
  'Other',
]

// ─── Add Client Modal ─────────────────────────────────────────────────────────
/**
 * Adds the client and, in the same pass, the questions written for them alone.
 *
 * Most new clients need something the reusable sets do not cover, and the
 * questions almost always already exist as text — an email from the attorney, a
 * page of a discovery request. Pasting them here means they are read, reviewed
 * and sent in the same sitting as the client is created, instead of the office
 * having to come back to the client's page and do it a second time.
 *
 * The client row is saved first and on its own. Everything after it is optional:
 * abandoning the questions leaves a perfectly good client behind.
 */
function AddClientModal({
  caseFolderId,
  onClose,
  onAdded,
}: {
  /** The case this was opened from; null means Unassigned. */
  caseFolderId: string | null
  onClose: () => void
  onAdded: () => void
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [caseType, setCaseType] = useState(CASE_TYPES[0])
  const [lang, setLang] = useState<Lang>('en')
  const [special, setSpecial] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  /** Set once the client exists — from here the modal is the questions flow. */
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null)
  const [sending, setSending] = useState<
    {
      assignmentId: string
      setName: string
      email: string
      phone: string
      smsOptOut: boolean
      smsReady: boolean
      link: string
      lang: Lang
    } | null
  >(null)

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 10)
    setPhone(formatPhone(digits))
    setError('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const digits = phone.replace(/\D/g, '')
    if (!name.trim()) { setError('Name is required.'); return }
    if (digits.length < 7) { setError('Enter a valid phone number.'); return }

    setSaving(true)
    const post = (secondCase: boolean) =>
      fetch('/api/admin/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: digits, caseType, lang, secondCase }),
      }).catch(() => null)

    let res = await post(false)
    let data = res ? await res.json().catch(() => ({})) : {}

    /**
     * The number is already on file. Usually a mistake; occasionally the point
     * — one person suing two employers needs a row per employer, because a row
     * holds one set of questionnaire answers and the two jobs are not the same
     * facts. So it asks instead of refusing, and the client picks the case when
     * they sign in.
     */
    if (res?.status === 409 && data?.error === 'PHONE_IN_USE') {
      const ok = confirm(
        `${data.existingName} is already on file with this number.\n\n` +
        'Add this as a second case for the same person? They will choose which case to open when they sign in.'
      )
      if (!ok) { setSaving(false); setError(''); return }
      res = await post(true)
      data = res ? await res.json().catch(() => ({})) : {}
    }
    setSaving(false)

    if (!res) { setError('Could not reach the server. Check your connection and try again.'); return }
    if (!res.ok) { setError(data.error ?? 'Failed to add client.'); return }

    const newId: string = data.client?.id ?? ''

    // Filed on the way in. Adding somebody from inside a case and then finding
    // them in Unassigned is the kind of small betrayal that makes people stop
    // trusting the filing.
    if (newId && caseFolderId) {
      await fetch('/api/admin/clients', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: newId, caseFolderId }),
      }).catch(() => null)
    }

    // The list is refreshed here rather than at the end: the client is added,
    // whatever the admin does with the questions next.
    onAdded()
    if (!special.trim()) { onClose(); return }
    if (!newId) {
      setError('The client was added, but the questions could not be attached. Open the client and paste them there.')
      return
    }
    setCreated({ id: newId, name: name.trim() })
  }

  /** Fetches the address, link and language, then hands over to the send dialog. */
  const openSend = async (assignmentId: string, setName: string) => {
    const res = await fetch(`/api/admin/assignments/${assignmentId}/send`, {
          }).catch(() => null)
    const body = res?.ok ? await res.json().catch(() => ({})) : {}
    setSending({
      assignmentId,
      setName,
      email: body.email ?? '',
      phone: body.phone ?? '',
      smsOptOut: Boolean(body.smsOptOut),
      smsReady: body.smsReady !== false,
      // A link built here if the lookup failed, so the admin still has something
      // to copy rather than a dead end.
      link: body.link ?? `${window.location.origin}/questionnaire/${assignmentId}`,
      lang: toLang(body.lang ?? lang),
    })
  }

  if (created) {
    return sending ? (
      <SendAssignmentDialog
        assignmentId={sending.assignmentId}
        setName={sending.setName}
        clientName={created.name}
        link={sending.link}
        initialEmail={sending.email}
        initialPhone={sending.phone}
        smsOptOut={sending.smsOptOut}
        smsReady={sending.smsReady}
        initialLang={sending.lang}
        onClose={onClose}
        onSent={onClose}
      />
    ) : (
      <PasteQuestionsDialog
        clientId={created.id}
        clientName={created.name}
        initialText={special}
        autoGenerate
        onClose={onClose}
        onCreated={(assignmentId, setName, asDraft) => {
          if (asDraft) {
            alert(`"${setName}" was saved as a draft for ${created.name}. Open the client to release and send it.`)
            onClose()
            return
          }
          if (!assignmentId) { onClose(); return }
          openSend(assignmentId, setName)
        }}
      />
    )
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden animate-modal-in max-h-[92vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-black px-5 py-4 flex items-center justify-between shrink-0">
          <h3 className="text-white font-bold">Add New Client</h3>
          <button onClick={onClose} className="text-white/50 hover:text-white transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
            <div>
              <label className="label">Client Name</label>
              <input
                type="text"
                value={name}
                onChange={e => { setName(e.target.value); setError('') }}
                placeholder="Full name"
                className="input-field"
                autoFocus
              />
            </div>
            <div>
              <label className="label">Phone Number</label>
              <input
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={handlePhoneChange}
                placeholder="(310) 555-0000"
                className="input-field"
              />
              <p className="text-xs text-gray-400 mt-1">This is what the client will use to log in.</p>
            </div>
            <div>
              <label className="label">Case Type</label>
              <select
                value={caseType}
                onChange={e => setCaseType(e.target.value)}
                className="input-field appearance-none bg-white"
              >
                {CASE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Language</label>
              <select
                value={lang}
                onChange={e => setLang(toLang(e.target.value))}
                className="input-field appearance-none bg-white"
              >
                {LANGUAGES.map(l => (
                  <option key={l.code} value={l.code}>
                    {l.code === 'en' ? l.label : `${l.label} · ${LANG_ENGLISH_NAME[l.code]}`}
                  </option>
                ))}
              </select>
              <p className="text-xs text-gray-400 mt-1">
                What this client reads until they pick a language themselves — the invitation email
                and any questions below are written in it.
              </p>
            </div>

            {/* Questions for this client alone, which no reusable set covers. */}
            <div className="border-t border-gray-100 pt-4">
              <label className="label">
                Special Questions <span className="font-normal text-gray-400">· optional</span>
              </label>
              <textarea
                value={special}
                onChange={e => { setSpecial(e.target.value); setError('') }}
                rows={5}
                placeholder={'1. What time did you actually start and stop work each day?\n2. Were you given a 30-minute meal break? Yes/No\n3. Which of these do you still have: paystubs, schedules, text messages…'}
                className="input-field resize-none font-mono text-[13px] leading-relaxed"
              />
              <p className="text-xs text-gray-400 mt-1">
                Paste questions meant only for this client — from an email, a discovery request, a
                list in Word. The wording, the question type and the answer choices are worked out
                as soon as the client is added, and you check every one before anything is sent.
              </p>
            </div>
          </div>

          <div className="border-t border-gray-100 p-5 shrink-0 space-y-3">
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3">
                <p className="text-red-700 text-sm">{error}</p>
              </div>
            )}
            <div className="flex gap-3">
              <button type="button" onClick={onClose} className="flex-1 py-3 border-2 border-gray-200 rounded-xl text-gray-600 font-semibold text-sm hover:border-gray-300 transition-colors">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-3 bg-gold text-white rounded-xl font-semibold text-sm hover:bg-gold-dark transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
              >
                {saving && (
                  <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                )}
                {saving ? 'Adding…' : special.trim() ? 'Add & Build Questions' : 'Add Client'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Notification Panel ───────────────────────────────────────────────────────
function NotificationPanel({ onClose }: { onClose: () => void }) {
  const notifications = getSubmissionNotifications()

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden animate-modal-in"
        onClick={e => e.stopPropagation()}
      >
        <div className="bg-black px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-gold text-lg">🔔</span>
            <h3 className="text-white font-bold">Submission Notifications</h3>
          </div>
          <button onClick={onClose} className="text-white/50 hover:text-white transition-colors">
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-gray-100">
          {notifications.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-4xl mb-3">📭</p>
              <p className="text-gray-400 text-sm">No submissions yet.</p>
            </div>
          ) : (
            notifications.map(n => (
              <div key={n.id} className="px-5 py-4 flex items-start gap-3">
                <div className="w-9 h-9 bg-gold/10 rounded-xl flex items-center justify-center shrink-0 mt-0.5">
                  <svg className="w-4 h-4 text-gold" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-black">{n.clientName}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{n.caseType}</p>
                  <p className="text-xs text-gray-400 mt-1">
                    {new Date(n.submittedAt).toLocaleString('en-US', {
                      month: 'short', day: 'numeric', year: 'numeric',
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                </div>
                <span className="text-xs bg-green-100 text-green-700 font-semibold px-2 py-1 rounded-full shrink-0">
                  Submitted
                </span>
              </div>
            ))
          )}
        </div>

        <div className="px-5 py-4 border-t border-gray-100 bg-gray-50">
          <button
            onClick={onClose}
            className="w-full py-3 bg-black text-white font-semibold rounded-xl hover:bg-gray-900 transition-colors text-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Inline case-name editor ───────────────────────────────────────────────────
function CaseNameField({
  clientId,
  caseName,
  onSave,
  className,
}: {
  clientId: string
  caseName: string
  onSave: (clientId: string, value: string) => void
  className?: string
}) {
  const [value, setValue] = useState(caseName)

  useEffect(() => { setValue(caseName) }, [caseName])

  const isEmpty = value.trim().length === 0

  return (
    <input
      type="text"
      value={value}
      onChange={e => setValue(e.target.value)}
      onBlur={() => { if (value !== caseName) onSave(clientId, value) }}
      onClick={e => e.stopPropagation()}
      placeholder="+ Add case name"
      className={`${className} px-1.5 py-0.5 rounded-md border overflow-hidden text-ellipsis whitespace-nowrap transition-colors focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold/30 ${
        isEmpty
          ? 'bg-gold/10 border-gold/20 text-gold text-xs font-semibold hover:bg-gold/20'
          : 'bg-transparent border-transparent text-gray-700 text-xs italic hover:border-gray-300'
      }`}
    />
  )
}

// ─── Main Admin Page ──────────────────────────────────────────────────────────
export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedClient, setSelectedClient] = useState<AdminClient | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('progress')
  const [clientData, setClientData] = useState<{ qState: QuestionnaireState; documents: UploadedDocument[] } | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [showNotifications, setShowNotifications] = useState(false)
  /**
   * Which case the Add Client dialog was opened from.
   *
   * A client added inside a case is filed into it on the way in, so nobody has
   * to remember to go and put them somewhere afterwards. `folderId: null` is
   * Unassigned, which is a real place here rather than a mistake.
   */
  const [addingClient, setAddingClient] = useState<{ folderId: string | null } | null>(null)
  /** Whose texts are open; the id alone when it came from the office email, before the list has loaded. */
  const [textingClient, setTextingClient] = useState<{ id: string; name: string } | null>(null)
  const [allClients, setAllClients] = useState<AdminClient[]>([])
  /**
   * Work starts from a case now, not from a list of people.
   *
   * The flat client list was where everything happened and the case was a label
   * on it, which is backwards: a client matters because of the case they are on,
   * and two clients on one case had no place that showed them together. Opening
   * a case and working inside it is the way in — the people not yet filed are
   * under Unassigned.
   */
  const [activeTab, setActiveTab] = useState<'cases' | 'inbox' | 'intake' | 'question-sets' | 'fee-waiver' | 'consultations'>('cases')
  const [intakeSubmissions, setIntakeSubmissions] = useState<IntakeSubmission[]>([])
  const [viewingGFROGDraft, setViewingGFROGDraft] = useState<GeneratedGFROGDraft | null>(null)
  const [selectedSubmission, setSelectedSubmission] = useState<IntakeSubmission | null>(null)
  const [submissionNotes, setSubmissionNotes] = useState('')
  const router = useRouter()
  const [sessionEnded, setSessionEnded] = useState(false)

  /**
   * The cookie ran out while the panel was open.
   *
   * Signing in was checked once, when the page loaded, and the session lasts
   * eight hours — while this tab is left open for days. After that every call
   * came back 401 and nothing said so: the list kept whatever it last had, and
   * opening a client drew its empty default, so a client who had finished both
   * modules showed as Not Started at 0%. A screen that turns "I could not ask"
   * into "there is nothing" is the one the office cannot trust, so the first
   * 401 puts the login form back up and says why.
   */
  const endSession = useCallback(() => {
    clearAdminSession()
    setSelectedClient(null)
    setClientData(null)
    setSessionEnded(true)
    setAuthenticated(false)
  }, [])

  const fetchClients = useCallback(async () => {
    const res = await fetch('/api/admin/clients', {
            // Never the browser's copy. This panel is left open for days, and a
      // cached reply is a client list from whenever the tab was first opened.
      cache: 'no-store',
    }).catch(() => null)
    if (res?.status === 401) return endSession()
    if (res?.ok) {
      const { clients } = await res.json()
      setAllClients(clients ?? [])
    }
  }, [endSession])

  /**
   * Bring the list up to date without being asked.
   *
   * Everything on this screen was read once, when the tab was opened, and the
   * office leaves this tab open for days at a time. A client finishing their
   * questionnaire is the one event they are sitting here waiting for, and it
   * would land in the database while the panel still said "Not Started" —
   * against a client whose own modal, which fetches per client on open, said
   * Submitted in the same breath. Two panes of one screen disagreeing about
   * one client is worse than either being wrong, because it is the office's
   * reason to stop trusting the screen.
   *
   * Only while the tab is actually being looked at: a panel nobody has in
   * front of them does not need to poll a law firm's database all night.
   */
  useEffect(() => {
    if (!authenticated) return
    const refresh = () => {
      if (document.visibilityState === 'visible') fetchClients()
    }
    // Coming back to the tab is the common case — they answered the phone,
    // looked something up, and want the screen to be current when they return.
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    const id = setInterval(refresh, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      clearInterval(id)
    }
  }, [authenticated, fetchClients])

  /**
   * The server decides whether this browser is signed in.
   *
   * The flag in localStorage is a hint for drawing, nothing more: it survives
   * the cookie expiring, and a panel that believes it on its own shows an
   * office a screen full of empty tables where their clients should be.
   */
  useEffect(() => {
    let live = true
    ;(async () => {
      const res = await fetch('/api/admin/login', { cache: 'no-store' }).catch(() => null)
      const ok = Boolean(res?.ok && (await res.json().catch(() => ({}))).authenticated)
      if (!live) return
      // Already signed in and sent here with a page to return to: go there.
      const next = ok ? safeAdminReturn(new URLSearchParams(window.location.search).get('next')) : null
      if (next) { window.location.assign(next); return }
      if (!ok) clearAdminSession()
      setAuthenticated(ok)
      // The booking emails link to ?tab=consultations.
      const tabParam = new URLSearchParams(window.location.search).get('tab')
      if (tabParam === 'consultations') setActiveTab('consultations')
      if (tabParam === 'inbox') setActiveTab('inbox')
      // The email about a client's text links to ?texts=<client id>.
      const textsFor = new URLSearchParams(window.location.search).get('texts')
      if (ok && textsFor) setTextingClient({ id: textsFor, name: '' })
      if (ok) {
        setUnreadCount(getUnreadNotificationCount())
        fetchClients()
        setIntakeSubmissions(getIntakeSubmissions())
      }
      setLoading(false)
    })()
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (selectedSubmission) {
      setSubmissionNotes(selectedSubmission.notes || '')
    }
  }, [selectedSubmission])

  const handleLogout = async () => {
    // The cookie is the session; clearing the local flag alone would leave the
    // browser still able to read every client file.
    await fetch('/api/admin/login', { method: 'DELETE' }).catch(() => null)
    clearAdminSession()
    setAuthenticated(false)
  }

  const handleOpenNotifications = () => {
    setShowNotifications(true)
    markNotificationsRead()
    setUnreadCount(0)
  }

  const handleDeleteClient = async (clientId: string) => {
    if (!confirm('Remove this client? Their questionnaire data will also be deleted.')) return
    await fetch(`/api/admin/clients?id=${clientId}`, {
      method: 'DELETE',
          })
    fetchClients()
  }

  const handleReviewSubmission = (submissionId: string) => {
    const submission = intakeSubmissions.find(s => s.id === submissionId)
    if (submission) {
      markIntakeSubmissionReviewed(submissionId, submissionNotes)
      setIntakeSubmissions(prev =>
        prev.map(s =>
          s.id === submissionId
            ? { ...s, reviewed: true, notes: submissionNotes || s.notes }
            : s
        )
      )
    }
  }

  const handleDeleteSubmission = (submissionId: string) => {
    if (!confirm('Delete this intake submission? This cannot be undone.')) return
    deleteIntakeSubmission(submissionId)
    setIntakeSubmissions(prev => prev.filter(s => s.id !== submissionId))
    setSelectedSubmission(null)
  }

  const handleExportSubmissions = () => {
    const csv = exportIntakeSubmissionsAsCSV()
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `intake-submissions-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleShareClientLink = (client: AdminClient) => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://jacklaw-portal.vercel.app'
    const reminderLink = `${baseUrl}/client?clientId=${client.id}`

    navigator.clipboard.writeText(reminderLink).then(() => {
      alert(`Link copied to clipboard!\n\n${reminderLink}`)
    }).catch(() => {
      alert(`Copy this link and send it to the client:\n\n${reminderLink}`)
    })
  }

  const handlePrintClient = async (client: AdminClient) => {
    const res = await fetch(`/api/admin/questionnaire/pdf?clientId=${client.id}`, {
          })
    if (!res.ok) {
      alert('Failed to generate PDF. Please try again.')
      return
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${client.name.replace(/[^a-z0-9]+/gi, '-')}-intake.pdf`
    a.click()
    URL.revokeObjectURL(url)
  }

  /**
   * This client's own tags.
   *
   * Written straight through rather than waiting for the refetch: typing a tag
   * and watching it sit still reads as the click not having worked.
   */
  const handleRetagClient = async (clientId: string, tags: string[]) => {
    setAllClients(prev => prev.map(c => (c.id === clientId ? { ...c, tags } : c)))
    await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: clientId, tags }),
    }).catch(() => null)
    fetchClients()
  }

  /** The language their reminders go out in. Empty means "guess from answers". */
  const handleSetLang = async (clientId: string, portalLang: string) => {
    setAllClients(prev => prev.map(c => (c.id === clientId ? { ...c, portalLang } : c)))
    await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: clientId, portalLang }),
    }).catch(() => null)
    fetchClients()
  }

  /**
   * Stops texts and calls to this client's number, on every case it is on.
   * The office can always honour a request to stop; only the client can opt
   * back in, by texting START.
   */
  const handleStopTexting = async (clientId: string) => {
    if (!confirm('Stop all texts and calls to this number, on every case it is on? Only the client can turn them back on, by texting START.')) return
    const res = await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: clientId, stopTexting: true }),
    }).catch(() => null)
    if (!res?.ok) alert('The opt-out could not be recorded. Please try again.')
    fetchClients()
  }

  const handleUpdateCaseName = async (clientId: string, caseName: string) => {
    setAllClients(prev => prev.map(c => (c.id === clientId ? { ...c, caseName } : c)))
    const res = await fetch('/api/admin/clients', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: clientId, caseName }),
    })
    if (!res.ok) {
      alert('Failed to save case name. Please try again.')
      fetchClients()
    }
  }

  const handleAddClientFromIntake = (submission: IntakeSubmission) => {
    const answers = submission.answers
    const clientName = String(answers.legal_name || 'New Client')
    const phone = String(answers.phone_number || '')

    if (!phone.trim()) {
      alert('Phone number is required from intake form to add client.')
      return
    }

    // A number already on file is usually a mistake and occasionally a second
    // case for the same person, so it asks rather than refusing.
    const existing = allClients.find(c => c.phone.replace(/\D/g, '') === phone.replace(/\D/g, ''))
    if (existing && !confirm(
      `${existing.name} is already on file with this number.\n\n` +
      'Add this as a second case for the same person? They will choose which case to open when they sign in.'
    )) return

    // Use the API to add client
    fetch('/api/admin/clients', {
      method: 'POST',
            body: JSON.stringify({
        name: clientName,
        phone: phone,
        caseType: 'Employment Law', // Default case type
        secondCase: Boolean(existing),
      }),
    }).then(res => {
      if (res.ok) {
        fetchClients()
        setSelectedSubmission(null)
        alert(`Client "${clientName}" added successfully!`)
      } else {
        alert('Failed to add client. Please try again.')
      }
    })
  }

  /**
   * Re-read one client's documents.
   *
   * The download is a plain link — the browser handles it, so nothing comes
   * back to say it happened. This is called just after the click to pick up the
   * stamp the download route writes, which is what turns the row green.
   */
  const refreshClientDocuments = async (clientId: string) => {
    const res = await fetch(`/api/admin/documents?clientId=${clientId}`, {
          }).catch(() => null)
    if (!res?.ok) return
    const { documents } = await res.json()
    setClientData(prev => (prev ? { ...prev, documents: documents ?? prev.documents } : prev))
    fetchClients()
  }

  const handleViewClient = async (client: AdminClient) => {
    const [qRes, docsRes] = await Promise.all([
      fetch(`/api/admin/questionnaire?clientId=${client.id}`, undefined),
      fetch(`/api/admin/documents?clientId=${client.id}`, undefined),
    ])
    if (qRes.status === 401 || docsRes.status === 401) return endSession()
    // Anything else that failed is said, not drawn: an empty state here reads
    // as a client who never started.
    if (!qRes.ok || !docsRes.ok) {
      const failed = !qRes.ok ? qRes : docsRes
      const { error } = await failed.json().catch(() => ({ error: '' }))
      alert(`Could not load ${client.name}'s file${error ? `: ${error}` : ''}. Try again.`)
      return
    }
    const { state } = await qRes.json()
    const { documents } = await docsRes.json()
    setClientData({
      qState: state ?? { answers: {}, completedSections: [], submitted: false, lastSaved: '' },
      documents: documents ?? [],
    })
    setSelectedClient(client)
  }

  /**
   * The same window, opened at the reading instead of at Progress.
   *
   * Deliberately the same window rather than one of its own: the analysis is
   * about these answers and these documents, and a reader who doubts a line of
   * it should be one tab away from what raised it.
   */
  const handleAnalyzeClient = async (client: AdminClient) => {
    setDetailTab('analysis')
    await handleViewClient(client)
  }

  const getStatus = (client: AdminClient) => STATUS_LABEL[clientStatus(client)]

  /**
   * How many rows share each phone number.
   *
   * One person suing two employers is two rows, because a row holds one set of
   * questionnaire answers and the two jobs are not the same facts. Left
   * unmarked they read as two different people with the same name, which is
   * what the office was working around by inventing a second number.
   */
  const casesOnNumber = allClients.reduce<Record<string, number>>((acc, c) => {
    const digits = c.phone.replace(/\D/g, '')
    acc[digits] = (acc[digits] ?? 0) + 1
    return acc
  }, {})
  const sameName = (c: AdminClient) => casesOnNumber[c.phone.replace(/\D/g, '')] > 1

  if (loading) return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <div className="bg-black h-14 border-b border-white/10" />
      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
              <div className="animate-shimmer h-8 w-12 rounded-lg mb-2" />
              <div className="animate-shimmer h-3 w-20 rounded" />
            </div>
          ))}
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100">
            <div className="animate-shimmer h-5 w-24 rounded" />
          </div>
          {[...Array(4)].map((_, i) => (
            <div key={i} className="px-6 py-4 border-b border-gray-50 flex gap-4">
              <div className="animate-shimmer h-4 w-32 rounded" />
              <div className="animate-shimmer h-4 w-24 rounded" />
              <div className="animate-shimmer h-4 w-16 rounded" />
            </div>
          ))}
        </div>
      </main>
    </div>
  )
  if (!authenticated)
    return (
      <AdminLogin
        notice={sessionEnded ? 'You were signed out after 8 hours. Sign in again to see current answers.' : undefined}
        onLogin={() => {
          // Sent here from a case reading or factual brief? Go back to it (lib/adminReturn.ts).
          const next = safeAdminReturn(new URLSearchParams(window.location.search).get('next'))
          if (next) { window.location.assign(next); return }
          setSessionEnded(false); setAuthenticated(true); fetchClients()
          const textsFor = new URLSearchParams(window.location.search).get('texts')
          if (textsFor) setTextingClient({ id: textsFor, name: '' })
        }}
      />
    )

  const submitted = allClients.filter(c => c.questionnaire.submitted).length
  const inProgress = allClients.filter(c => !c.questionnaire.submitted && c.questionnaire.completedSections.length > 0).length
  const totalDocs = allClients.reduce((acc, c) => acc + c.documentCount, 0)

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col animate-fade-in">
      {/* Header */}
      <header className="bg-black border-b border-white/10">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
          <button
            onClick={() => router.push('/')}
            className="flex items-center gap-3 hover:opacity-80 transition-opacity"
          >
            <Image src="/logo.png" alt="866 JACK LAW" width={40} height={40} className="rounded-sm" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-white font-bold text-sm">JACKLAW</span>
                <span className="bg-gold text-white text-xs font-bold px-2 py-0.5 rounded">ADMIN</span>
              </div>
              <p className="text-white/40 text-xs">Internal Management Panel</p>
            </div>
          </button>
          <div className="flex items-center gap-3">
            {/* Notification bell */}
            <button
              onClick={handleOpenNotifications}
              className="relative p-2 text-white/50 hover:text-white transition-colors"
              aria-label="Notifications"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-gold text-white text-xs font-bold rounded-full flex items-center justify-center animate-pulse">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              onClick={() => router.push('/')}
              className="text-white/40 hover:text-white text-sm transition-colors hidden sm:block"
            >
              Portal ↗
            </button>
            <button
              onClick={handleLogout}
              className="text-white/40 hover:text-red-400 text-sm transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>


      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6">
        {/* New submission alert banner */}
        {unreadCount > 0 && (
          <button
            onClick={handleOpenNotifications}
            className="w-full mb-5 flex items-center gap-3 bg-gold/10 border border-gold/30 rounded-2xl px-5 py-4 text-left hover:bg-gold/15 transition-colors"
          >
            <span className="text-2xl">🔔</span>
            <div className="flex-1">
              <p className="font-semibold text-black text-sm">
                {unreadCount} new submission{unreadCount > 1 ? 's' : ''} since your last visit
              </p>
              <p className="text-xs text-gray-500 mt-0.5">Tap to view details</p>
            </div>
            <svg className="w-5 h-5 text-gold shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}

        {/* Tabs */}
        <div className="mb-6 border-b border-gray-200">
          <div className="flex gap-6">
            <button
              onClick={() => setActiveTab('cases')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'cases'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Cases
            </button>
            <button
              onClick={() => setActiveTab('inbox')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'inbox'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Inbox
            </button>
            <button
              onClick={() => setActiveTab('intake')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'intake'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Intake Submissions ({intakeSubmissions.length})
            </button>
            <button
              onClick={() => setActiveTab('question-sets')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'question-sets'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Question Sets
            </button>
            <button
              onClick={() => setActiveTab('fee-waiver')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'fee-waiver'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Fee Waiver
            </button>
            <button
              onClick={() => setActiveTab('consultations')}
              className={`pb-3 font-semibold transition-colors ${
                activeTab === 'consultations'
                  ? 'border-b-2 border-gold text-black'
                  : 'text-gray-500 hover:text-black'
              }`}
            >
              Consultations
            </button>
          </div>
        </div>

        {/* Page title */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-black">
            {activeTab === 'cases' ? 'Cases'
              : activeTab === 'inbox' ? 'Inbox'
              : activeTab === 'intake' ? 'Intake Submissions'
              : activeTab === 'fee-waiver' ? 'Fee Waiver'
              : activeTab === 'consultations' ? 'Consultations'
              : 'Question Sets'}
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            {activeTab === 'cases'
              ? `${allClients.length} clients across your cases — open a case to work in it`
              : activeTab === 'inbox'
              ? 'Every text on the firm\'s number, clients and people not on file yet'
              : activeTab === 'intake'
              ? `${intakeSubmissions.length} total submissions · ${intakeSubmissions.filter(s => !s.reviewed).length} unreviewed`
              : activeTab === 'fee-waiver'
              ? 'Court fee waiver questions (FW-001), sent in each client\'s language'
              : activeTab === 'consultations'
              ? 'Free consultations booked on /book, each checked for conflicts before anyone meets'
              : 'Reusable questionnaires you can send to individual clients'}
          </p>
        </div>

        {activeTab === 'cases' && (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
              {[
                { label: 'Total Clients', value: allClients.length, color: 'text-black' },
                { label: 'Submitted', value: submitted, color: 'text-green-600' },
                { label: 'In Progress', value: inProgress, color: 'text-amber-600' },
                { label: 'Documents', value: totalDocs, color: 'text-gold' },
              ].map((stat, i) => (
                <div key={stat.label} className={`bg-white rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-md transition-shadow duration-200 animate-slide-up stagger-${i + 1}`}>
                  <p className={`text-3xl font-bold ${stat.color}`}>{stat.value}</p>
                  <p className="text-xs text-gray-400 mt-1">{stat.label}</p>
                </div>
              ))}
            </div>


            <CaseFoldersPanel
              clients={allClients}
              onChanged={fetchClients}
              onView={handleViewClient}
              onAnalyze={handleAnalyzeClient}
              onShare={handleShareClientLink}
              onPrint={handlePrintClient}
              onDelete={handleDeleteClient}
              onAddClient={folderId => setAddingClient({ folderId })}
              onRetagClient={handleRetagClient}
              onSetLang={handleSetLang}
              onStopTexting={handleStopTexting}
              onText={c => setTextingClient({ id: c.id, name: c.name })}
            />
          </>
        )}


        {activeTab === 'question-sets' && <QuestionSetsPanel />}

        {activeTab === 'fee-waiver' && <FeeWaiverPanel />}

        {activeTab === 'consultations' && <ConsultationsPanel />}

        {activeTab === 'inbox' && <InboxPanel />}

        {/* Intake Submissions View */}
        {activeTab === 'intake' && (
          <>
            {intakeSubmissions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
                <p className="text-4xl mb-3">📋</p>
                <p className="text-gray-600 font-medium">No submissions yet</p>
                <p className="text-sm text-gray-400 mt-1">Intake forms submitted by clients will appear here</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Export button */}
                <div className="flex justify-end">
                  <button
                    onClick={handleExportSubmissions}
                    className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Export as CSV
                  </button>
                </div>

                {/* Submissions list */}
                <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                  {/* Mobile cards */}
                  <div className="divide-y divide-gray-50 sm:hidden">
                    {intakeSubmissions.map(submission => {
                      const gfrogDraft = getGeneratedGFROGDraftForSubmission(submission.id)
                      return (
                        <div key={submission.id} className="p-4 transition-colors duration-150 hover:bg-gray-50/80">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex-1">
                              <p className="font-semibold text-gray-900 text-sm">
                                {new Date(submission.timestamp).toLocaleDateString('en-US', {
                                  month: 'short', day: 'numeric', year: 'numeric'
                                })}
                              </p>
                              <p className="text-xs text-gray-400 mt-0.5">
                                {new Date(submission.timestamp).toLocaleTimeString('en-US', {
                                  hour: 'numeric', minute: '2-digit',                               })}
                              </p>
                              {gfrogDraft && (
                                <span className="text-xs font-semibold text-blue-600 mt-2 block">✓ GFROG responses auto-generated</span>
                              )}
                            </div>
                            <span className={`text-xs font-semibold px-2 py-1 rounded-full ${
                              submission.reviewed
                                ? 'bg-green-100 text-green-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}>
                              {submission.reviewed ? 'Reviewed' : 'Unreviewed'}
                            </span>
                          </div>
                          {submission.notes && (
                            <p className="text-sm text-gray-600 mb-3 p-2 bg-gray-50 rounded border border-gray-200">{submission.notes}</p>
                          )}
                          <div className="flex gap-2 flex-col">
                            <button
                              onClick={() => setSelectedSubmission(submission)}
                              className="text-center text-sm font-medium text-gold py-2 border border-gold/30 rounded-xl transition-all duration-150 hover:bg-gold hover:text-white active:scale-[0.97]"
                            >
                              View Details
                            </button>
                            {gfrogDraft && (
                              <button
                                onClick={() => setViewingGFROGDraft(gfrogDraft)}
                                className="text-center text-sm font-medium text-blue-600 py-2 border border-blue-300 rounded-xl transition-all duration-150 hover:bg-blue-600 hover:text-white active:scale-[0.97]"
                              >
                                View Generated GFROG Responses
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteSubmission(submission.id)}
                              className="px-3 py-2 border border-red-200 text-red-400 rounded-xl transition-all duration-150 hover:bg-red-500 hover:text-white active:scale-[0.97]"
                              aria-label="Delete"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden sm:block">
                    <table className="w-full">
                      <thead>
                        <tr className="bg-gray-50/50 border-b border-gray-100">
                          {['Submitted', 'Status', 'GFROG', ''].map(h => (
                            <th key={h} className="text-left text-xs font-semibold text-gray-400 uppercase tracking-wider px-6 py-3">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {intakeSubmissions.map(submission => {
                          const gfrogDraft = getGeneratedGFROGDraftForSubmission(submission.id)
                          return (
                            <tr key={submission.id} className="hover:bg-gray-50/50 transition-colors group">
                              <td className="px-6 py-4">
                                <div>
                                  <p className="font-semibold text-gray-900 text-sm">
                                    {new Date(submission.timestamp).toLocaleDateString('en-US', {
                                      month: 'short', day: 'numeric', year: 'numeric'
                                    })}
                                  </p>
                                  <p className="text-xs text-gray-400 mt-0.5">
                                    {new Date(submission.timestamp).toLocaleTimeString('en-US', {
                                      hour: 'numeric', minute: '2-digit',                                   })}
                                  </p>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                                  submission.reviewed
                                    ? 'bg-green-100 text-green-700'
                                    : 'bg-amber-100 text-amber-700'
                                }`}>
                                  {submission.reviewed ? 'Reviewed' : 'Unreviewed'}
                                </span>
                              </td>
                              <td className="px-6 py-4">
                                {gfrogDraft ? (
                                  <span className="text-xs font-semibold text-blue-600">✓ Generated</span>
                                ) : (
                                  <span className="text-xs text-gray-400">—</span>
                                )}
                              </td>
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-all duration-150">
                                  <button
                                    onClick={() => setSelectedSubmission(submission)}
                                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gold/10 text-gold hover:bg-gold hover:text-white transition-all active:scale-[0.97]"
                                  >
                                    View →
                                  </button>
                                  {gfrogDraft && (
                                    <button
                                      onClick={() => setViewingGFROGDraft(gfrogDraft)}
                                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white transition-all active:scale-[0.97]"
                                    >
                                      GFROG →
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleDeleteSubmission(submission.id)}
                                    className="p-1.5 rounded-lg text-gray-300 hover:bg-red-50 hover:text-red-400 transition-all active:scale-[0.97]"
                                    aria-label="Delete"
                                  >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        <p className="text-xs text-gray-400 mt-6 text-center">
          JACKLAW Admin Panel · All client data is attorney-client privileged · Internal use only
        </p>
      </main>

      {/* GFROG Draft Viewer Modal */}
      {viewingGFROGDraft && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setViewingGFROGDraft(null)}>
          <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-auto shadow-2xl animate-modal-in" onClick={e => e.stopPropagation()}>
            <div className="sticky top-0 bg-black px-6 py-4 flex items-center justify-between border-b border-white/10">
              <div>
                <h3 className="text-white font-bold">Generated GFROG Responses</h3>
                <p className="text-white/50 text-xs mt-1">Auto-generated from client intake • Set {viewingGFROGDraft.setNumber}</p>
              </div>
              <button onClick={() => setViewingGFROGDraft(null)} className="text-white/50 hover:text-white transition-colors">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <p className="text-sm text-blue-900">
                  <strong>Case:</strong> {viewingGFROGDraft.matterName}<br/>
                  <strong>Responding Party:</strong> {viewingGFROGDraft.respondingParty}<br/>
                  <strong>Generated:</strong> {new Date(viewingGFROGDraft.generatedAt).toLocaleString()}
                </p>
              </div>

              {(() => {
                try {
                  const responseSet = JSON.parse(viewingGFROGDraft.responseJson)
                  return (
                    <div>
                      <p className="font-semibold text-gray-900 mb-3">
                        {responseSet.responses.length} Interrogatory Responses
                      </p>
                      <div className="space-y-3 max-h-[calc(90vh-300px)] overflow-y-auto">
                        {responseSet.responses.map((resp: any, idx: number) => (
                          <details key={idx} className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50">
                            <summary className="cursor-pointer font-semibold text-gray-900 text-sm">
                              Interrogatory {resp.interrogatoryNumber}: {resp.interrogatoryLabel}
                            </summary>
                            <div className="mt-3 space-y-2 text-sm text-gray-600">
                              {resp.intakeAnswers.length > 0 && (
                                <div>
                                  <p className="font-semibold text-gray-700 text-xs mb-1">Related Intake Answers:</p>
                                  {resp.intakeAnswers.map((ans: any, i: number) => (
                                    <p key={i} className="text-xs text-gray-600 ml-2">
                                      <strong>{ans.question}:</strong> {ans.answer}
                                    </p>
                                  ))}
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-gray-700 text-xs mb-1">Draft Response:</p>
                                <p className="text-xs font-mono whitespace-pre-wrap text-gray-700 ml-2">{resp.draftResponse}</p>
                              </div>
                            </div>
                          </details>
                        ))}
                      </div>

                      <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                        <p className="text-xs text-amber-900">
                          <strong>⚠️ Attorney Review Required:</strong> These responses were auto-generated from client intake answers. An attorney must review, refine, and approve all responses before filing. Adjust language for formal discovery compliance as needed.
                        </p>
                      </div>

                      <div className="flex gap-3 mt-4">
                        <button
                          onClick={() => {
                            const text = JSON.stringify(JSON.parse(viewingGFROGDraft.responseJson), null, 2)
                            navigator.clipboard.writeText(text)
                            alert('Responses copied to clipboard!')
                          }}
                          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-semibold transition-colors"
                        >
                          Copy to Clipboard
                        </button>
                        <button
                          onClick={() => setViewingGFROGDraft(null)}
                          className="flex-1 border-2 border-gray-200 text-gray-700 hover:bg-gray-50 py-2 rounded-lg text-sm font-semibold transition-colors"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )
                } catch (e) {
                  return <p className="text-red-600 text-sm">Error loading responses</p>
                }
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Add client modal */}
      {textingClient && (
        <TextThreadDialog
          clientId={textingClient.id}
          clientName={textingClient.name || allClients.find(c => c.id === textingClient.id)?.name || 'this client'}
          onClose={() => {
            setTextingClient(null)
            // Closed after arriving from the email: the address should not reopen it on reload.
            const url = new URL(window.location.href)
            if (url.searchParams.has('texts')) { url.searchParams.delete('texts'); window.history.replaceState(null, '', url) }
          }}
        />
      )}

      {addingClient && (
        <AddClientModal
          caseFolderId={addingClient.folderId}
          onClose={() => setAddingClient(null)}
          onAdded={fetchClients}
        />
      )}

      {/* Notification panel */}
      {showNotifications && (
        <NotificationPanel onClose={() => setShowNotifications(false)} />
      )}

      {/* Client detail modal */}
      {selectedClient && clientData && (
        <ClientDetailModal
          client={selectedClient}
          qState={clientData.qState}
          documents={clientData.documents}
          onClose={() => { setSelectedClient(null); setClientData(null); setDetailTab('progress') }}
          onRefresh={() => refreshClientDocuments(selectedClient.id)}
          initialTab={detailTab}
        />
      )}

      {/* Intake submission detail modal */}
      {selectedSubmission && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto animate-slide-up">
            <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between">
              <h2 className="font-bold text-lg text-black">Submission Details</h2>
              <button
                onClick={() => setSelectedSubmission(null)}
                className="text-gray-400 hover:text-gray-600 transition-colors"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-6 py-6 space-y-6">
              {/* Timestamp and status */}
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Submitted</p>
                  <p className="text-base font-semibold text-black mt-1">
                    {new Date(selectedSubmission.timestamp).toLocaleDateString('en-US', {
                      month: 'long', day: 'numeric', year: 'numeric'
                    })} at {new Date(selectedSubmission.timestamp).toLocaleTimeString('en-US', {
                      hour: 'numeric', minute: '2-digit',                     })}
                  </p>
                </div>
                <span className={`text-sm font-semibold px-3 py-1.5 rounded-full ${
                  selectedSubmission.reviewed
                    ? 'bg-green-100 text-green-700'
                    : 'bg-amber-100 text-amber-700'
                }`}>
                  {selectedSubmission.reviewed ? '✓ Reviewed' : 'Pending Review'}
                </span>
              </div>

              {/* Notes editor */}
              <div>
                <label className="label">Admin Notes</label>
                <textarea
                  value={submissionNotes}
                  onChange={e => setSubmissionNotes(e.target.value)}
                  placeholder="Add notes about this submission..."
                  rows={4}
                  className="input-field resize-none"
                />
              </div>

              {/* Submission answers preview */}
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider font-semibold mb-3">Submission Data</p>
                <div className="bg-gray-50 rounded-xl border border-gray-200 overflow-hidden">
                  <div className="max-h-96 overflow-y-auto">
                    {Object.entries(selectedSubmission.answers).map(([key, value], idx) => {
                      // Convert snake_case to Title Case
                      const label = key
                        .split('_')
                        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                        .join(' ')

                      const displayValue = Array.isArray(value)
                        ? value.join(', ')
                        : String(value || '(empty)')

                      return (
                        <div
                          key={key}
                          className={`px-4 py-3 border-b border-gray-200 last:border-b-0 ${
                            idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'
                          }`}
                        >
                          <p className="text-xs font-semibold text-gray-500 mb-1">{label}</p>
                          <p className="text-sm text-gray-700 break-words">{displayValue}</p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Action buttons */}
              <div className="space-y-2">
                <button
                  onClick={() => handleAddClientFromIntake(selectedSubmission)}
                  className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-semibold transition-colors active:scale-[0.97] flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  Add Client from Intake
                </button>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      handleReviewSubmission(selectedSubmission.id)
                      setSelectedSubmission(null)
                    }}
                    className="flex-1 bg-gold hover:bg-gold-dark text-white py-3 rounded-xl font-semibold transition-colors active:scale-[0.97]"
                  >
                    {selectedSubmission.reviewed ? 'Update Notes' : 'Mark as Reviewed'}
                  </button>
                  <button
                    onClick={() => {
                      handleDeleteSubmission(selectedSubmission.id)
                      setSelectedSubmission(null)
                    }}
                    className="flex-1 border-2 border-red-200 text-red-400 hover:bg-red-50 py-3 rounded-xl font-semibold transition-colors active:scale-[0.97]"
                  >
                    Delete
                  </button>
                  <button
                    onClick={() => setSelectedSubmission(null)}
                    className="flex-1 border-2 border-gray-200 text-gray-700 hover:bg-gray-50 py-3 rounded-xl font-semibold transition-colors active:scale-[0.97]"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
