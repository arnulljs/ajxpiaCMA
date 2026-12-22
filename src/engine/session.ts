// Practice session state: which questions, where the candidate is, and what they did. Pure updates only.
import type { Bank, Question } from '../domain/schema.ts'
import type { Answer, Result } from './grade.ts'
import { emptyAnswer, grade } from './grade.ts'

export interface Scope { part: 1 | 2 | null; sections: string[] } // empty sections = whole part

export interface ItemState {
  answer: Answer
  result: Result | null // set on submit
  submittedAt: number | null
  flagged: boolean
  timeMs: number // active time on the question before submitting
}

export interface Session {
  id: string
  mode: 'dropin'
  scope: Scope
  questionIds: string[]
  index: number
  items: Record<string, ItemState>
  createdAt: number
  updatedAt: number
}

/** Ready questions in scope, cases kept together in their own order. Units (a standalone question or a whole case)
 *  the candidate has never attempted come first; each group is shuffled. */
export function buildPool(bank: Bank, scope: Scope, seen: Set<string>, rand = Math.random): string[] {
  const inScope = (q: Question) =>
    (q.status === 'ready' || q.status === 'practice-only') &&
    (scope.part === null || q.part === scope.part) &&
    (!scope.sections.length || scope.sections.includes(q.section))
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const units: string[][] = []
  const done = new Set<string>()
  for (const q of bank.questions) {
    if (!inScope(q) || done.has(q.id)) continue
    const c = q.caseId ? bank.cases.find(c => c.id === q.caseId) : undefined
    // A case enters the pool whole, or not at all, so its children are never shown out of context.
    const unit = c ? c.childIds.filter(id => inScope(byId.get(id)!)) : [q.id]
    if (c && unit.length !== c.childIds.length) { unit.forEach(id => done.add(id)); continue }
    unit.forEach(id => done.add(id))
    units.push(unit)
  }
  const shuffle = <T,>(xs: T[]) => {
    for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]] }
    return xs
  }
  const fresh = units.filter(u => !u.some(id => seen.has(id)))
  const repeat = units.filter(u => u.some(id => seen.has(id)))
  return [...shuffle(fresh), ...shuffle(repeat)].flat()
}

export function newSession(bank: Bank, scope: Scope, questionIds: string[], now = Date.now()): Session {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  return {
    id: `s-${now.toString(36)}`, mode: 'dropin', scope, questionIds, index: 0, createdAt: now, updatedAt: now,
    items: Object.fromEntries(questionIds.map(id => [id, {
      answer: emptyAnswer(byId.get(id)!.interaction), result: null, submittedAt: null, flagged: false, timeMs: 0,
    }])),
  }
}

const touch = (s: Session, patch: Partial<Session>, now: number): Session => ({ ...s, ...patch, updatedAt: now })
const setItem = (s: Session, id: string, patch: Partial<ItemState>, now: number) =>
  touch(s, { items: { ...s.items, [id]: { ...s.items[id], ...patch } } }, now)

export const goTo = (s: Session, index: number, now = Date.now()) =>
  touch(s, { index: Math.max(0, Math.min(s.questionIds.length - 1, index)) }, now)

export const setAnswer = (s: Session, id: string, answer: Answer, now = Date.now()) =>
  s.items[id].result ? s : setItem(s, id, { answer }, now) // submitted answers are final

export const toggleFlag = (s: Session, id: string, now = Date.now()) => setItem(s, id, { flagged: !s.items[id].flagged }, now)

export const addTime = (s: Session, id: string, ms: number, now = Date.now()) =>
  s.items[id].result ? s : setItem(s, id, { timeMs: s.items[id].timeMs + ms }, now)

export function submit(s: Session, q: Question, now = Date.now()): Session {
  const item = s.items[q.id]
  if (item.result) return s
  return setItem(s, q.id, { result: grade(q, item.answer), submittedAt: now }, now)
}

export function progress(s: Session) {
  const items = s.questionIds.map(id => s.items[id])
  const done = items.filter(i => i.result)
  return {
    total: items.length,
    submitted: done.length,
    correct: done.filter(i => i.result!.correct && i.answer.kind !== 'essay').length,
    scored: done.filter(i => i.answer.kind !== 'essay').length,
    flagged: items.filter(i => i.flagged).length,
  }
}
