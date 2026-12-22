// Semantic checks the schema cannot express. Returns human-readable problems; empty = valid.
import type { Block, Case, Question } from './schema.ts'
import { INLINE_TAGS } from './schema.ts'
import { sectionById, subtopicName } from '../config/syllabus.ts'

const TAG = /<\/?([a-zA-Z0-9]+)([^>]*)>/g

export function badMarkup(text: string): string[] {
  const out: string[] = []
  for (const [, tag, attrs] of text.matchAll(TAG)) {
    const t = tag.toLowerCase()
    if (!INLINE_TAGS.includes(t)) out.push(`<${t}>`)
    else if (attrs.trim() && !/^\s*class=['"][\w\s-]*['"]\s*\/?$/.test(attrs)) out.push(`<${t}${attrs}>`)
  }
  return out
}

function blockTexts(blocks: Block[]): string[] {
  return blocks.flatMap(b =>
    b.kind === 'text' ? [b.text] : b.kind === 'list' ? b.items : b.kind === 'table' ? b.table.data.flat() : [])
}

export function validateQuestion(q: Question, cases: Map<string, Case>): string[] {
  const p: string[] = []
  const it = q.interaction
  const section = sectionById.get(q.section)
  if (!section) p.push(`unknown section ${q.section}`)
  else if (section.part !== q.part) p.push(`section ${q.section} is not in part ${q.part}`)
  if (!subtopicName(q.subtopic) || q.subtopic.slice(0, 2) !== q.section) p.push(`subtopic ${q.subtopic} does not belong to ${q.section}`)
  if (q.caseId) {
    const c = cases.get(q.caseId)
    if (!c) p.push(`case ${q.caseId} not found`)
    else if (c.part !== q.part) p.push(`case ${q.caseId} is part ${c.part}`)
  }
  if (!q.stem.length && it.kind !== 'essay') p.push('empty stem')

  const inRange = (i: number) => 'choices' in it && Number.isInteger(i) && i >= 0 && i < it.choices.length
  switch (it.kind) {
    case 'single':
      if (!inRange(it.correct)) p.push('correct choice out of range')
      break
    case 'multi':
      if (new Set(it.correct).size !== it.correct.length || !it.correct.every(inRange)) p.push('invalid correct choices')
      if (it.correct.length !== it.select) p.push(`select ${it.select} but ${it.correct.length} correct`)
      break
    case 'numeric':
      if (!Number.isFinite(it.value)) p.push('numeric key is not a finite number')
      break
    case 'dropdown': {
      const slots = new Set([...it.template.matchAll(/\{(\d+)\}/g)].map(m => Number(m[1])))
      if (slots.size !== it.blanks.length || ![...slots].every(n => n >= 1 && n <= it.blanks.length)) p.push('template placeholders do not match blanks')
      it.blanks.forEach((b, i) => { if (!b.options.includes(b.answer)) p.push(`blank ${i + 1} answer not among options`) })
      break
    }
    case 'categorize': {
      const keys = Object.keys(it.answer)
      if (keys.length !== it.categories.length || !it.categories.every(c => keys.includes(c))) p.push('answer categories do not match categories')
      const placed = Object.values(it.answer).flat()
      if (new Set(placed).size !== placed.length || !placed.every(x => it.items.includes(x))) p.push('placed items must be unique and drawn from items')
      if (it.maxPerCategory != null && Object.values(it.answer).some(v => v.length > it.maxPerCategory!)) p.push('category exceeds maxPerCategory')
      break
    }
    case 'ordering':
      if (it.answer.length !== it.items.length || [...it.answer].sort().join('\u0000') !== [...it.items].sort().join('\u0000')) p.push('ordering answer is not a permutation of items')
      break
    case 'essay':
      if (!q.caseId || !it.requirements.length) p.push('essay needs a case and requirements')
      break
  }

  const texts = [...blockTexts(q.stem), ...blockTexts(q.explanation.blocks)]
  if ('choices' in it) for (const c of it.choices) texts.push(c.text, ...(c.rationale ? [c.rationale] : []), ...blockTexts(c.extra))
  const markup = [...new Set(texts.flatMap(badMarkup))]
  if (markup.length) p.push(`unsupported markup: ${markup.join(' ')}`)
  return p
}

export function validateCase(c: Case, questionIds: Set<string>): string[] {
  const missing = c.childIds.filter(id => !questionIds.has(id))
  return missing.length ? [`case ${c.id} references missing questions: ${missing.join(', ')}`] : []
}
