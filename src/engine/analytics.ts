// Performance evidence from the attempt log. Separates first attempts from repeats, practice from exams, and
// labels the strength of evidence instead of predicting a score.
import type { Bank, Question } from '../domain/schema.ts'
import type { Attempt } from './store.ts'
import type { ExamAttempt } from './exam.ts'
import { SECTIONS } from '../config/syllabus.ts'
import { isCalculation } from './select.ts'

const DAY = 86_400_000

export interface Acc { right: number; n: number }
const acc = (xs: Attempt[]): Acc => ({ right: xs.filter(a => a.correct).length, n: xs.length })
export const rate = (a: Acc) => (a.n ? a.right / a.n : null)

export type Evidence = 'insufficient' | 'preliminary' | 'developing' | 'consistent'
export function evidence(a: Acc): Evidence {
  if (a.n < 5) return 'insufficient'
  if (a.n < 15) return 'preliminary'
  return a.right / a.n >= 0.7 ? 'consistent' : 'developing'
}
export const EVIDENCE_LABEL: Record<Evidence, string> = {
  insufficient: 'Insufficient data', preliminary: 'Preliminary evidence', developing: 'Developing understanding', consistent: 'Consistent performance',
}

export interface SectionStats {
  id: string; part: 1 | 2; name: string; weight: number
  first: Acc // first attempt on each question: the honest measure
  repeat: Acc // later attempts on the same question: familiarity, shown separately
  delayed: Acc // attempts ≥ 1 day after a previous attempt on that question: retention
  distinctSeen: number; available: number
  evidence: Evidence
}

export interface Analytics {
  scored: Attempt[] // practice + exam attempts, essays excluded
  first: Acc; repeat: Acc; delayed: Acc
  practiceFirst: Acc; examAttempts: Acc
  timed: Acc; untimed: Acc
  calc: Acc
  sections: SectionStats[]
  calibration: Record<'guess' | 'somewhat' | 'very', Acc>
  recurring: { questionId: string; misses: number }[]
  medianSeconds: number | null
  next: { id: string; reason: string }[]
  exams: ExamAttempt[]
}

export function analyse(bank: Bank, attempts: Attempt[], exams: ExamAttempt[], timedSessionIds: Set<string>): Analytics {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const scored = attempts.filter(a => a.answer.kind !== 'essay' && byId.has(a.questionId)).sort((a, b) => a.at - b.at)
  const firstSeen = new Map<string, Attempt>()
  const prevAt = new Map<string, number>()
  const delayed: Attempt[] = []
  const repeat: Attempt[] = []
  for (const a of scored) {
    if (!firstSeen.has(a.questionId)) firstSeen.set(a.questionId, a)
    else {
      repeat.push(a)
      if (a.at - (prevAt.get(a.questionId) ?? a.at) >= DAY) delayed.push(a)
    }
    prevAt.set(a.questionId, a.at)
  }
  const first = [...firstSeen.values()]
  const sec = (q: Question | undefined) => q?.section
  const sections: SectionStats[] = SECTIONS.map(s => {
    const f = acc(first.filter(a => sec(byId.get(a.questionId)) === s.id))
    return {
      id: s.id, part: s.part, name: s.name, weight: s.weight, first: f,
      repeat: acc(repeat.filter(a => sec(byId.get(a.questionId)) === s.id)),
      delayed: acc(delayed.filter(a => sec(byId.get(a.questionId)) === s.id)),
      distinctSeen: first.filter(a => sec(byId.get(a.questionId)) === s.id).length,
      available: bank.questions.filter(q => q.status === 'ready' && q.section === s.id).length,
      evidence: evidence(f),
    }
  })

  const misses = new Map<string, number>()
  for (const a of scored) if (!a.correct) misses.set(a.questionId, (misses.get(a.questionId) ?? 0) + 1)
  const times = scored.filter(a => a.mode !== 'exam' && a.timeMs > 0).map(a => a.timeMs / 1000).sort((a, b) => a - b)

  // What to work on: weight × shortfall from 100% where evidence exists; untested high-weight sections; weak low-weight ones.
  const next: { id: string; reason: string; score: number }[] = []
  for (const s of sections) {
    const r = rate(s.first)
    if (s.first.n === 0) next.push({ id: s.id, reason: `not practised yet (${s.weight}% of Part ${s.part})`, score: s.weight * 0.5 })
    else if (s.first.n < 5) next.push({ id: s.id, reason: `only ${s.first.n} answered — too little evidence`, score: s.weight * 0.3 })
    else if (r! < 0.7) next.push({ id: s.id, reason: `${Math.round(r! * 100)}% on first attempts · ${s.weight}% weight`, score: s.weight * (1 - r!) + (r! < 0.5 ? 5 : 0) })
  }

  return {
    scored, first: acc(first), repeat: acc(repeat), delayed: acc(delayed),
    practiceFirst: acc(first.filter(a => a.mode !== 'exam')), examAttempts: acc(scored.filter(a => a.mode === 'exam')),
    timed: acc(first.filter(a => a.mode === 'exam' || timedSessionIds.has(a.sessionId))),
    untimed: acc(first.filter(a => a.mode !== 'exam' && !timedSessionIds.has(a.sessionId))),
    calc: acc(first.filter(a => isCalculation(byId.get(a.questionId)!))),
    sections,
    calibration: {
      guess: acc(scored.filter(a => a.confidence === 'guess')),
      somewhat: acc(scored.filter(a => a.confidence === 'somewhat')),
      very: acc(scored.filter(a => a.confidence === 'very')),
    },
    recurring: [...misses].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([questionId, misses]) => ({ questionId, misses })),
    medianSeconds: times.length ? times[Math.floor(times.length / 2)] : null,
    next: next.sort((a, b) => b.score - a.score).slice(0, 5).map(({ id, reason }) => ({ id, reason })),
    exams: exams.filter(x => x.status !== 'in-progress').sort((a, b) => a.mcq.startedAt - b.mcq.startedAt),
  }
}
