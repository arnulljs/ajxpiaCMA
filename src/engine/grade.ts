// Answer model + grading for every interaction kind. Pure functions; no UI, no storage.
import type { Interaction, Question } from '../domain/schema.ts'

export type Answer =
  | { kind: 'single'; choice: number | null }
  | { kind: 'multi'; choices: number[] }
  | { kind: 'numeric'; input: string }
  | { kind: 'dropdown'; values: (string | null)[] }
  | { kind: 'categorize'; placement: Record<string, string | null> } // item → category
  | { kind: 'ordering'; order: string[] }
  | { kind: 'essay'; drafts: string[] } // candidate's written answer per requirement (not auto-scored)

export interface Result {
  correct: boolean
  /** Fraction of parts right, for feedback only. Scoring is all-or-nothing (EXAM.cbq.partialCredit). */
  parts: { right: number; total: number }
  /** Per-part correctness, index-aligned with the interaction's parts (choices, blanks, items, positions). */
  marks: boolean[]
  parsed?: number | null // numeric only: how the input was read
}

export function emptyAnswer(it: Interaction): Answer {
  switch (it.kind) {
    case 'single': return { kind: 'single', choice: null }
    case 'multi': return { kind: 'multi', choices: [] }
    case 'numeric': return { kind: 'numeric', input: '' }
    case 'dropdown': return { kind: 'dropdown', values: it.blanks.map(() => null) }
    case 'categorize': return { kind: 'categorize', placement: Object.fromEntries(it.items.map(i => [i, null])) }
    // Items start in the source's (scrambled) order; the candidate rearranges them.
    case 'ordering': return { kind: 'ordering', order: [...it.items] }
    case 'essay': return { kind: 'essay', drafts: it.requirements.map(() => '') }
  }
}

/** Reads "$1,234.50", "(1,234)", "−12.5%", "1 234", "1.2e3". Returns null when it is not one number. */
export function parseNumber(input: string): number | null {
  let s = input.trim().replace(/[−‒–—]/g, '-').replace(/[\s,$€£¥%]| /g, '')
  let negative = false
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1) }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? (negative ? -n : n) : null
}

export function isAnswered(a: Answer): boolean {
  switch (a.kind) {
    case 'single': return a.choice !== null
    case 'multi': return a.choices.length > 0
    case 'numeric': return a.input.trim() !== ''
    case 'dropdown': return a.values.every(v => v !== null)
    case 'categorize': return Object.values(a.placement).some(v => v !== null)
    case 'ordering': return true
    case 'essay': return true
  }
}

const result = (marks: boolean[], extra: Partial<Result> = {}): Result => ({
  correct: marks.every(Boolean), parts: { right: marks.filter(Boolean).length, total: marks.length }, marks, ...extra,
})

export function grade(q: Question, a: Answer): Result {
  const it = q.interaction
  if (it.kind !== a.kind) throw new Error(`answer kind ${a.kind} does not match ${it.kind}`)
  switch (it.kind) {
    case 'single': {
      const choice = (a as Extract<Answer, { kind: 'single' }>).choice
      return { ...result(it.choices.map((_, i) => (i === it.correct) === (i === choice))), correct: choice === it.correct }
    }
    case 'multi': {
      const picked = new Set((a as Extract<Answer, { kind: 'multi' }>).choices)
      return result(it.choices.map((_, i) => it.correct.includes(i) === picked.has(i)))
    }
    case 'numeric': {
      const parsed = parseNumber((a as Extract<Answer, { kind: 'numeric' }>).input)
      // Tolerance from the key; a tiny epsilon absorbs binary floating-point error only.
      const ok = parsed !== null && Math.abs(parsed - it.value) <= it.tolerance + 1e-9 * Math.max(1, Math.abs(it.value))
      return result([ok], { parsed })
    }
    case 'dropdown': {
      const values = (a as Extract<Answer, { kind: 'dropdown' }>).values
      return result(it.blanks.map((b, i) => values[i] === b.answer))
    }
    case 'categorize': {
      const placement = (a as Extract<Answer, { kind: 'categorize' }>).placement
      const home = new Map(Object.entries(it.answer).flatMap(([cat, items]) => items.map(i => [i, cat] as const)))
      // An item that belongs nowhere (a distractor) is right only when left unplaced.
      return result(it.items.map(i => (placement[i] ?? null) === (home.get(i) ?? null)))
    }
    case 'ordering': {
      const order = (a as Extract<Answer, { kind: 'ordering' }>).order
      return result(it.answer.map((x, i) => order[i] === x))
    }
    case 'essay':
      return { correct: false, parts: { right: 0, total: 0 }, marks: [] } // not auto-scored; excluded from accuracy
  }
}
