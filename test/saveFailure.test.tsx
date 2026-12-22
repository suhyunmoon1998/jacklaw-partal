/**
 * @vitest-environment jsdom
 *
 * A save the server refuses is said out loud.
 *
 * Validation runs on the phone, so a client whose saves were being refused —
 * an expired sign-in, most often — could tap "No" and move on, then reopen the
 * link to find the same question waiting, and nothing on screen ever said why.
 * A client told the office she answered "No" and the portal would not let her
 * continue; her record never received that answer.
 */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ModuleQuestionnaire from '@/components/ModuleQuestionnaire'
import { LanguageProvider } from '@/lib/i18n'

const push = vi.fn()
const router = { replace: vi.fn(), push, prefetch: vi.fn() }

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/auth', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  getSession: () => ({
    clientId: 'client-1',
    phone: '1',
    name: 'Test',
    caseType: 'Wage & Hour',
    expiresAt: Date.now() + 86_400_000,
  }),
  addSubmissionNotification: vi.fn(),
}))

const ANSWERS = {
  full_name: 'Test Client',
  dob: '1965-06-24',
  address: '1 Main St',
  city_state_zip: 'Los Angeles CA 90001',
  contact_phones: '3235550100',
  email: 'test@example.com',
  preferred_language: 'Spanish',
  heard_about_us: 'Friend or family referral',
  referred_by: 'Family',
  used_other_name: 'no',
  employer_name: 'Example LLC',
  employer_address: '1 Airport Blvd',
  employer_city_state: 'Los Angeles CA 90045',
  industry: 'Cleaning',
  supervisor_name: 'A Supervisor',
  supervisor_phone: '3105550100',
  hr_contact: 'HR',
  start_date_known: 'Yes',
  start_date: 'January 2025',
  job_type: 'Full-time',
}

/** Reads succeed; every save is answered with `saveStatus`. */
function stubFetch(saveStatus: number) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const reply = (value: unknown, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => value,
    })
    if (url.startsWith('/api/modules/opened')) return reply({})
    if (url.startsWith('/api/modules')) {
      return reply({
        ok: true,
        sent: ['module1'],
        sends: [{ moduleId: 'module1', sentAt: '2026-12-09T10:00:00Z', openedAt: '2026-12-09T10:00:00Z' }],
      })
    }
    if (url.startsWith('/api/questionnaire')) {
      if (init?.method === 'POST') return reply({ error: 'no' }, saveStatus)
      return reply({
        state: {
          answers: ANSWERS,
          completedSections: [0, 1],
          submitted: false,
          lastSaved: '2026-12-10T16:32:09Z',
          module2: { completedSections: [], submitted: false, lastSaved: '' },
        },
      })
    }
    return reply({})
  })
}

async function tapNoOnStillEmployed() {
  const label = await screen.findByText(/Do you still work there\?/)
  const group = label.closest('.animate-question-in')!.querySelector('[role=group]')!
  const no = Array.from(group.querySelectorAll('button')).find(b => b.textContent?.trim() === 'No')!
  fireEvent.click(no)
}

afterEach(() => {
  cleanup()
  push.mockReset()
})

describe('a refused save', () => {
  it('tells a signed-out client and offers to sign in again', async () => {
    globalThis.fetch = stubFetch(401) as unknown as typeof fetch
    render(<LanguageProvider><ModuleQuestionnaire moduleId="module1" subtitle="Q" /></LanguageProvider>)
    await tapNoOnStillEmployed()

    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(alert.textContent).toMatch(/not saved because you are signed out/)

    fireEvent.click(screen.getByRole('button', { name: 'Sign in again' }))
    expect(push).toHaveBeenCalledWith('/client?next=%2Fquestionnaire')
  })

  it('tells the client when the server fails for another reason', async () => {
    globalThis.fetch = stubFetch(500) as unknown as typeof fetch
    render(<LanguageProvider><ModuleQuestionnaire moduleId="module1" subtitle="Q" /></LanguageProvider>)
    await tapNoOnStillEmployed()

    const alert = await screen.findByRole('alert', {}, { timeout: 3000 })
    expect(alert.textContent).toMatch(/Check your internet connection/)
    expect(screen.queryByRole('button', { name: 'Sign in again' })).toBeNull()
  })

  it('says nothing when the save lands', async () => {
    globalThis.fetch = stubFetch(200) as unknown as typeof fetch
    render(<LanguageProvider><ModuleQuestionnaire moduleId="module1" subtitle="Q" /></LanguageProvider>)
    await tapNoOnStillEmployed()

    await waitFor(() => expect(screen.getByText('Saved')).toBeTruthy(), { timeout: 3000 })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
