import { describe, expect, it } from 'vitest'
import type { Bank, Question } from '../domain/schema.ts'
import { allocate, defaultFilters, isCalculation, select } from './select.ts'
import { dueQueue, priority, replay, schedule } from './review.ts'
import { abandon, answer, endSection, planExam, reopen, startExam, tick, visibility } from './exam.ts'
import { analyse, evidence } from './analytics.ts'
import { EXAM } from '../config/exam.ts'
import { SECTIONS } from '../config/syllabus.ts'
import type { Attempt } from './store.ts'

const DAY = 86_400_000
const choices = (texts: string[]) => texts.map(text => ({ text, extra: [], rationale: null }))
let n = 0
const mk = (section: string, extra: Partial<Question> = {}): Question => {
  const id = `${section}-${n++}`
  return {
    id, part: Number(section[0]) as 1 | 2, section, subtopic: `${section}1`, cso: [], classification: 'inferred', topic: '', los: null, tags: [],
    difficulty: 'medium', difficultySource: null, caseId: null, stem: [{ kind: 'text', text: id }],
    interaction: { kind: 'single', choices: choices(['a', 'b', 'c', 'd']), correct: 0 },
    explanation: { blocks: [], by: 'publisher' }, review: null,
    provenance: { sourceId: 's', sourceKind: 'k', answerKey: 'publisher', statement: null, ref: null, originalId: id, notes: [] },
    status: 'ready', issues: [], duplicateOf: null, hash: id, ...extra,
  }
}
// 30 MCQs per Part 1 section, plus 3 cases of 6 children each.
const p1 = SECTIONS.filter(s => s.part === 1)
const qs = p1.flatMap(s => Array.from({ length: 30 }, () => mk(s.id)))
const cases = [0, 1, 2].map(c => ({ id: `C${c}`, part: 1 as const, title: `C${c}`, sourceId: 's', provenanceNote: null, scenario: [], hash: 'h',
  childIds: Array.from({ length: 6 }, (_, i) => `C${c}.${i}`) }))
const kids = cases.flatMap(c => c.childIds.map(id => ({ ...mk('1C'), id, caseId: c.id,
  interaction: { kind: 'numeric' as const, value: 100, tolerance: 0, prefix: '$', suffix: null, decimals: 0 } })))
const bank: Bank = { version: 1, importedFrom: { file: 'x', sha256: 'x' }, sources: [], cases, questions: [...qs, ...kids] }
const fresh = { seen: new Set<string>(), lastWrong: new Set<string>() }
const seq = (() => { let x = 1; return () => ((x = (x * 16807) % 2147483647) / 2147483647) })()

describe('selection', () => {
  it('allocate sums exactly and follows weights', () => {
    const a = allocate({ A: 15, B: 20, C: 15, D: 20, E: 15, F: 15 }, 100)
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBe(100)
    expect(allocate({ A: 1, B: 1, C: 1 }, 10)).toEqual({ A: 4, B: 3, C: 3 })
  })
  it('weighted mixed set follows section weights', () => {
    const s = select(bank, { ...defaultFilters(1) }, fresh, 20, seq)
    expect(s.ids).toHaveLength(20)
    const count = (sec: string) => s.ids.filter(id => bank.questions.find(q => q.id === id)!.section === sec).length
    expect(count('1B')).toBeGreaterThanOrEqual(3)
  })
  it('unseen-only never includes seen questions and discloses shortage', () => {
    const seen = new Set(qs.filter(q => q.section === '1A').map(q => q.id))
    const s = select(bank, { ...defaultFilters(1), sections: ['1A'], pool: 'unseen' }, { seen, lastWrong: new Set() }, 10)
    expect(s.ids).toEqual([])
    expect(s.available).toBe(0)
  })
  it('calculation detection', () => {
    expect(isCalculation(mk('1A', { interaction: { kind: 'single', choices: choices(['$1,200', '$(300)', '12.5%', '1,000 units']), correct: 0 } }))).toBe(true)
    expect(isCalculation(mk('1A'))).toBe(false)
  })
})

describe('review scheduling', () => {
  const t0 = 1_000 * DAY
  it('initial intervals by result and confidence', () => {
    expect(schedule(undefined, 'q', true, 'very', t0).intervalDays).toBe(7)
    expect(schedule(undefined, 'q', true, 'somewhat', t0).intervalDays).toBe(3)
    expect(schedule(undefined, 'q', true, 'guess', t0).intervalDays).toBe(1)
    expect(schedule(undefined, 'q', false, 'very', t0).due).toBe(t0) // due again immediately
    expect(schedule(undefined, 'q', false, 'guess', t0).intervalDays).toBe(1)
  })
  it('grows ×2 then ×2.5, caps at 60, resets on a miss', () => {
    let r = schedule(undefined, 'q', true, 'somewhat', t0) // 3
    r = schedule(r, 'q', true, null, t0); expect(r.intervalDays).toBe(6)
    r = schedule(r, 'q', true, null, t0); expect(r.intervalDays).toBe(15)
    r = schedule(r, 'q', true, null, t0); expect(r.intervalDays).toBe(37.5)
    r = schedule(r, 'q', true, null, t0); expect(r.intervalDays).toBe(60)
    r = schedule(r, 'q', false, null, t0); expect(r.intervalDays).toBe(1)
  })
  it('priority order puts confident mistakes first', () => {
    const recs = [schedule(undefined, 'a', true, 'guess', t0 - 2 * DAY), schedule(undefined, 'b', false, 'very', t0 - 2 * DAY), schedule(undefined, 'c', false, 'guess', t0 - 2 * DAY)]
    expect(dueQueue(recs, t0).map(r => r.questionId)).toEqual(['b', 'c', 'a'])
    expect(priority(recs[1])).toBe(1)
  })
})

describe('exam lifecycle', () => {
  const t0 = 5_000_000_000
  const plan = planExam(bank, 1, fresh, false, seq)
  it('plans 100 weighted MCQs and 2 whole cases', () => {
    expect(plan.mcqIds).toHaveLength(EXAM.mcq.questions.value)
    expect(new Set(plan.mcqIds).size).toBe(plan.mcqIds.length)
    expect(plan.caseIds).toHaveLength(2)
    expect(plan.notes).toEqual([])
  })
  const start = () => startExam(bank, 1, plan, false, t0)
  const allRight = (x: ReturnType<typeof start>, pct: number) => {
    plan.mcqIds.forEach((id, i) => { x = answer(x, id, { kind: 'single', choice: i < pct ? 0 : 1 }, t0 + 1000) })
    return x
  }
  it('below the MCQ threshold the exam ends without the case section', () => {
    const x = endSection(bank, allRight(start(), 40), t0 + 2000)
    expect(x.status).toBe('ended-below-threshold')
    expect(x.score!.cbq).toBeNull()
    expect(x.score!.weighted).toBeCloseTo(40 * 0.75)
  })
  it('above threshold proceeds to cases; no return to MCQ; scores weighted', () => {
    let x = endSection(bank, allRight(start(), 80), t0 + 2000)
    expect(x.section).toBe('cbq')
    const before = x.answers[plan.mcqIds[0]]
    x = answer(x, plan.mcqIds[0], { kind: 'single', choice: 3 }, t0 + 3000)
    expect(x.answers[plan.mcqIds[0]]).toBe(before)
    for (const id of x.cbq.ids) x = answer(x, id, { kind: 'numeric', input: '100' }, t0 + 3000)
    x = endSection(bank, x, t0 + 4000)
    expect(x.status).toBe('completed')
    expect(x.score!.weighted).toBeCloseTo(80 * 0.75 + 25)
    expect(x.score!.scaledEstimate).toBe(Math.round(0.85 * 500))
  })
  it('time expiry auto-ends the section; answers after the deadline are ignored', () => {
    let x = start()
    const late = t0 + EXAM.mcq.minutes.value * 60_000 + 1
    expect(answer(x, plan.mcqIds[0], { kind: 'single', choice: 0 }, late)).toBe(x)
    x = tick(bank, x, late)
    expect(x.status).toBe('ended-below-threshold')
    expect(x.events.some(e => e.type === 'mcq-time')).toBe(true)
  })
  it('records interruptions honestly', () => {
    let x = visibility(start(), true, t0 + 1000)
    x = visibility(x, false, t0 + 1000 + (EXAM.interruption.hiddenSecondsBeforeFlag.value + 5) * 1000)
    expect(x.validity).toBe('flagged')
    const resumed = reopen(bank, start(), t0 + 60_000)
    expect(resumed.status).toBe('in-progress')
    expect(resumed.validity).toBe('flagged')
    const gone = reopen(bank, start(), t0 + (EXAM.interruption.resumeAfterCrashMinutes.value + 1) * 60_000)
    expect(gone.status).toBe('interrupted')
    expect(gone.validity).toBe('invalid')
    expect(abandon(bank, start(), t0 + 1).status).toBe('abandoned')
  })
})

describe('analytics', () => {
  const at = (questionId: string, correct: boolean, t: number, extra: Partial<Attempt> = {}): Attempt => ({
    questionId, sessionId: 's', mode: 'dropin', confidence: null, answer: { kind: 'single', choice: 0 }, correct, firstAttempt: false, at: t, timeMs: 30_000, ...extra,
  })
  it('first attempts are separated from repeats; delayed retention needs a day gap', () => {
    const q = qs[0].id
    const a = analyse(bank, [at(q, false, 0), at(q, true, 1000), at(q, true, 2 * DAY)], [], new Set())
    expect(a.first).toEqual({ right: 0, n: 1 })
    expect(a.repeat).toEqual({ right: 2, n: 2 })
    expect(a.delayed).toEqual({ right: 1, n: 1 })
  })
  it('evidence labels', () => {
    expect(evidence({ right: 4, n: 4 })).toBe('insufficient')
    expect(evidence({ right: 9, n: 10 })).toBe('preliminary')
    expect(evidence({ right: 10, n: 20 })).toBe('developing')
    expect(evidence({ right: 16, n: 20 })).toBe('consistent')
  })
})

describe('confidence changed after answering', () => {
  it('replaying attempts equals scheduling them in order', () => {
    const t = 2_000 * DAY
    const xs = [{ correct: false, confidence: null, at: t }, { correct: true, confidence: 'very' as const, at: t + 3 * DAY }]
    const step = schedule(schedule(undefined, 'q', false, null, t), 'q', true, 'very', t + 3 * DAY)
    expect(replay('q', [...xs].reverse())).toEqual(step)
    expect(replay('q', [{ correct: true, confidence: 'guess', at: t }])!.intervalDays).toBe(1)
    expect(replay('q', [{ correct: true, confidence: 'very', at: t }])!.intervalDays).toBe(7)
  })
})
