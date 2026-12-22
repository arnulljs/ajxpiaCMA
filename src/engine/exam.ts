// Exam Lock-In: build, run and score a strict exam attempt. Pure state transitions; time is passed in.
// Rules come from config/exam.ts. A browser cannot prevent leaving, so leaving is detected and recorded.
import type { Bank, Question } from '../domain/schema.ts'
import { EXAM } from '../config/exam.ts'
import { SECTIONS } from '../config/syllabus.ts'
import type { Answer } from './grade.ts'
import { emptyAnswer, grade } from './grade.ts'
import type { History } from './select.ts'
import { allocate, shuffle } from './select.ts'

const MIN = 60_000

export type ExamSection = 'mcq' | 'cbq' | 'done'
export type ExamStatus = 'in-progress' | 'completed' | 'ended-below-threshold' | 'abandoned' | 'interrupted'
export type Validity = 'valid' | 'flagged' | 'invalid'
export interface ExamEvent { type: string; at: number; detail?: string }

export interface SectionScore { correct: number; total: number; pct: number }
export interface ExamScore {
  mcq: SectionScore
  cbq: SectionScore | null // null when the MCQ threshold was not reached
  weighted: number // 0–100 using the configured weights
  scaledEstimate: number // linear 0–500 estimate; IMA's scaling is not published
  passEstimate: boolean
  bySection: Record<string, { correct: number; total: number }>
}

export interface ExamAttempt {
  id: string
  part: 1 | 2
  configVersion: string
  publisherKeysOnly: boolean
  status: ExamStatus
  validity: Validity
  section: ExamSection
  mcq: { ids: string[]; startedAt: number; deadline: number; endedAt: number | null }
  cbq: { caseIds: string[]; ids: string[]; startedAt: number | null; deadline: number | null; endedAt: number | null }
  answers: Record<string, Answer>
  flags: Record<string, boolean>
  position: { mcq: number; cbq: number }
  events: ExamEvent[]
  hiddenSince: number | null
  lastSeenAt: number
  score: ExamScore | null
  notes: string[] // shortages and interruptions, in plain words
}

export interface ExamPlan { mcqIds: string[]; caseIds: string[]; notes: string[] }

/** Choose 100 MCQs by syllabus weight (unseen first) and 2 case studies. Discloses any shortage; never repeats to pad. */
export function planExam(bank: Bank, part: 1 | 2, h: History, publisherKeysOnly: boolean, rand = Math.random): ExamPlan {
  const n = EXAM.mcq.questions.value
  const usable = (q: Question) => q.status === 'ready' && q.part === part && (!publisherKeysOnly || q.provenance.answerKey === 'publisher')
  const mcqs = bank.questions.filter(q => usable(q) && !q.caseId && q.interaction.kind === 'single')
  const prefer = (ids: string[]) => [...shuffle(ids.filter(id => !h.seen.has(id)), rand), ...shuffle(ids.filter(id => h.seen.has(id)), rand)]
  const secs = SECTIONS.filter(s => s.part === part)
  const target = allocate(Object.fromEntries(secs.map(s => [s.id, s.weight])), n)
  const notes: string[] = []
  const picked: string[] = []
  const short: string[] = []
  for (const s of secs) {
    const got = prefer(mcqs.filter(q => q.section === s.id).map(q => q.id)).slice(0, target[s.id])
    if (got.length < target[s.id]) short.push(`${s.id} ${got.length}/${target[s.id]}`)
    picked.push(...got)
  }
  const fill = prefer(mcqs.map(q => q.id).filter(id => !picked.includes(id))).slice(0, n - picked.length)
  picked.push(...fill)
  if (short.length) notes.push(`Weighted mix short in ${short.join(', ')}${fill.length ? `; ${fill.length} filled from other sections` : ''}.`)
  if (picked.length < n) notes.push(`Only ${picked.length} multiple-choice questions are available (exam uses ${n}).`)
  const reused = picked.filter(id => h.seen.has(id)).length
  if (reused) notes.push(`${reused} multiple-choice questions were seen before (not enough unseen questions).`)

  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const cases = bank.cases.filter(c => c.part === part && c.childIds.every(id => {
    const q = byId.get(id)!
    return usable(q) && q.interaction.kind !== 'essay'
  }))
  const freshCases = cases.filter(c => !c.childIds.some(id => h.seen.has(id))).map(c => c.id)
  const seenOnes = cases.map(c => c.id).filter(id => !freshCases.includes(id))
  const chosen = [...shuffle(freshCases, rand), ...shuffle(seenOnes, rand)].slice(0, EXAM.cbq.cases.value)
  if (chosen.length < EXAM.cbq.cases.value) notes.push(`Only ${chosen.length} case studies are available (exam uses ${EXAM.cbq.cases.value}).`)
  const seenCases = chosen.filter(id => !freshCases.includes(id)).length
  if (seenCases) notes.push(`${seenCases} case ${seenCases === 1 ? 'study was' : 'studies were'} seen before.`)
  return { mcqIds: shuffle(picked, rand), caseIds: chosen, notes }
}

export function startExam(bank: Bank, part: 1 | 2, plan: ExamPlan, publisherKeysOnly: boolean, now = Date.now()): ExamAttempt {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const cbqIds = plan.caseIds.flatMap(id => bank.cases.find(c => c.id === id)!.childIds)
  return {
    id: `x-${now.toString(36)}`, part, configVersion: EXAM.version, publisherKeysOnly,
    status: 'in-progress', validity: 'valid', section: 'mcq',
    mcq: { ids: plan.mcqIds, startedAt: now, deadline: now + EXAM.mcq.minutes.value * MIN, endedAt: null },
    cbq: { caseIds: plan.caseIds, ids: cbqIds, startedAt: null, deadline: null, endedAt: null },
    answers: Object.fromEntries([...plan.mcqIds, ...cbqIds].map(id => [id, emptyAnswer(byId.get(id)!.interaction)])),
    flags: {}, position: { mcq: 0, cbq: 0 }, events: [{ type: 'start', at: now }], hiddenSince: null, lastSeenAt: now,
    score: null, notes: [...plan.notes],
  }
}

const log = (a: ExamAttempt, type: string, now: number, detail?: string): ExamAttempt =>
  ({ ...a, events: [...a.events, { type, at: now, ...(detail ? { detail } : {}) }] })

export const activeIds = (a: ExamAttempt) => (a.section === 'mcq' ? a.mcq.ids : a.section === 'cbq' ? a.cbq.ids : [])
export const deadline = (a: ExamAttempt) => (a.section === 'mcq' ? a.mcq.deadline : a.section === 'cbq' ? a.cbq.deadline : null)

export function answer(a: ExamAttempt, id: string, ans: Answer, now = Date.now()): ExamAttempt {
  const d = deadline(a)
  if (a.status !== 'in-progress' || !activeIds(a).includes(id) || (d !== null && now >= d)) return a
  return { ...a, answers: { ...a.answers, [id]: ans }, lastSeenAt: now }
}

export const flag = (a: ExamAttempt, id: string): ExamAttempt =>
  EXAM.navigation.flagForReview.value ? { ...a, flags: { ...a.flags, [id]: !a.flags[id] } } : a

export const moveTo = (a: ExamAttempt, index: number): ExamAttempt =>
  a.section === 'done' ? a : { ...a, position: { ...a.position, [a.section]: Math.max(0, Math.min(activeIds(a).length - 1, index)) } }

function sectionScore(bank: Bank, a: ExamAttempt, ids: string[]): SectionScore & { right: Set<string> } {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const right = new Set(ids.filter(id => grade(byId.get(id)!, a.answers[id]).correct))
  return { correct: right.size, total: ids.length, pct: ids.length ? right.size / ids.length : 0, right }
}

function finalize(bank: Bank, a: ExamAttempt, status: ExamStatus, now: number): ExamAttempt {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const m = sectionScore(bank, a, a.mcq.ids)
  const reachedCbq = a.cbq.startedAt !== null
  const c = reachedCbq ? sectionScore(bank, a, a.cbq.ids) : null
  // Below the threshold no CBQ points are earned; the case section contributes zero.
  const weighted = m.pct * EXAM.mcq.weight.value + (c ? c.pct : 0) * EXAM.cbq.weight.value
  const scaledEstimate = Math.round((weighted / 100) * EXAM.scoring.scaleMax.value)
  const bySection: Record<string, { correct: number; total: number }> = {}
  for (const id of [...a.mcq.ids, ...(reachedCbq ? a.cbq.ids : [])]) {
    const s = byId.get(id)!.section
    bySection[s] ??= { correct: 0, total: 0 }
    bySection[s].total++
    if (m.right.has(id) || c?.right.has(id)) bySection[s].correct++
  }
  const strip = ({ right: _r, ...s }: SectionScore & { right: Set<string> }) => s // eslint-disable-line @typescript-eslint/no-unused-vars
  return {
    ...a, status, section: 'done', lastSeenAt: now,
    score: { mcq: strip(m), cbq: c && strip(c), weighted, scaledEstimate, passEstimate: scaledEstimate >= EXAM.scoring.passingScore.value, bySection },
  }
}

/** End the current section (candidate's choice or time expiry). */
export function endSection(bank: Bank, a: ExamAttempt, now = Date.now(), reason: 'submitted' | 'time' = 'submitted'): ExamAttempt {
  if (a.status !== 'in-progress') return a
  if (a.section === 'mcq') {
    let x = log({ ...a, mcq: { ...a.mcq, endedAt: Math.min(now, a.mcq.deadline) } }, `mcq-${reason}`, now)
    const m = sectionScore(bank, x, x.mcq.ids)
    if (m.pct < EXAM.mcq.thresholdToProceed.value || !x.cbq.ids.length) {
      x = log(x, 'exam-end', now, x.cbq.ids.length ? `MCQ ${Math.round(m.pct * 100)}% < ${EXAM.mcq.thresholdToProceed.value * 100}% threshold` : 'no case studies available')
      return finalize(bank, x, x.cbq.ids.length ? 'ended-below-threshold' : 'completed', now)
    }
    return { ...x, section: 'cbq', cbq: { ...x.cbq, startedAt: now, deadline: now + EXAM.cbq.minutes.value * MIN } }
  }
  if (a.section === 'cbq') {
    const x = log({ ...a, cbq: { ...a.cbq, endedAt: Math.min(now, a.cbq.deadline ?? now) } }, `cbq-${reason}`, now)
    return finalize(bank, x, 'completed', now)
  }
  return a
}

/** Called on every timer tick and on reopening: applies expiry, detects clock changes and long absences. */
export function tick(bank: Bank, a: ExamAttempt, now = Date.now()): ExamAttempt {
  if (a.status !== 'in-progress') return a
  let x = a
  if (now < x.lastSeenAt - 5000) x = { ...log(x, 'clock-changed', now), validity: worst(x.validity, 'flagged'), notes: [...x.notes, 'The system clock moved backwards during the attempt.'] }
  const d = deadline(x)
  if (d !== null && now >= d) return tick(bank, endSection(bank, x, now, 'time'), now)
  return { ...x, lastSeenAt: Math.max(now, x.lastSeenAt) }
}

const worst = (a: Validity, b: Validity): Validity => (a === 'invalid' || b === 'invalid' ? 'invalid' : a === 'flagged' || b === 'flagged' ? 'flagged' : 'valid')

/** Page hidden/visible. A hidden period longer than the configured allowance flags the attempt. */
export function visibility(a: ExamAttempt, hidden: boolean, now = Date.now()): ExamAttempt {
  if (a.status !== 'in-progress') return a
  if (hidden) return a.hiddenSince ? a : { ...log(a, 'hidden', now), hiddenSince: now }
  if (!a.hiddenSince) return a
  const secs = Math.round((now - a.hiddenSince) / 1000)
  const x = { ...log(a, 'visible', now, `${secs}s away`), hiddenSince: null, lastSeenAt: now }
  return secs > EXAM.interruption.hiddenSecondsBeforeFlag.value
    ? { ...x, validity: worst(x.validity, 'flagged'), notes: [...x.notes, `Left the exam for ${secs} seconds.`] }
    : x
}

/** Reopened after the page was closed or crashed. Within the window it resumes (flagged); beyond it, it ends as interrupted. */
export function reopen(bank: Bank, a: ExamAttempt, now = Date.now()): ExamAttempt {
  if (a.status !== 'in-progress') return a
  const gapMin = (now - a.lastSeenAt) / MIN
  if (gapMin > EXAM.interruption.resumeAfterCrashMinutes.value) {
    const x = { ...log(a, 'interrupted', now, `${Math.round(gapMin)} min away`), validity: 'invalid' as const,
      notes: [...a.notes, `The exam page was closed for ${Math.round(gapMin)} minutes, beyond the ${EXAM.interruption.resumeAfterCrashMinutes.value}-minute resume window.`] }
    return finalize(bank, x, 'interrupted', now)
  }
  const x = { ...log(a, 'resumed', now, `${Math.round(gapMin * 60)}s gap`), hiddenSince: null, validity: worst(a.validity, 'flagged'),
    notes: [...a.notes, `The exam page was closed and reopened after ${Math.round(gapMin * 60)} seconds; the clock kept running.`] }
  return tick(bank, x, now)
}

export function abandon(bank: Bank, a: ExamAttempt, now = Date.now()): ExamAttempt {
  if (a.status !== 'in-progress') return a
  const x = { ...log(a, 'abandoned', now), validity: 'invalid' as const, notes: [...a.notes, 'The candidate left the exam.'] }
  return finalize(bank, x, 'abandoned', now)
}
