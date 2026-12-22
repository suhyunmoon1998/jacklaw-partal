'use client'

/**
 * The Inbox: every conversation on the firm's number, client or not.
 *
 * Texts were only readable from one client's row at a time, and a number with
 * no row could not be read or answered in the portal at all. Here every number
 * the firm texts with is one line, newest first, with the ones still waiting on
 * the office marked. See lib/inbox.ts.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import TextThread, { ReplyTemplate } from '@/components/admin/TextThread'

interface Row {
  number: string
  lastAt: string
  lastBody: string
  lastWay: 'in' | 'out'
  needsReply: boolean
  received: number
  count: number
  clients: { id: string; name: string; smsOptOut: boolean }[]
}

const pretty = (n: string) => `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`

const when = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  const today = new Date().toDateString() === d.toDateString()
  return today
    ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

const label = (r: Row) => (r.clients.length ? r.clients.map(c => c.name).join(', ') : pretty(r.number))

/**
 * The intake invitation in each portal language, for somebody the office has
 * just spoken to. The firm's name goes on the front when it is sent, so these
 * do not open with it. The link carries the language, so the portal opens in it.
 */
function intakeTemplates(origin: string): ReplyTemplate[] {
  const link = (lang: string) => `${origin}/client?lang=${lang}`
  return [
    {
      label: 'Intake link · English',
      text: `Hello, thank you for contacting us. We would love to help you. Please fill out this form so that we can better understand your case: ${link('en')}\nSign in with your phone number. It takes about 15 minutes, and you can stop and continue later.\nReply STOP to stop receiving messages.`,
    },
    {
      label: 'Español',
      text: `Hola, gracias por comunicarse con nosotros. Con gusto le ayudamos. Por favor llene este cuestionario para que podamos entender mejor su caso: ${link('es')}\nEntre con su número de teléfono. Toma unos 15 minutos y puede parar y continuar después.\nResponda STOP para no recibir más mensajes.`,
    },
    {
      label: '中文',
      text: `您好，感谢您联系我们，我们很乐意帮助您。请填写这份问卷，让我们更好地了解您的情况：${link('zh')}\n用您的手机号码登录即可。大约需要 15 分钟，可以随时暂停，之后再继续。\n回复 STOP 即可停止接收短信。`,
    },
    {
      label: '한국어',
      text: `안녕하세요, 연락 주셔서 감사합니다. 기꺼이 도와드리겠습니다. 사건을 더 잘 이해할 수 있도록 이 질문지를 작성해 주세요: ${link('ko')}\n휴대폰 번호로 로그인하시면 됩니다. 15분 정도 걸리고, 멈췄다가 나중에 이어서 하실 수 있습니다.\nSTOP이라고 답하시면 문자를 그만 받습니다.`,
    },
  ]
}

export default function InboxPanel() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'waiting' | 'replied'>('all')
  const [origin, setOrigin] = useState('')

  useEffect(() => { setOrigin(window.location.origin) }, [])

  const load = useCallback(async () => {
    setError('')
    const res = await fetch('/api/admin/inbox', { cache: 'no-store' }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (!res?.ok) { setError(body.error || 'The inbox could not be loaded.'); return }
    if (body.error) setError(body.error)
    setRows(body.conversations ?? [])
  }, [])

  useEffect(() => { load() }, [load])

  const shown = useMemo(() => {
    const all = rows ?? []
    if (filter === 'waiting') return all.filter(r => r.needsReply)
    if (filter === 'replied') return all.filter(r => r.received > 0)
    return all
  }, [rows, filter])

  const waiting = rows?.filter(r => r.needsReply).length ?? 0
  const current = rows?.find(r => r.number === open) ?? null

  return (
    <div className="grid md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-4 md:h-[calc(100vh-16rem)] md:min-h-[32rem]">
      <div className={`card p-0 flex flex-col min-h-0 ${open ? 'hidden md:flex' : 'flex'}`}>
        <div className="px-4 pt-4 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2">
            {([
              ['all', 'All'],
              ['waiting', `Needs reply${waiting ? ` (${waiting})` : ''}`],
              ['replied', 'They wrote'],
            ] as const).map(([key, text]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                  filter === key ? 'bg-black text-white border-black' : 'border-gray-200 text-gray-600 hover:border-gray-400'
                }`}
              >
                {text}
              </button>
            ))}
            <button onClick={load} className="ml-auto text-xs font-semibold text-gold hover:underline">Reload</button>
          </div>
          {error && <p className="text-xs text-amber-700 mt-2">{error}</p>}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {!rows && !error && <p className="p-4 text-sm text-gray-400">Loading…</p>}
          {rows && shown.length === 0 && <p className="p-4 text-sm text-gray-400">No conversations here.</p>}
          {shown.map(r => (
            <button
              key={r.number}
              onClick={() => setOpen(r.number)}
              className={`w-full text-left px-4 py-3 hover:bg-gray-50 ${open === r.number ? 'bg-gold/[0.06]' : ''}`}
            >
              <div className="flex items-center gap-2">
                {r.needsReply && <span className="w-2 h-2 rounded-full bg-gold shrink-0" aria-label="Needs reply" />}
                <span className={`text-sm truncate ${r.needsReply ? 'font-bold text-black' : 'font-semibold text-gray-800'}`}>
                  {label(r)}
                </span>
                {r.clients.length === 0 && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 border border-gray-200 rounded px-1.5 py-0.5 shrink-0">
                    Not on file
                  </span>
                )}
                {r.clients.some(c => c.smsOptOut) && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-red-600 shrink-0">Stopped</span>
                )}
                <span className="ml-auto text-[11px] text-gray-400 shrink-0">{when(r.lastAt)}</span>
              </div>
              <p className="text-xs text-gray-500 truncate mt-0.5">
                {r.lastWay === 'out' ? 'You: ' : ''}{r.lastBody || '(no words)'}
              </p>
            </button>
          ))}
        </div>
      </div>

      <div className={`card p-0 flex flex-col min-h-[32rem] md:min-h-0 overflow-hidden ${open ? 'flex' : 'hidden md:flex'}`}>
        {current ? (
          <>
            <button onClick={() => setOpen(null)} className="md:hidden text-left px-5 pt-4 text-xs font-semibold text-gold">
              ← All conversations
            </button>
            <TextThread
              key={current.number}
              endpoint={`/api/admin/inbox/${current.number}`}
              title={label(current)}
              name={label(current)}
              subtitle={
                current.clients.length
                  ? `${pretty(current.number)} · from the firm's number, the newest 50 each way`
                  : `Not on file yet. They register themselves from the intake link, and then this conversation also opens from their row.`
              }
              templates={intakeTemplates(origin)}
              onSent={load}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-gray-400 text-center">
            Choose a conversation. The Inbox answers only numbers the firm already texts with.
          </div>
        )}
      </div>
    </div>
  )
}
