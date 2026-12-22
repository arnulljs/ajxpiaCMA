// Spaced review: one schedule record per question, updated from every scored attempt.
import { REVIEW } from '../config/review.ts'
import type { Confidence } from './session.ts'

const DAY = 86_400_000

export interface ReviewRecord {
  questionId: string
  due: number // epoch ms
  intervalDays: number
  successes: number // consecutive successful reviews after the first attempt
  lastCorrect: boolean
  lastConfidence: Confidence | null
  lastAt: number
  attempts: number
}

/** Review record rebuilt from all of a question's scored attempts, oldest first. */
export const replay = (id: string, xs: { correct: boolean; confidence: Confidence | null; at: number }[]) =>
  [...xs].sort((a, b) => a.at - b.at).reduce<ReviewRecord | undefined>((r, a) => schedule(r, id, a.correct, a.confidence, a.at), undefined)

export function schedule(prev: ReviewRecord | undefined, questionId: string, correct: boolean, confidence: Confidence | null, now = Date.now()): ReviewRecord {
  const conf = confidence ?? REVIEW.unknownConfidence
  let intervalDays: number, successes: number
  if (!prev) {
    intervalDays = correct ? REVIEW.initialDays.correct[conf] : REVIEW.initialDays.incorrect[conf]
    successes = 0
  } else if (!correct) {
    intervalDays = REVIEW.resetDays
    successes = 0
  } else {
    const mult = REVIEW.growth[Math.min(prev.successes, REVIEW.growth.length - 1)]
    intervalDays = Math.min(REVIEW.maxDays, Math.max(1, prev.intervalDays) * mult)
    successes = prev.successes + 1
  }
  return {
    questionId, intervalDays, successes, lastCorrect: correct, lastConfidence: confidence, lastAt: now,
    attempts: (prev?.attempts ?? 0) + 1, due: now + intervalDays * DAY,
  }
}

/** Priority group (lower first): 1 wrong & very sure, 2 other wrong, 3 right & guessing, 4 right & somewhat, 5 right & very sure. */
export function priority(r: ReviewRecord): number {
  const c = r.lastConfidence ?? REVIEW.unknownConfidence
  if (!r.lastCorrect) return c === 'very' ? 1 : 2
  return c === 'guess' ? 3 : c === 'somewhat' ? 4 : 5
}

export function dueQueue(records: ReviewRecord[], now = Date.now()): ReviewRecord[] {
  return records.filter(r => r.due <= now)
    .sort((a, b) => priority(a) - priority(b) || a.due - b.due || a.lastAt - b.lastAt)
}
