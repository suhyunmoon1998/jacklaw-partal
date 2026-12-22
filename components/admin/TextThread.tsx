'use client'

/**
 * One conversation from the firm's number, and a box to answer it.
 *
 * Drawn inside the client-row dialog (TextThreadDialog) and inside the Inbox
 * (InboxPanel). Which conversation it is, and who may be texted, is the
 * endpoint's business — this only reads it and posts the office's reply.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { LANG_ENGLISH_NAME, isLang } from '@/lib/langs'

/** As lib/textThread.ts allows; repeated here so this client file does not import a server one. */
const REPLY_MAX = 1000
const FIRM = '866 JACK LAW'

interface Text {
  id: string
  way: 'in' | 'out'
  body: string
  english: string
  at: string
  status: string
  files: number
  failed: boolean
}

interface Thread {
  texts: Text[]
  smsOptOut: boolean
  lang: string
  ready: boolean
  error?: string
}

const when = (iso: string) =>
  iso
    ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : ''

export interface ReplyTemplate {
  label: string
  text: string
}

export default function TextThread({
  endpoint,
  title,
  name,
  subtitle = "From the firm's number, the one they text. The newest 50 each way.",
  onClose,
  onSent,
  templates = [],
}: {
  /** GET reads the conversation, POST { body } sends a reply. */
  endpoint: string
  /** The heading above the conversation. */
  title: string
  /** Who the texts go to, as the send confirmation and opt-out line say it. */
  name: string
  subtitle?: string
  onClose?: () => void
  /** After a reply goes out, so a list beside this can move the conversation up. */
  onSent?: () => void
  /** Ready-made texts the office can drop into the box and edit before sending. */
  templates?: ReplyTemplate[]
}) {
  const [thread, setThread] = useState<Thread | null>(null)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoadError('')
    const res = await fetch(endpoint, { cache: 'no-store' }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setLoadError(body.error || 'The texts could not be loaded.'); return }
    setThread(body as Thread)
  }, [endpoint])

  useEffect(() => { setThread(null); setDraft(''); setSendError(''); load() }, [load])
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [thread])

  const outgoing = draft.trim().toUpperCase().startsWith(FIRM) ? draft.trim() : `${FIRM}: ${draft.trim()}`
  const tooLong = outgoing.length > REPLY_MAX
  const canSend = Boolean(thread?.ready && !thread.smsOptOut && draft.trim() && !tooLong && !sending)
  const langName = thread && isLang(thread.lang) ? LANG_ENGLISH_NAME[thread.lang] : ''

  const send = async () => {
    if (!canSend) return
    if (!confirm(`Text this to ${name}?\n\n${outgoing}`)) return
    setSending(true)
    setSendError('')
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: draft }),
    }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    setSending(false)
    if (!res?.ok) {
      setSendError(body.error || 'The text may not have gone out. Reload the conversation before sending it again.')
      if (body.uncertain) load()
      return
    }
    setDraft('')
    load()
    onSent?.()
  }

  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="px-5 pt-5 pb-3 border-b border-gray-100 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-black truncate">{title}</h3>
          <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>
        </div>
        <button onClick={load} className="text-xs font-semibold text-gold hover:underline">Reload</button>
        {onClose && <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-lg leading-none">×</button>}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-gray-50/60">
        {loadError && <p className="text-sm text-red-600">{loadError}</p>}
        {!thread && !loadError && <p className="text-sm text-gray-400">Loading…</p>}
        {thread?.error && <p className="text-sm text-amber-700">{thread.error}</p>}
        {thread && !thread.error && thread.texts.length === 0 && (
          <p className="text-sm text-gray-400">No texts with this number yet.</p>
        )}
        {thread?.texts.map(t => (
          <div key={t.id} className={`flex ${t.way === 'out' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
              t.way === 'out' ? 'bg-gold/10 text-gray-900' : 'bg-white border border-gray-200 text-gray-900'
            }`}>
              <p className="whitespace-pre-wrap break-words">{t.body || <span className="italic text-gray-400">No words</span>}</p>
              {t.english && <p className="whitespace-pre-wrap break-words text-xs text-gray-500 mt-1.5 border-t border-gray-200/70 pt-1.5">{t.english}</p>}
              <p className={`text-[10px] mt-1 ${t.failed ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>
                {when(t.at)}
                {t.files > 0 && ` · ${t.files} file${t.files === 1 ? '' : 's'} (in the office email)`}
                {t.way === 'out' && t.status && ` · ${t.failed ? 'NOT delivered' : t.status}`}
              </p>
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <div className="px-5 py-4 border-t border-gray-100">
        {thread?.smsOptOut ? (
          <p className="text-sm text-red-700">{name} asked us to stop texting. Call them instead.</p>
        ) : thread && !thread.ready ? (
          <p className="text-sm text-gray-500">Texting is not switched on for this portal.</p>
        ) : (
          <>
            {templates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                <span className="text-[11px] text-gray-400">Insert:</span>
                {templates.map(tpl => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setDraft(tpl.text)}
                    className="text-[11px] font-semibold px-2 py-1 rounded-md border border-gray-200 text-gray-600 hover:border-gold hover:text-gold"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}
            <textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              rows={3}
              placeholder={langName && langName !== 'English' ? `Write in ${langName}. They read exactly what you write.` : 'Your reply'}
              className="input-field text-sm w-full resize-y"
            />
            <div className="flex items-center gap-3 mt-2">
              <p className={`text-[11px] flex-1 ${tooLong ? 'text-red-600' : 'text-gray-400'}`}>
                Goes out as “{FIRM}: …” · {outgoing.length}/{REPLY_MAX}
                {langName && langName !== 'English' && ` · not translated: write it in ${langName}`}
              </p>
              <button
                onClick={send}
                disabled={!canSend}
                className="text-sm font-semibold px-4 py-2 rounded-lg bg-gold text-white disabled:opacity-40"
              >
                {sending ? 'Sending…' : 'Send text'}
              </button>
            </div>
            {sendError && <p className="text-xs text-red-600 mt-2">{sendError}</p>}
          </>
        )}
      </div>
    </div>
  )
}
