// Raw question_bank.json (built by the Python pipeline) → app Bank. Pure: no file I/O.
// Never rewrites question wording, choices or keys; only restructures and annotates.
import { createHash } from 'node:crypto'
import type { Bank, Block, Case, Question } from '../src/domain/schema.ts'
import { validateCase, validateQuestion } from '../src/domain/validate.ts'
import { INLINE_TAGS } from '../src/domain/schema.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any

const KEY = { source: 'publisher', reviewer: 'reviewer', generated: 'generated' } as const
const DIFF = { easy: 'low', medium: 'medium', hard: 'high' } as const
const AUDIT_KEY = { correct: 'confirmed', 'correct-with-caveat': 'caveat', questionable: 'questionable' } as const

const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16)
// Display strings are an inline-HTML subset (INLINE_TAGS). Encoding-only fixes, wording untouched:
// Wiley's namespaced <wileyml:b>/<wileyml:i> → <strong>/<em>; any other '<' that is not an allowed tag
// is literal text (e.g. "the <IR> Framework") and is escaped so it displays as written.
const ALLOWED = new RegExp(`^</?(${INLINE_TAGS.join('|')})(\\s+class=['"][\\w\\s-]*['"])?\\s*/?>`, 'i')
// Line breaks the scraper dropped between list items ("10 units3,000 additional…", "attained.The overall…")
// are restored as "\n"; nothing else changes. Questions where this happens get an info issue (see GLUED).
const GLUED = [/([a-z])(\d{1,3},\d{3}\s)/g, /([a-z]{2}\.)([A-Z][a-z]+\s)/g]
export function inline(s: string): string {
  const t = GLUED.reduce((x, re) => x.replace(re, '$1\n$2'), s).replace(/<(\/?)wileyml:b>/g, '<$1strong>').replace(/<(\/?)wileyml:i>/g, '<$1em>')
  return t.replace(/<[^<]*?(>|$)/g, m => (ALLOWED.test(m) ? m : m.replace(/</g, '&lt;').replace(/>/g, '&gt;')))
}
/** Defects in the source itself, found in the full review. Recorded for the reader; the text is not corrected. */
const SOURCE_NOTES: Record<string, string> = {
  'pdf2020.p2.mcq.01': 'source answer table shows Year 2 cost of goods sold at 60.3% of sales; $785,000 / $1,300,000 = 60.38%, which rounds to 60.4%. The keyed answer is unaffected.',
  'ima_2024_11_e_p1_002': 'the source rationale ends mid-sentence ("…but not process transactions,").',
  'cbq2025.C008-1.03': 'the source explanation is missing a closing parenthesis after "$3,120,000".',
}
const text = (t: unknown): Block[] => (typeof t === 'string' && t.trim() ? [{ kind: 'text', text: inline(t) }] : [])
const table = (t: Raw): Block[] =>
  t?.data?.length ? [{ kind: 'table', table: { align: t.align, data: t.data.map((r: string[]) => r.map(inline)) } }] : []

function decimals(value: number, tolerance: number): number {
  const fromValue = (String(value).split('.')[1] ?? '').length
  const fromTol = tolerance > 0 ? Math.max(0, Math.ceil(-Math.log10(tolerance) - 1e-9)) : 0
  return Math.max(fromValue, fromTol)
}

function stem(q: Raw): Block[] {
  return [
    ...text(q.question ?? q.prompt),
    ...(q.image ? [{ kind: 'image' as const, src: q.image, alt: null }] : []),
    ...table(q.table),
    ...(q.list?.length ? [{ kind: 'list' as const, items: q.list.map(inline) }] : []),
    ...text(q.questionSubtext),
  ]
}

function choices(q: Raw) {
  return q.response.map((r: string, i: number) => ({
    text: inline(r),
    extra: [
      ...(q.answerImage?.[i] ? [{ kind: 'image' as const, src: q.answerImage[i], alt: q.answerImageAlt?.[i] ?? null }] : []),
      ...[q.answerTable?.[i] ?? []].flat().flatMap(table), // source mixes one table and a list of tables
      ...text(q.answerSubtext?.[i]),
    ],
    rationale: q.comment?.[i]?.trim() ? inline(q.comment[i]) : null,
  }))
}

function interaction(q: Raw): Question['interaction'] {
  const idx = () => q.answer.flatMap((a: boolean, i: number) => (a ? [i] : []))
  switch (q.type) {
    case 'mcq': return { kind: 'single', choices: choices(q), correct: idx()[0] ?? -1 }
    case 'multi_select': return { kind: 'multi', choices: choices(q), correct: idx(), select: q.select }
    case 'numeric': return {
      kind: 'numeric', value: q.answer, tolerance: q.tolerance ?? 0, prefix: q.unit_prefix ?? null,
      suffix: q.unit_suffix ?? null, decimals: decimals(q.answer, q.tolerance ?? 0),
    }
    case 'dropdown': return { kind: 'dropdown', template: q.template, blanks: q.blanks }
    case 'categorize': return {
      kind: 'categorize', items: q.items, categories: q.categories, answer: q.answer, maxPerCategory: q.max_per_category ?? null,
    }
    case 'ordering': return { kind: 'ordering', items: q.items, answer: q.answer }
    case 'essay': return {
      kind: 'essay', requirements: q.requirements.map((r: Raw) => ({ prompt: r.prompt, modelAnswer: r.model_answer ?? '' })),
    }
  }
  throw new Error(`unsupported type ${q.type}`)
}

function normalizeCase(id: string, c: Raw, qs: Raw[]): Case {
  const scenario: Block[] = [
    ...text(c.scenario), ...table(c.tables[0]), ...text(c.scenario_between_tables),
    ...c.tables.slice(1).flatMap(table), ...text(c.scenario_after),
  ]
  const base = {
    id, part: Number(c.part) as 1 | 2, title: c.title, sourceId: c.source, provenanceNote: c.source_header ?? null, scenario,
    childIds: qs.filter(q => q.case_id === id).map(q => q.id),
  }
  return { ...base, hash: hash(base) }
}

export interface Audit { questions: Raw[] }

export function normalize(raw: Raw, rawSha256: string, audit?: Audit): Bank {
  const reviews = new Map((audit?.questions ?? []).map(r => [r.id, r]))
  const cases = Object.entries(raw.cases).map(([id, c]) => normalizeCase(id, c, raw.questions))
  const caseMap = new Map(cases.map(c => [c.id, c]))

  const questions: Question[] = raw.questions.map((q: Raw): Question => {
    const answerKey = KEY[q.answer_source as keyof typeof KEY]
    const r = reviews.get(q.id)
    const explanation: Block[] = [...table(q.explanation_table), ...text(q.explanation ?? q.reviewer_explanation)] // worked table first, commentary after
    const content = {
      id: q.id, part: Number(q.part) as 1 | 2, section: q.section, subtopic: q.subtopic, cso: q.cso,
      classification: q.cso_source === 'official' ? 'official' as const : 'inferred' as const,
      topic: q.topic, los: q.los ?? null, tags: [] as string[],
      difficulty: DIFF[q.difficulty as keyof typeof DIFF] ?? 'unclassified' as const,
      difficultySource: !q.difficulty ? null : answerKey === 'generated' ? 'author' as const : 'source' as const,
      caseId: q.case_id ?? null,
      stem: stem(q),
      interaction: interaction(q),
      explanation: { blocks: explanation, by: answerKey },
    }
    const issues: string[] = []
    if ((q.extraction_warnings ?? []).length) issues.push('info: text extracted from PDF; line breaks follow the PDF layout')
    if (JSON.stringify(content).includes('�')) issues.push('info: source text contains unreadable characters (�)')
    if (GLUED.some(re => new RegExp(re.source).test(JSON.stringify(q).replace(/\\[nrt]/g, ' ')))) issues.push('info: restored a line break lost in extraction')
    if (SOURCE_NOTES[q.id]) issues.push(`info: ${SOURCE_NOTES[q.id]}`)
    return {
      ...content,
      review: r ? { keyStatus: AUDIT_KEY[r.answer_correctness as keyof typeof AUDIT_KEY], notes: r.issues ?? [] } : null,
      provenance: {
        sourceId: q.source, sourceKind: raw.sources[q.source]?.kind ?? 'unknown', answerKey,
        statement: q.provenance ?? null, ref: q.source_ref ?? (q.page ? { page: q.page } : null),
        originalId: q.id, notes: [...(q.notes ?? []), ...(q.extraction_warnings ?? [])],
      },
      status: 'ready', issues, duplicateOf: q.duplicate_of ?? null,
      hash: hash(content),
    }
  })

  // Exact duplicates the Python pass may have missed: identical normalized stem + choices.
  const seen = new Map<string, string>()
  for (const q of questions) {
    const key = hash([q.stem, 'choices' in q.interaction ? q.interaction.choices.map(c => c.text) : q.interaction])
    const first = seen.get(key)
    if (first && !q.duplicateOf) q.duplicateOf = first
    else if (!first) seen.set(key, q.id)
  }

  for (const q of questions) {
    const problems = validateQuestion(q, caseMap)
    q.issues.push(...problems)
    q.status = q.duplicateOf ? 'duplicate'
      : problems.length || q.review?.keyStatus === 'questionable' ? 'needs-review'
      : q.interaction.kind === 'essay' ? 'practice-only'
      : 'ready'
    if (q.review?.keyStatus === 'questionable') q.issues.push('reviewer marked the answer key questionable')
  }
  const ids = new Set(questions.map(q => q.id))
  if (ids.size !== questions.length) throw new Error('duplicate question ids in source')
  const caseProblems = cases.flatMap(c => validateCase(c, ids))
  if (caseProblems.length) throw new Error(caseProblems.join('\n'))

  const sources = Object.entries(raw.sources).map(([id, s]: [string, Raw]) => ({
    id, label: s.label, publisher: s.publisher, kind: s.kind, answerKey: KEY[s.answer_key as keyof typeof KEY],
    url: s.url ?? null, notes: s.notes ?? null,
  }))
  return { version: 1, importedFrom: { file: 'question_bank.json', sha256: rawSha256 }, sources, cases, questions }
}

/** Near-duplicate pairs by word-trigram Jaccard similarity (report only; humans decide). */
export function nearDuplicates(questions: Question[], threshold = 0.8): [string, string, number][] {
  const grams = questions.map(q => {
    const it = q.interaction
    const words = [...q.stem.filter(b => b.kind === 'text').map(b => (b as { text: string }).text),
      ...('template' in it ? [it.template] : []), ...('items' in it ? it.items : [])].join(' ')
      .toLowerCase().replace(/<[^>]+>/g, ' ').match(/[a-z0-9$%.]+/g) ?? []
    return new Set(words.slice(2).map((w, i) => `${words[i]} ${words[i + 1]} ${w}`))
  })
  const out: [string, string, number][] = []
  // ponytail: O(n²) pairwise scan, fine for a few thousand questions; switch to MinHash beyond that.
  for (let i = 0; i < questions.length; i++) for (let j = i + 1; j < questions.length; j++) {
    const a = grams[i], b = grams[j]
    if (a.size < 6 || b.size < 6) continue
    let inter = 0
    for (const g of a) if (b.has(g)) inter++
    const s = inter / (a.size + b.size - inter)
    if (s >= threshold) out.push([questions[i].id, questions[j].id, Math.round(s * 100) / 100])
  }
  return out
}
