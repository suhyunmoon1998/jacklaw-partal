'use client'

/**
 * The texts between the office and one client, and a box to answer them.
 *
 * Opened from a client's row (Texts), and from the email the office gets when
 * a client texts (lib/officeNotice.ts links to /admin?texts=<id>). The answer
 * goes from the firm's number — the one the client texted — so it lands in the
 * same conversation on their phone. See lib/textThread.ts.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import ModalPortal from '@/components/ModalPortal'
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

export default function TextThreadDialog({
  clientId,
  clientName,
  onClose,
}: {
  clientId: string
  clientName: string
  onClose: () => void
}) {
  const [thread, setThread] = useState<Thread | null>(null)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    setLoadError('')
    const res = await fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/texts`, { cache: 'no-store' }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setLoadError(body.error || 'The texts could not be loaded.'); return }
    setThread(body as Thread)
  }, [clientId])

  useEffect(() => { load() }, [load])
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [thread])

  const outgoing = draft.trim().toUpperCase().startsWith(FIRM) ? draft.trim() : `${FIRM}: ${draft.trim()}`
  const tooLong = outgoing.length > REPLY_MAX
  const canSend = Boolean(thread?.ready && !thread.smsOptOut && draft.trim() && !tooLong && !sending)
  const langName = thread && isLang(thread.lang) ? LANG_ENGLISH_NAME[thread.lang] : ''

  const send = async () => {
    if (!canSend) return
    if (!confirm(`Text this to ${clientName}?\n\n${outgoing}`)) return
    setSending(true)
    setSendError('')
    const res = await fetch(`/api/admin/clients/${encodeURIComponent(clientId)}/texts`, {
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
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black/70 z-[60] flex items-center justify-center p-4" onClick={onClose}>
        <div
          className="bg-white rounded-2xl w-full max-w-lg shadow-2xl animate-modal-in flex flex-col max-h-[90vh]"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-5 pt-5 pb-3 border-b border-gray-100 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-bold text-black truncate">Texts with {clientName}</h3>
              <p className="text-xs text-gray-400 mt-0.5">From the firm&apos;s number, the one they text. The newest 50 each way.</p>
            </div>
            <button onClick={load} className="text-xs font-semibold text-gold hover:underline">Reload</button>
            <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-lg leading-none">×</button>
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
              <p className="text-sm text-red-700">{clientName} asked us to stop texting. Call them instead.</p>
            ) : thread && !thread.ready ? (
              <p className="text-sm text-gray-500">Texting is not switched on for this portal.</p>
            ) : (
              <>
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
      </div>
    </ModalPortal>
  )
}
