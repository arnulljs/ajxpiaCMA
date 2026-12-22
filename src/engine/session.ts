// Practice session state: which questions, where the candidate is, and what they did. Pure updates only.
import type { Bank, Question } from '../domain/schema.ts'
import type { Answer, Result } from './grade.ts'
import { emptyAnswer, grade } from './grade.ts'

export type Confidence = 'guess' | 'somewhat' | 'very'
export type Mode = 'dropin' | 'focus' | 'gym' | 'review'

export interface ItemState {
  answer: Answer
  result: Result | null // set on submit
  submittedAt: number | null
  flagged: boolean
  timeMs: number // active time on the question before submitting
  confidence: Confidence | null // optional, given before submitting
}

export interface Session {
  id: string
  mode: Mode
  label: string // human description of the scope
  part: 1 | 2 | null
  questionIds: string[]
  index: number
  items: Record<string, ItemState>
  deadline: number | null // optional time limit (epoch ms)
  transferFor: Record<string, string> // review: unseen question id → the missed question it stands in for
  finishedAt: number | null
  createdAt: number
  updatedAt: number
}

export function newSession(
  bank: Bank, opts: { mode: Mode; label: string; part: 1 | 2 | null; limitMinutes?: number | null; transferFor?: Record<string, string> },
  questionIds: string[], now = Date.now(),
): Session {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  return {
    id: `s-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, mode: opts.mode, label: opts.label, part: opts.part,
    questionIds, index: 0, createdAt: now, updatedAt: now, finishedAt: null,
    deadline: opts.limitMinutes ? now + opts.limitMinutes * 60_000 : null, transferFor: opts.transferFor ?? {},
    items: Object.fromEntries(questionIds.map(id => [id, {
      answer: emptyAnswer(byId.get(id)!.interaction), result: null, submittedAt: null, flagged: false, timeMs: 0, confidence: null,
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

export const setConfidence = (s: Session, id: string, confidence: Confidence | null, now = Date.now()) =>
  s.items[id].result ? s : setItem(s, id, { confidence }, now)

export const finish = (s: Session, now = Date.now()) => touch(s, { finishedAt: s.finishedAt ?? now }, now)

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
