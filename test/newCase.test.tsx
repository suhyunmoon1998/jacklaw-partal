/**
 * @vitest-environment jsdom
 *
 * A client already on file can start a case against another company.
 *
 * Signing in with a number that had one case went straight into that case, so
 * a client coming back to sue a second employer landed in the first one's
 * answers with no way to begin again. Now the number's cases are offered next
 * to "a new case against a different company", and the new case is opened on
 * the same number under the name the office already has.
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import LoginPage from '@/app/client/page'
import { LanguageProvider } from '@/lib/i18n'
import { en, es, zh, ko } from '@/lib/translations'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/image', () => ({ default: () => null }))

const ONE_CASE = {
  clients: [
    { id: 'client-old', name: 'Branden Test', case_type: 'Wage & Hour', case_label: 'Old Co', opened: '2026-11-01T00:00:00Z' },
  ],
}

function stubFetch() {
  const calls: { url: string; body: Record<string, unknown> }[] = []
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : {}
    calls.push({ url, body })
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 })
    if (url === '/api/clients/lookup') return json(ONE_CASE)
    if (url === '/api/clients/session') return json({ clientId: body.clientId })
    if (url === '/api/clients/signup/code') return json({ sent: true })
    if (url === '/api/clients/signup')
      return json({ client: { id: 'client-new', name: 'Branden Test', case_type: 'Wage & Hour' } })
    return json({})
  }) as unknown as typeof fetch
  return calls
}

function renderPage(search = '') {
  window.history.replaceState(null, '', `/client${search}`)
  localStorage.clear()
  return render(
    <LanguageProvider>
      <LoginPage />
    </LanguageProvider>
  )
}

async function enterNumber() {
  fireEvent.change(screen.getByLabelText(en.phone_label), { target: { value: '3105550000' } })
  fireEvent.click(screen.getByRole('button', { name: en.continue_btn }))
}

beforeEach(() => replace.mockReset())
afterEach(cleanup)

describe('signing in with a number that has a case', () => {
  it('offers that case and a new one, instead of going straight in', async () => {
    const calls = stubFetch()
    renderPage()
    await enterNumber()
    expect(await screen.findByText(en.choose_case_one)).toBeTruthy()
    expect(screen.getByText('Old Co')).toBeTruthy()
    expect(screen.getByText(en.newcase_option)).toBeTruthy()
    expect(calls.some(c => c.url === '/api/clients/session')).toBe(false)
  })

  it('still goes straight in when a link brought them back to one page', async () => {
    const calls = stubFetch()
    renderPage('?next=/questionnaire')
    await enterNumber()
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/questionnaire'))
    expect(calls.find(c => c.url === '/api/clients/session')?.body.clientId).toBe('client-old')
  })

  it('picking the existing case signs in to it', async () => {
    const calls = stubFetch()
    renderPage()
    await enterNumber()
    fireEvent.click(await screen.findByText('Old Co'))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'))
    expect(calls.find(c => c.url === '/api/clients/session')?.body.clientId).toBe('client-old')
  })

  it('a new case asks for the company, texts a code, and opens the new case', async () => {
    const calls = stubFetch()
    renderPage()
    await enterNumber()
    fireEvent.click(await screen.findByText(en.newcase_option))

    expect(screen.getByText(en.newcase_title)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(en.newcase_employer_label), { target: { value: 'New Co' } })
    fireEvent.click(screen.getByRole('button', { name: en.signup_send_code }))
    await screen.findByLabelText(en.signup_code_label)
    expect(calls.find(c => c.url === '/api/clients/signup/code')?.body.newCase).toBe(true)

    fireEvent.change(screen.getByLabelText(en.signup_code_label), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: en.signup_start }))
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'))
    const signup = calls.find(c => c.url === '/api/clients/signup')!.body
    expect(signup).toMatchObject({ newCase: true, employer: 'New Co', code: '123456' })
    expect(signup.name).toBeUndefined()
  })
})

describe('the new-case words', () => {
  it('are in all four languages', () => {
    const keys = Object.keys(en).filter(k => k.startsWith('newcase_') || k === 'choose_case_one')
    expect(keys.length).toBe(7)
    for (const dict of [es, zh, ko]) {
      for (const k of keys) {
        const v = (dict as Record<string, string>)[k]
        expect(v, k).toBeTruthy()
        expect(v, k).not.toBe((en as Record<string, string>)[k])
      }
    }
  })
})

// ── The routes ───────────────────────────────────────────────────────────────

const store = vi.hoisted(() => ({
  onFile: true as boolean | null,
  nameOnFile: 'Branden Test' as string | null,
  created: [] as Record<string, unknown>[],
}))

vi.mock('@/lib/selfSignup', () => ({
  numberOnFile: async () => store.onFile,
  nameOnFile: async () => store.nameOnFile,
  createSelfSignupClient: async (input: Record<string, unknown>) => {
    store.created.push(input)
    return { id: 'client-new', name: input.name, case_type: 'Wage & Hour', portal_lang: input.lang, stepOpen: true, employer: input.employer }
  },
  notifyFirmOfSelfSignup: async () => {},
}))
vi.mock('@/lib/signUpCodeStore', () => ({
  liveChallenge: async () => ({ id: 'c', codeHash: 'h' }),
  takeAttempt: async () => 'ok',
  consume: async () => true,
  recentRequests: async () => [],
  recordRequest: async () => {},
  forgetOldRequests: async () => {},
}))
vi.mock('@/lib/signUpCode', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/signUpCode')>()),
  sameHash: () => true,
}))
vi.mock('@/lib/twilio', () => ({ isConfigured: () => true, sendSms: async () => ({ ok: true }) }))
vi.mock('@/lib/numberOptOut', () => ({ numberOptedOut: async () => false }))

const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: 'POST', body: JSON.stringify(body) })

describe('the sign-up routes', () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = 'a-long-random-session-secret'
    store.onFile = true
    store.nameOnFile = 'Branden Test'
    store.created = []
  })

  it('texts a code to a number on file only when it is for a new case', async () => {
    const { POST } = await import('@/app/api/clients/signup/code/route')
    expect((await POST(post('/api/clients/signup/code', { phone: '3105550000' }))).status).toBe(409)
    expect((await POST(post('/api/clients/signup/code', { phone: '3105550000', newCase: true }))).status).toBe(200)
  })

  it('opens the new case under the name on file, labelled with the company', async () => {
    const { POST } = await import('@/app/api/clients/signup/route')
    const res = await POST(
      post('/api/clients/signup', { phone: '3105550000', code: '123456', newCase: true, employer: 'New Co', name: 'Someone Else' })
    )
    expect(res.status).toBe(200)
    expect(store.created[0]).toMatchObject({ name: 'Branden Test', employer: 'New Co' })
  })

  it('needs the company', async () => {
    const { POST } = await import('@/app/api/clients/signup/route')
    const res = await POST(post('/api/clients/signup', { phone: '3105550000', code: '123456', newCase: true }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ reason: 'bad-employer' })
    expect(store.created).toHaveLength(0)
  })

  it('is not a way to open a case on a number nobody is on file for', async () => {
    store.nameOnFile = ''
    const { POST } = await import('@/app/api/clients/signup/route')
    const res = await POST(post('/api/clients/signup', { phone: '3105550000', code: '123456', newCase: true, employer: 'New Co' }))
    expect(res.status).toBe(409)
    expect(store.created).toHaveLength(0)
  })

  it('leaves the ordinary sign-up as it was', async () => {
    const { POST } = await import('@/app/api/clients/signup/route')
    expect((await POST(post('/api/clients/signup', { phone: '3105550000', code: '123456', name: 'X Y' }))).status).toBe(409)
    store.onFile = false
    expect((await POST(post('/api/clients/signup', { phone: '3105550000', code: '123456', name: 'X Y' }))).status).toBe(200)
    expect(store.created[0]).toMatchObject({ name: 'X Y' })
    expect(store.created[0].employer).toBeUndefined()
  })
})
