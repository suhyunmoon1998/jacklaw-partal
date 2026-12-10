/**
 * What a date of birth can be.
 *
 * Shared by the date lists in the browser (components/QuestionField.tsx) and
 * by the questionnaire save (app/api/questionnaire), which is what stops a page
 * loaded before a fix from saving a wrong date of birth over and over.
 */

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
 * The answers with an impossible date of birth emptied. A page loaded before
 * the date lists existed keeps the phone's "today" in memory and autosaves it
 * every few seconds; dropping it here is what makes the client be asked again.
 */
export function withoutImpossibleBirthDate<T extends Record<string, unknown>>(answers: T, today = new Date()): T {
  const dob = answers?.dob
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || dob <= latestBirthDate(today)) return answers
  return { ...answers, dob: '' }
}
