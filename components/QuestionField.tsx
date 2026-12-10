'use client'

/**
 * The portal's question renderer — one input per question type.
 *
 * Moved verbatim out of app/questionnaire/page.tsx so the default onboarding
 * questionnaire and admin-built question sets render through the same
 * component. Nothing here knows which of the two it is being used for.
 */

import { useEffect, useState } from 'react'
import { AnswerValue, Question } from '@/types'
import { applyExclusivity } from '@/lib/repeatSections'
import { NumberRange, parseNumberRange, withPart } from '@/lib/numberRange'

export function QuestionInput({
  question,
  inputId,
  value,
  onChange,
  yesLabel,
  noLabel,
  notSureLabel,
  selectPlaceholder,
  bestLabel = 'Best guess',
  lowLabel = 'Lowest',
  highLabel = 'Highest',
  optionLabels,
  maxDate,
  lang,
}: {
  question: Question
  inputId: string
  value: AnswerValue
  onChange: (id: string, val: AnswerValue) => void
  yesLabel: string
  noLabel: string
  notSureLabel: string
  selectPlaceholder: string
  /** Sub-labels for a best/low/high estimate, in the client's language. */
  bestLabel?: string
  lowLabel?: string
  highLabel?: string
  /**
   * Display text for `question.options`, matched by position. The option itself
   * is still what gets stored, so a translated form records the same answer as
   * an untranslated one.
   */
  optionLabels?: string[]
  /**
   * Upper bound for date questions. The default onboarding questionnaire asks
   * only about things that already happened and passes today; an admin-built
   * set may legitimately ask for a future date (a hearing, a return-to-work
   * date) and passes nothing.
   */
  maxDate?: string
  /** The client's language, for the month names in a date. */
  lang?: string
}) {
  const strVal = typeof value === 'string' ? value : ''
  const arrVal = Array.isArray(value) ? value : []
  const labelFor = (opt: string, i: number) => optionLabels?.[i] ?? opt

  const choiceClass = (selected: boolean) =>
    `flex-1 flex items-center justify-center gap-1.5 py-3.5 rounded-xl border font-semibold transition-colors duration-150 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gold ${
      selected
        ? 'bg-gold/[0.08] text-gold-dark border-gold ring-1 ring-gold'
        : 'bg-white text-gray-700 border-gray-300 hover:border-gray-400 hover:bg-gray-50'
    }`

  const checkIcon = (
    <svg className="w-4 h-4 animate-pop" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
    </svg>
  )

  switch (question.type) {
    case 'yes_no':
      return (
        <div className="flex gap-3" role="group">
          {(['yes', 'no'] as const).map(opt => {
            const selected = strVal === opt
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(question.id, opt)}
                className={`${choiceClass(selected)} text-base`}
              >
                {selected && checkIcon}
                {opt === 'yes' ? yesLabel : noLabel}
              </button>
            )
          })}
        </div>
      )

    case 'yes_no_unsure':
      return (
        <div className="flex gap-2" role="group">
          {(['yes', 'no', 'not_sure'] as const).map(opt => {
            const selected = strVal === opt
            return (
              // No check icon here — three labels (e.g. "No Estoy Seguro")
              // already fill the row on a 320px screen.
              <button
                key={opt}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(question.id, opt)}
                className={`${choiceClass(selected)} px-1 text-[13px] sm:text-sm leading-tight text-center`}
              >
                {opt === 'yes' ? yesLabel : opt === 'no' ? noLabel : notSureLabel}
              </button>
            )
          })}
        </div>
      )

    case 'currency':
      return (
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 font-medium">$</span>
          <input
            id={inputId}
            type="text"
            inputMode="decimal"
            value={strVal}
            onChange={e => onChange(question.id, e.target.value.replace(/[^0-9.]/g, ''))}
            placeholder={question.placeholder ?? '0.00'}
            className="input-field pl-8"
          />
        </div>
      )

    case 'select':
      return (
        <div className="relative">
          <select
            id={inputId}
            value={strVal}
            onChange={e => onChange(question.id, e.target.value)}
            className="input-field appearance-none bg-white pr-10"
          >
            <option value="">{selectPlaceholder}</option>
            {question.options?.map((opt, i) => (
              <option key={opt} value={opt}>{labelFor(opt, i)}</option>
            ))}
          </select>
          <svg
            className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      )

    case 'multiselect':
      return (
        <div className="space-y-2">
          {question.options?.map((opt, i) => {
            const checked = arrVal.includes(opt)
            return (
              <label
                key={opt}
                className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors duration-150 ${
                  checked
                    ? 'border-gold ring-1 ring-gold bg-gold/[0.06]'
                    : 'bg-white border-gray-300 hover:border-gray-400 hover:bg-gray-50'
                }`}
              >
                <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors duration-150 ${
                  checked ? 'bg-gold border-gold' : 'bg-white border-gray-400'
                }`}>
                  {checked && (
                    <svg className="w-3 h-3 text-white animate-pop" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
                <span className={`text-sm ${checked ? 'text-gray-950 font-medium' : 'text-gray-700'}`}>{labelFor(opt, i)}</span>
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={checked}
                  onChange={e => {
                    const next = e.target.checked
                      ? [...arrVal, opt]
                      : arrVal.filter(v => v !== opt)
                    // "None of these" cannot be held alongside four things.
                    onChange(question.id, applyExclusivity(next, opt, question.exclusiveOptions))
                  }}
                />
              </label>
            )
          })}
        </div>
      )

    case 'textarea':
      return (
        <textarea
          id={inputId}
          value={strVal}
          onChange={e => onChange(question.id, e.target.value)}
          placeholder={question.placeholder ?? 'Type your answer here…'}
          rows={4}
          className="input-field resize-none"
        />
      )

    case 'number_range': {
      const range = parseNumberRange(strVal)
      const field = (part: keyof NumberRange, label: string, hint: string) => (
        <label key={part} className="flex-1 min-w-[6.5rem]">
          <span className="block text-xs font-semibold text-gray-500 mb-1">{label}</span>
          <input
            id={part === 'best' ? inputId : undefined}
            type="number"
            inputMode="numeric"
            min={0}
            value={range[part] ?? ''}
            placeholder={hint}
            onChange={e => onChange(question.id, withPart(strVal, part, e.target.value))}
            className="input-field"
          />
        </label>
      )
      return (
        <div className="flex flex-wrap gap-2">
          {field('best', bestLabel, '20')}
          {field('low', lowLabel, '15')}
          {field('high', highLabel, '30')}
        </div>
      )
    }

    case 'time':
      return (
        <input
          id={inputId}
          type="time"
          value={strVal}
          onChange={e => onChange(question.id, e.target.value)}
          className="input-field"
        />
      )

    case 'date':
      return (
        <DateParts
          inputId={inputId}
          value={strVal}
          onChange={v => onChange(question.id, v)}
          maxDate={question.id === 'dob' ? latestBirthDate() : maxDate}
          lang={lang}
        />
      )

    case 'phone':
      return (
        <input
          id={inputId}
          type="tel"
          inputMode="numeric"
          value={strVal}
          onChange={e => onChange(question.id, e.target.value)}
          placeholder={question.placeholder ?? '(555) 000-0000'}
          className="input-field"
        />
      )

    default:
      return (
        <input
          id={inputId}
          type="text"
          value={strVal}
          onChange={e => onChange(question.id, e.target.value)}
          placeholder={question.placeholder ?? ''}
          className="input-field"
        />
      )
  }
}

/**
 * The latest date of birth a client can have: fourteen years ago today.
 *
 * Nobody bringing an employment case was born this year. A date of birth
 * later than this is the phone's picker filling in today, as it did for Juana
 * Hernandez Contreras, and is treated as not answered rather than kept.
 */
export function latestBirthDate(today = new Date()): string {
  const d = new Date(today)
  d.setFullYear(d.getFullYear() - 14)
  return d.toLocaleDateString('en-CA')
}

/**
 * A date as three lists — month, day, year — instead of the phone's own picker.
 *
 * The picker opens on today. Reaching a birth year means scrolling back
 * decades, which plenty of clients cannot work out, and on an iPhone opening
 * it and closing it again fills in today's date. Juana Hernandez Contreras
 * could not enter her date of birth and found another date chosen for her
 * (2026-12-09). Three lists work the same on every phone.
 *
 * Stored as YYYY-MM-DD, as before, and only once all three are chosen; until
 * then the answer is empty, so a half-chosen date is never saved as a date.
 */
function DateParts({
  inputId,
  value,
  onChange,
  maxDate,
  lang,
}: {
  inputId: string
  value: string
  onChange: (value: string) => void
  maxDate?: string
  lang?: string
}) {
  // A saved date past the latest allowed is not an answer: shown empty, and
  // cleared, so the page's autosave stops writing it back.
  const usable = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !(maxDate && v > maxDate)
  const [y0, m0, d0] = usable(value) ? value.split('-') : ['', '', '']
  const [parts, setParts] = useState({ y: y0, m: m0, d: d0 })
  // A value that changes from outside (a saved answer loading) wins.
  useEffect(() => {
    if (usable(value)) {
      const [y, m, d] = value.split('-')
      setParts({ y, m, d })
    } else if (value) {
      setParts({ y: '', m: '', d: '' })
      onChange('')
    }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  const locale = lang || 'en'
  const field = (name: 'month' | 'day' | 'year', fallback: string) => {
    try {
      const shown = new Intl.DisplayNames([locale], { type: 'dateTimeField' }).of(name)
      return shown ? shown.charAt(0).toUpperCase() + shown.slice(1) : fallback
    } catch {
      return fallback
    }
  }
  const monthName = (m: number) => {
    const name = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, m - 1, 1)))
    return name.charAt(0).toUpperCase() + name.slice(1)
  }

  const lastYear = maxDate ? Number(maxDate.slice(0, 4)) : new Date().getFullYear() + 5
  const years = Array.from({ length: lastYear - 1920 + 1 }, (_, i) => String(lastYear - i))
  const daysIn = parts.y && parts.m ? new Date(Date.UTC(Number(parts.y), Number(parts.m), 0)).getUTCDate() : 31

  const set = (next: { y: string; m: string; d: string }) => {
    // The 31st of a month that has 30 is not a date: the day is cleared.
    if (next.d && next.y && next.m && Number(next.d) > new Date(Date.UTC(Number(next.y), Number(next.m), 0)).getUTCDate()) {
      next = { ...next, d: '' }
    }
    setParts(next)
    const full = next.y && next.m && next.d ? `${next.y}-${next.m}-${next.d}` : ''
    if (full && maxDate && full > maxDate) return onChange('')
    onChange(full)
  }

  const cls = 'input-field min-w-0'
  return (
    <div className="flex gap-2" id={inputId}>
      <select aria-label={field('month', 'Month')} value={parts.m} onChange={e => set({ ...parts, m: e.target.value })} className={`${cls} flex-[3]`}>
        <option value="">{field('month', 'Month')}</option>
        {Array.from({ length: 12 }, (_, i) => (
          <option key={i} value={String(i + 1).padStart(2, '0')}>{monthName(i + 1)}</option>
        ))}
      </select>
      <select aria-label={field('day', 'Day')} value={parts.d} onChange={e => set({ ...parts, d: e.target.value })} className={`${cls} flex-[2]`}>
        <option value="">{field('day', 'Day')}</option>
        {Array.from({ length: daysIn }, (_, i) => (
          <option key={i} value={String(i + 1).padStart(2, '0')}>{i + 1}</option>
        ))}
      </select>
      <select aria-label={field('year', 'Year')} value={parts.y} onChange={e => set({ ...parts, y: e.target.value })} className={`${cls} flex-[2]`}>
        <option value="">{field('year', 'Year')}</option>
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  )
}
