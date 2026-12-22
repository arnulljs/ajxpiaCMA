import { describe, expect, it } from 'vitest'
import type { Bank, Question } from '../domain/schema.ts'
import { emptyAnswer, grade, parseNumber } from './grade.ts'
import { newSession, progress, setAnswer, submit } from './session.ts'
import { defaultFilters, select } from './select.ts'

const q = (id: string, interaction: Question['interaction'], extra: Partial<Question> = {}): Question => ({
  id, part: 1, section: '1A', subtopic: '1A1', cso: ['1A1'], classification: 'inferred', topic: '', los: null, tags: [],
  difficulty: 'unclassified', difficultySource: null, caseId: null, stem: [{ kind: 'text', text: id }], interaction,
  explanation: { blocks: [], by: 'publisher' }, review: null,
  provenance: { sourceId: 's', sourceKind: 'k', answerKey: 'publisher', statement: null, ref: null, originalId: id, notes: [] },
  status: 'ready', issues: [], duplicateOf: null, hash: id, ...extra,
})
const choices = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `c${i}`, extra: [], rationale: null }))
const num = (value: number, tolerance = 0) => q('n', { kind: 'numeric', value, tolerance, prefix: '$', suffix: null, decimals: 0 })

describe('parseNumber', () => {
  it.each([
    ['56000', 56000], ['56,000', 56000], ['$56,000', 56000], [' 56 000 ', 56000], ['(1,250)', -1250], ['−12.5', -12.5],
    ['-12.5%', -12.5], ['.5', 0.5], ['1.2e3', 1200], ['9.82', 9.82],
  ])('%s → %s', (s, n) => expect(parseNumber(s)).toBe(n))
  it.each(['', 'abc', '12-3', '1.2.3', '$'])('rejects %j', s => expect(parseNumber(s)).toBeNull())
})

describe('grade', () => {
  it('numeric: exact, tolerance, float noise, wrong', () => {
    expect(grade(num(56000), { kind: 'numeric', input: '$56,000' }).correct).toBe(true)
    expect(grade(num(56000), { kind: 'numeric', input: '56001' }).correct).toBe(false)
    expect(grade(num(9.82, 0.01), { kind: 'numeric', input: '9.81' }).correct).toBe(true)
    expect(grade(num(9.82, 0.01), { kind: 'numeric', input: '9.80' }).correct).toBe(false)
    expect(grade(num(0.3), { kind: 'numeric', input: String(0.1 + 0.2) }).correct).toBe(true)
    expect(grade(num(-1250), { kind: 'numeric', input: '(1,250)' }).correct).toBe(true)
    expect(grade(num(5), { kind: 'numeric', input: 'five' }).parsed).toBeNull()
  })
  it('single and multi choice', () => {
    const s = q('s', { kind: 'single', choices: choices(4), correct: 2 })
    expect(grade(s, { kind: 'single', choice: 2 }).correct).toBe(true)
    expect(grade(s, { kind: 'single', choice: 1 }).correct).toBe(false)
    const m = q('m', { kind: 'multi', choices: choices(6), correct: [0, 1, 2], select: 3 })
    expect(grade(m, { kind: 'multi', choices: [0, 1, 2] }).correct).toBe(true)
    const partial = grade(m, { kind: 'multi', choices: [0, 1, 3] })
    expect(partial.correct).toBe(false) // all-or-nothing
    expect(partial.marks).toEqual([true, true, false, false, true, true])
  })
  it('dropdown, categorize (with distractor), ordering', () => {
    const d = q('d', { kind: 'dropdown', template: '{1} {2}', blanks: [{ options: ['a', 'b'], answer: 'a' }, { options: ['x', 'y'], answer: 'y' }] })
    expect(grade(d, { kind: 'dropdown', values: ['a', 'y'] }).correct).toBe(true)
    expect(grade(d, { kind: 'dropdown', values: ['a', 'x'] }).parts).toEqual({ right: 1, total: 2 })
    const c = q('c', { kind: 'categorize', items: ['i1', 'i2', 'distractor'], categories: ['A', 'B'], answer: { A: ['i1'], B: ['i2'] }, maxPerCategory: null })
    expect(grade(c, { kind: 'categorize', placement: { i1: 'A', i2: 'B', distractor: null } }).correct).toBe(true)
    expect(grade(c, { kind: 'categorize', placement: { i1: 'A', i2: 'B', distractor: 'A' } }).correct).toBe(false)
    const o = q('o', { kind: 'ordering', items: ['b', 'a', 'c'], answer: ['a', 'b', 'c'] })
    expect(grade(o, emptyAnswer(o.interaction)).correct).toBe(false)
    expect(grade(o, { kind: 'ordering', order: ['a', 'b', 'c'] }).correct).toBe(true)
  })
})

export const fixture = { q, choices }

describe('session', () => {
  const caseKids = ['k1', 'k2'].map(id => q(id, { kind: 'single', choices: choices(2), correct: 0 }, { caseId: 'C' }))
  const bank: Bank = {
    version: 1, importedFrom: { file: 'x', sha256: 'x' }, sources: [],
    cases: [{ id: 'C', part: 1, title: 'C', sourceId: 's', provenanceNote: null, scenario: [], childIds: ['k1', 'k2'], hash: 'c' }],
    questions: [
      q('a', { kind: 'single', choices: choices(2), correct: 0 }),
      q('b', { kind: 'single', choices: choices(2), correct: 1 }),
      q('r', { kind: 'single', choices: choices(2), correct: 0 }, { status: 'needs-review' }),
      q('p2', { kind: 'single', choices: choices(2), correct: 0 }, { part: 2, section: '2A', subtopic: '2A1' }),
      ...caseKids,
    ],
  }
  it('pool: excludes non-ready and other parts, keeps cases whole and in order, puts unseen first', () => {
    const pool = select(bank, defaultFilters(1), { seen: new Set(['a']), lastWrong: new Set() }, null).ids
    expect(pool).not.toContain('r')
    expect(pool).not.toContain('p2')
    expect(pool.indexOf('k2')).toBe(pool.indexOf('k1') + 1)
    expect(pool.at(-1)).toBe('a')
  })
  it('submitted answers are final; progress counts', () => {
    let s = newSession(bank, { mode: 'dropin', label: 't', part: 1 }, ['a', 'b'])
    s = setAnswer(s, 'a', { kind: 'single', choice: 0 })
    s = submit(s, bank.questions[0])
    expect(setAnswer(s, 'a', { kind: 'single', choice: 1 })).toBe(s)
    expect(progress(s)).toMatchObject({ total: 2, submitted: 1, correct: 1 })
  })
})
