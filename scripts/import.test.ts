import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Bank } from '../src/domain/schema.ts'
import type { Question } from '../src/domain/schema.ts'
import { validateQuestion } from '../src/domain/validate.ts'
import { unconfirmedRules } from '../src/config/exam.ts'
import { inline, normalize } from './normalize.ts'

const SRC = resolve(import.meta.dirname, '../../question_bank.json')
const AUDIT = resolve(import.meta.dirname, '../../question_quality_audit.json')
const haveSource = existsSync(SRC)
const raw = haveSource ? JSON.parse(readFileSync(SRC, 'utf8')) : null
const audit = haveSource && existsSync(AUDIT) ? JSON.parse(readFileSync(AUDIT, 'utf8')) : undefined

describe.skipIf(!haveSource)('import of the real bank', () => {
  const bank = Bank.parse(normalize(raw, 'sha', audit))
  const byId = new Map(bank.questions.map(q => [q.id, q]))

  it('keeps every record and is deterministic', () => {
    expect(bank.questions).toHaveLength(raw.questions.length)
    expect(JSON.stringify(normalize(raw, 'sha', audit))).toBe(JSON.stringify(bank))
  })

  it('preserves wording, choices and keys', () => {
    for (const r of raw.questions.filter((q: { type: string }) => q.type === 'mcq')) {
      const it = byId.get(r.id)!.interaction
      if (it.kind !== 'single') throw new Error(r.id)
      expect(it.choices.map(c => c.text)).toEqual(r.response.map(inline))
      expect(it.correct).toBe(r.answer.indexOf(true))
    }
  })

  it('flags, never drops, problem records', () => {
    expect(byId.get('cma11.p1.t1.me.0060_0820')!.status).toBe('needs-review') // reviewer: questionable key
    expect(byId.get('prometric.sample-24')!.status).toBe('duplicate')
    expect(bank.questions.filter(q => q.interaction.kind === 'essay').every(q => q.status === 'practice-only')).toBe(true)
    expect(bank.questions.filter(q => q.status === 'ready').every(q => q.issues.every(i => i.startsWith('info:')))).toBe(true)
  })

  it('links every case child', () => {
    for (const c of bank.cases) for (const id of c.childIds) expect(byId.get(id)!.caseId).toBe(c.id)
  })
})

describe('inline markup', () => {
  it('keeps allowed tags, maps Wiley tags, escapes literal and unsafe tags', () => {
    expect(inline('the <strong>most</strong> likely')).toBe('the <strong>most</strong> likely')
    expect(inline("<u class='x2'>$35,000</u>")).toBe("<u class='x2'>$35,000</u>")
    expect(inline('<wileyml:b>most</wileyml:b>')).toBe('<strong>most</strong>')
    expect(inline('the <IR> Framework')).toBe('the &lt;IR&gt; Framework')
    expect(inline('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;')
    expect(inline('<b onclick="x">y</b>')).toBe('&lt;b onclick="x"&gt;y</b>')
  })
})

describe('validator', () => {
  const base: Question = {
    id: 't', part: 1, section: '1A', subtopic: '1A1', cso: ['1A1'], classification: 'inferred', topic: 't', los: null, tags: [],
    difficulty: 'unclassified', difficultySource: null, caseId: null, stem: [{ kind: 'text', text: 'q' }],
    interaction: { kind: 'single', choices: [0, 1].map(i => ({ text: `c${i}`, extra: [], rationale: null })), correct: 0 },
    explanation: { blocks: [], by: 'publisher' }, review: null,
    provenance: { sourceId: 's', sourceKind: 'k', answerKey: 'publisher', statement: null, ref: null, originalId: 't', notes: [] },
    status: 'ready', issues: [], duplicateOf: null, hash: 'h',
  }
  const check = (patch: Partial<Question>) => validateQuestion({ ...base, ...patch }, new Map())
  it('accepts a valid record', () => expect(check({})).toEqual([]))
  it.each([
    [{ interaction: { ...base.interaction, correct: 5 } as Question['interaction'] }, 'out of range'],
    [{ subtopic: '1B1' }, 'does not belong'],
    [{ part: 2 as const }, 'is not in part'],
    [{ caseId: 'nope' }, 'not found'],
    [{ interaction: { kind: 'ordering', items: ['a', 'b'], answer: ['a', 'a'] } } as Partial<Question>, 'permutation'],
    [{ interaction: { kind: 'dropdown', template: '{1} {2}', blanks: [{ options: ['x', 'y'], answer: 'z' }] } } as Partial<Question>, 'placeholders'],
    [{ interaction: { kind: 'categorize', items: ['a'], categories: ['X'], answer: { X: ['b'] }, maxPerCategory: null } } as Partial<Question>, 'drawn from items'],
    [{ stem: [{ kind: 'text', text: '<div>x</div>' }] } as Partial<Question>, 'unsupported markup'],
  ])('rejects %#', (patch, msg) => expect(check(patch).join(' ')).toContain(msg))
})

describe('exam config', () => {
  it('lists rules that still need IMA confirmation', () => {
    const open = unconfirmedRules()
    expect(open).toContain('mcq.minutes')
    expect(open).not.toContain('mcq.thresholdToProceed')
  })
})
