// Markdown data-quality report for an imported bank. Contains ids and counts only, no question text.
import type { Bank, Question } from '../src/domain/schema.ts'
import { SECTIONS } from '../src/config/syllabus.ts'
import { EXAM, unconfirmedRules } from '../src/config/exam.ts'

const count = <T,>(xs: T[], f: (x: T) => string) =>
  xs.reduce<Record<string, number>>((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {})
const fmt = (m: Record<string, number>) => Object.entries(m).sort().map(([k, v]) => `${k} ${v}`).join(' · ')

function explanationLevel(q: Question): string {
  const it = q.interaction
  if ('choices' in it) {
    const n = it.choices.filter(c => c.rationale).length
    if (n === it.choices.length) return 'every choice explained'
    if (n > 0) return q.explanation.blocks.length ? 'some choices + general' : 'correct choice only'
  }
  if (it.kind === 'essay') return it.requirements.every(r => r.modelAnswer) ? 'model answers' : 'model answers (partial)'
  return q.explanation.blocks.length ? 'general explanation' : 'none'
}

export function qualityReport(
  bank: Bank, near: [string, string, number][],
  diff: { added: string[]; changed: string[]; removed: string[] }, auditUsed: boolean,
): string {
  const Q = bank.questions
  const U = Q.filter(q => !q.duplicateOf)
  const usable = U.filter(q => q.status === 'ready')
  const L: string[] = []
  L.push(`# Question bank import report`, '', `Source: ${bank.importedFrom.file} (sha256 ${bank.importedFrom.sha256.slice(0, 12)}…)`,
    `Reviewer audit applied: ${auditUsed ? 'yes (question_quality_audit.json)' : 'no'}`,
    `Changes vs previous import: +${diff.added.length} ~${diff.changed.length} -${diff.removed.length}`, '')

  L.push('## Totals', '', '| Metric | Value |', '|---|---|',
    `| Records | ${Q.length} |`, `| Unique (not duplicates) | ${U.length} |`,
    `| Status | ${fmt(count(Q, q => q.status))} |`,
    `| By part (unique) | ${fmt(count(U, q => `Part ${q.part}`))} |`,
    `| By type (unique) | ${fmt(count(U, q => q.interaction.kind))} |`,
    `| Difficulty (unique) | ${fmt(count(U, q => q.difficulty))} |`,
    `| Answer key by (unique) | ${fmt(count(U, q => q.provenance.answerKey))} |`,
    `| Explanations (unique) | ${fmt(count(U, explanationLevel))} |`,
    `| Explanation tables | ${U.filter(q => q.explanation.blocks.some(b => b.kind === 'table')).length} |`,
    `| With source reference (url/page) | ${U.filter(q => q.provenance.ref).length} |`,
    `| Case children | ${U.filter(q => q.caseId).length} in ${bank.cases.length} cases |`,
    `| Stems with exhibits (table/image/list) | ${U.filter(q => q.stem.some(b => b.kind !== 'text')).length} |`,
    `| Classification | ${fmt(count(U, q => q.classification))} |`,
    `| Reviewer key status (audited) | ${fmt(count(U.filter(q => q.review), q => q.review!.keyStatus))} |`, '')

  L.push('## Coverage of ready questions vs. syllabus weights', '')
  for (const part of [1, 2] as const) {
    const pq = usable.filter(q => q.part === part)
    L.push(`**Part ${part}** — ${pq.length} ready (${pq.filter(q => !q.caseId).length} standalone, ` +
      `${new Set(pq.map(q => q.caseId).filter(Boolean)).size} cases)`, '', '| Section | Weight | Ready | Share | Subtopics |', '|---|---:|---:|---:|---|')
    for (const s of SECTIONS.filter(s => s.part === part)) {
      const sq = pq.filter(q => q.section === s.id)
      const subs = Object.keys(s.subtopics).map(c => `${c} ${sq.filter(q => q.subtopic === c).length}`).join(' · ')
      L.push(`| ${s.id} ${s.name} | ${s.weight}% | ${sq.length} | ${Math.round((100 * sq.length) / (pq.length || 1))}% | ${subs} |`)
    }
    L.push('')
  }

  const mock = EXAM.mcq.questions.value
  L.push('## Exam capacity', '',
    ...([1, 2] as const).map(p => {
      const standalone = usable.filter(q => q.part === p && !q.caseId && q.interaction.kind === 'single').length
      const cases = bank.cases.filter(c => c.part === p && c.childIds.every(id => usable.some(q => q.id === id))).length
      return `- Part ${p}: ${standalone} standalone MCQs (${Math.floor(standalone / mock)} unseen ${mock}-question mock(s)); ${cases} scorable cases`
    }), '')

  const attention = Q.filter(q => q.status === 'needs-review' || q.issues.some(i => !i.startsWith('info:')))
  L.push('## Needs attention', '', attention.length ? '' : 'None.')
  for (const q of attention) L.push(`- \`${q.id}\` (${q.status}): ${q.issues.join('; ')}`)
  const info = Q.filter(q => q.issues.some(i => i.startsWith('info:')))
  L.push('', `## Informational (${info.length})`, '', ...Object.entries(count(info.flatMap(q => q.issues.filter(i => i.startsWith('info:'))), i => i)).map(([k, v]) => `- ${v} × ${k.slice(6)}`), '')

  L.push('## Duplicates', '', ...Q.filter(q => q.duplicateOf).map(q => `- \`${q.id}\` duplicates \`${q.duplicateOf}\``), '',
    `## Near-duplicates for manual review (trigram similarity ≥ 0.8): ${near.length}`, '',
    ...near.map(([a, b, s]) => `- \`${a}\` ~ \`${b}\` (${s})`), '')

  L.push('## Exam rules not yet confirmed by IMA', '', ...unconfirmedRules().map(r => `- ${r}`), '')
  return L.join('\n')
}
