// App question schema. Content is data; renderers read it, never hardcode it.
import { z } from 'zod'

export const Table = z.object({
  align: z.array(z.enum(['L', 'R', 'C'])),
  data: z.array(z.array(z.string())),
})

/** Ordered content blocks: the stem, scenario and explanations are all lists of these. */
export const Block = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string() }), // may contain the inline-HTML subset in INLINE_TAGS
  z.object({ kind: z.literal('table'), table: Table }),
  z.object({ kind: z.literal('list'), items: z.array(z.string()) }),
  z.object({ kind: z.literal('image'), src: z.string(), alt: z.string().nullable() }),
])
export const INLINE_TAGS = ['strong', 'em', 'b', 'i', 'u', 'sup', 'sub', 'br']

export const Choice = z.object({
  text: z.string(),
  extra: z.array(Block), // per-choice image / table / subtext
  rationale: z.string().nullable(), // explanation of this choice, if the source gives one
})

const choices = z.array(Choice).min(2)

export const Interaction = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('single'), choices, correct: z.number().int() }),
  z.object({ kind: z.literal('multi'), choices, correct: z.array(z.number().int()), select: z.number().int() }),
  z.object({
    kind: z.literal('numeric'), value: z.number(), tolerance: z.number().min(0),
    prefix: z.string().nullable(), suffix: z.string().nullable(),
    decimals: z.number().int().min(0), // display/entry precision, derived from the key and tolerance
  }),
  z.object({
    kind: z.literal('dropdown'), template: z.string(), // "{1}".."{n}" placeholders
    blanks: z.array(z.object({ options: z.array(z.string()).min(2), answer: z.string() })),
  }),
  z.object({
    kind: z.literal('categorize'), items: z.array(z.string()), categories: z.array(z.string()),
    answer: z.record(z.string(), z.array(z.string())), maxPerCategory: z.number().int().nullable(),
  }),
  z.object({ kind: z.literal('ordering'), items: z.array(z.string()), answer: z.array(z.string()) }),
  z.object({ kind: z.literal('essay'), requirements: z.array(z.object({ prompt: z.string(), modelAnswer: z.string() })) }),
])

export const KeySource = z.enum(['publisher', 'reviewer', 'generated'])

export const Question = z.object({
  id: z.string(),
  part: z.union([z.literal(1), z.literal(2)]),
  section: z.string().regex(/^[12][A-F]$/),
  subtopic: z.string().regex(/^[12][A-F]\d$/),
  cso: z.array(z.string()), // finest outline codes known (e.g. 1A2c); first is primary
  classification: z.enum(['official', 'inferred']),
  topic: z.string(),
  los: z.string().nullable(),
  tags: z.array(z.string()),
  difficulty: z.enum(['low', 'medium', 'high', 'unclassified']),
  difficultySource: z.enum(['source', 'author']).nullable(),
  caseId: z.string().nullable(),
  stem: z.array(Block),
  interaction: Interaction,
  explanation: z.object({
    blocks: z.array(Block), // general explanation (beyond per-choice rationales)
    by: KeySource, // who wrote the explanation text
  }),
  review: z.object({ // independent reviewer findings (never presented as the publisher's)
    keyStatus: z.enum(['confirmed', 'caveat', 'questionable']),
    notes: z.array(z.string()),
  }).nullable(),
  provenance: z.object({
    sourceId: z.string(),
    sourceKind: z.string(),
    answerKey: KeySource,
    statement: z.string().nullable(), // e.g. "Official IMA-published sample question; not stated to be retired"
    ref: z.record(z.string(), z.unknown()).nullable(),
    originalId: z.string(),
    notes: z.array(z.string()),
  }),
  status: z.enum(['ready', 'practice-only', 'needs-review', 'duplicate']),
  issues: z.array(z.string()),
  duplicateOf: z.string().nullable(),
  hash: z.string(), // content hash: changes only when the question's content changes
})

export const Case = z.object({
  id: z.string(),
  part: z.union([z.literal(1), z.literal(2)]),
  title: z.string(),
  sourceId: z.string(),
  provenanceNote: z.string().nullable(), // e.g. "Written from CMA Sample Essay HCS"
  scenario: z.array(Block),
  childIds: z.array(z.string()).min(1),
  hash: z.string(),
})

export const Source = z.object({
  id: z.string(), label: z.string(), publisher: z.string(), kind: z.string(),
  answerKey: KeySource, url: z.string().nullable(), notes: z.string().nullable(),
})

export const Bank = z.object({
  version: z.literal(1),
  importedFrom: z.object({ file: z.string(), sha256: z.string() }),
  sources: z.array(Source),
  cases: z.array(Case),
  questions: z.array(Question),
})

export type Block = z.infer<typeof Block>
export type Question = z.infer<typeof Question>
export type Case = z.infer<typeof Case>
export type Bank = z.infer<typeof Bank>
export type Interaction = z.infer<typeof Interaction>
