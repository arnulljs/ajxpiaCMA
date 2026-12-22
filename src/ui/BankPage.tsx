// Question bank: coverage, search and preview with full provenance and quality status.
// Editing is deliberately done in the source pipeline (../build_question_bank.py), which keeps every change
// traceable to the original record; this screen is for finding, checking and previewing.
import { useMemo, useState } from 'react'
import type { Data } from '../App.tsx'
import type { Question } from '../domain/schema.ts'
import type { Answer } from '../engine/grade.ts'
import { grade } from '../engine/grade.ts'
import { isCalculation } from '../engine/select.ts'
import { PART_NAMES, SECTIONS } from '../config/syllabus.ts'
import { QuestionView } from './QuestionView.tsx'

/** The keyed answer, so a preview shows the correct response and all explanations. */
function keyAnswer(q: Question): Answer {
  const it = q.interaction
  switch (it.kind) {
    case 'single': return { kind: 'single', choice: it.correct }
    case 'multi': return { kind: 'multi', choices: it.correct }
    case 'numeric': return { kind: 'numeric', input: String(it.value) }
    case 'dropdown': return { kind: 'dropdown', values: it.blanks.map(b => b.answer) }
    case 'categorize': return { kind: 'categorize', placement: Object.fromEntries(it.items.map(i => [i, Object.entries(it.answer).find(([, xs]) => xs.includes(i))?.[0] ?? null])) }
    case 'ordering': return { kind: 'ordering', order: it.answer }
    case 'essay': return { kind: 'essay', drafts: it.requirements.map(() => '') }
  }
}
const text = (q: Question) => [q.id, q.topic, ...q.stem.map(b => (b.kind === 'text' ? b.text : b.kind === 'list' ? b.items.join(' ') : ''))].join(' ').toLowerCase()

export function BankPage({ data }: { data: Data }) {
  const { bank } = data
  const [query, setQuery] = useState('')
  const [part, setPart] = useState<string>('')
  const [section, setSection] = useState('')
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [kind, setKind] = useState('')
  const [key, setKey] = useState('')
  const [onlyStarred, setOnlyStarred] = useState(false)
  const [open, setOpen] = useState<string | null>(null)

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return bank.questions.filter(q =>
      (!part || String(q.part) === part) && (!section || q.section === section) && (!status || q.status === status) &&
      (!source || q.provenance.sourceId === source) && (!kind || (kind === 'calc' ? isCalculation(q) : q.interaction.kind === kind)) &&
      (!key || q.provenance.answerKey === key) && (!onlyStarred || data.starred.has(q.id)) && words.every(w => text(q).includes(w)))
  }, [bank, query, part, section, status, source, kind, key, onlyStarred, data.starred])
  const shown = rows.slice(0, 200)
  const ready = bank.questions.filter(q => q.status === 'ready')
  const preview = open ? bank.questions.find(q => q.id === open) : undefined

  return (
    <main className="shell bank-page">
      <header className="masthead">
        <h1>Question bank</h1>
        <p className="lede num">{ready.length} ready · {bank.questions.filter(q => q.status === 'needs-review').length} need review ·{' '}
          {bank.questions.filter(q => q.status === 'practice-only').length} practice-only · {bank.questions.filter(q => q.status === 'duplicate').length} duplicate · {bank.cases.length} cases</p>
      </header>

      <details className="coverage">
        <summary>Coverage against the syllabus</summary>
        {([1, 2] as const).map(p => (
          <table key={p} className="plain">
            <caption><span className="part-no">Part {p}</span> {PART_NAMES[p]}</caption>
            <thead><tr><th>Section</th><th className="r">Weight</th><th className="r">Ready</th><th className="r">Publisher key</th></tr></thead>
            <tbody>
              {SECTIONS.filter(s => s.part === p).map(s => {
                const qs = ready.filter(q => q.section === s.id)
                return <tr key={s.id}><th scope="row"><span className="code">{s.id}</span> {s.name}</th><td className="r num">{s.weight}%</td>
                  <td className="r num">{qs.length}</td><td className="r num">{qs.filter(q => q.provenance.answerKey === 'publisher').length}</td></tr>
              })}
            </tbody>
          </table>
        ))}
      </details>

      <form className="bank-filters" onSubmit={e => e.preventDefault()} role="search">
        <label className="search"><span className="sr-only">Search</span>
          <input type="search" placeholder="Search text, topic or id" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <select aria-label="Part" value={part} onChange={e => { setPart(e.target.value); setSection('') }}><option value="">All parts</option><option value="1">Part 1</option><option value="2">Part 2</option></select>
        <select aria-label="Section" value={section} onChange={e => setSection(e.target.value)}>
          <option value="">All sections</option>
          {SECTIONS.filter(s => !part || String(s.part) === part).map(s => <option key={s.id} value={s.id}>{s.id} {s.name}</option>)}
        </select>
        <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Any status</option>{['ready', 'needs-review', 'practice-only', 'duplicate'].map(s => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="Source" value={source} onChange={e => setSource(e.target.value)}>
          <option value="">All sources</option>{bank.sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select aria-label="Format" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">All formats</option><option value="calc">Calculations</option>
          {['single', 'multi', 'numeric', 'dropdown', 'categorize', 'ordering', 'essay'].map(k => <option key={k}>{k}</option>)}
        </select>
        <select aria-label="Answer key" value={key} onChange={e => setKey(e.target.value)}>
          <option value="">Any key source</option><option value="publisher">Publisher key</option><option value="reviewer">Reviewer key</option><option value="generated">Generated</option>
        </select>
        <label className="check"><input type="checkbox" checked={onlyStarred} onChange={e => setOnlyStarred(e.target.checked)} /> Starred only ({data.starred.size})</label>
      </form>
      <p className="muted num" aria-live="polite">{rows.length} match{rows.length > 200 && ' · showing the first 200'}</p>

      <div className="table-scroll" tabIndex={0} role="region" aria-label="Questions">
        <table className="plain bank-list">
          <thead><tr><th>Question</th><th>Subtopic</th><th>Format</th><th>Key</th><th>Status</th></tr></thead>
          <tbody>
            {shown.map(q => {
              const first = q.stem.find(b => b.kind === 'text')
              return (
                <tr key={q.id} className={open === q.id ? 'open' : undefined}>
                  <td><button type="button" className="link-strong" onClick={() => setOpen(open === q.id ? null : q.id)} aria-expanded={open === q.id}>
                    {(first && first.kind === 'text' ? first.text.replace(/<[^>]+>/g, '') : q.id).slice(0, 110)}{(first?.kind === 'text' && first.text.length > 110) ? '…' : ''}
                  </button><span className="qid">{q.id}</span></td>
                  <td className="num">{q.subtopic}</td>
                  <td>{q.interaction.kind}</td>
                  <td>{q.provenance.answerKey}</td>
                  <td>{data.starred.has(q.id) && <span className="star on" aria-label="Starred">★ </span>}<span className={`st ${q.status}`}>{q.status}</span>{q.issues.filter(i => !i.startsWith('info:')).length > 0 && <span className="tag warn">issue</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {preview && (
        <div className="modal" role="dialog" aria-modal="true" aria-label={`Preview ${preview.id}`} onClick={e => { if (e.target === e.currentTarget) setOpen(null) }}>
          <div className="modal-box wide">
            <div className="modal-head"><span className="qid">{preview.id}</span><span><button type="button" className={`link star ${data.starred.has(preview.id) ? 'on' : ''}`} aria-pressed={data.starred.has(preview.id)}
              onClick={() => data.toggleStar(preview.id)}>{data.starred.has(preview.id) ? '★ Starred' : '☆ Star'}</button>{' '}
              <button type="button" className="link" onClick={() => setOpen(null)}>Close ✕</button></span></div>
            <QuestionView bank={bank} q={preview} answer={keyAnswer(preview)} result={grade(preview, keyAnswer(preview))} onAnswer={() => {}} />
            <dl className="meta">
              <dt>Status</dt><dd>{preview.status}{preview.duplicateOf && ` of ${preview.duplicateOf}`}</dd>
              <dt>Classification</dt><dd>{preview.cso.join(', ')} · {preview.classification}{preview.los && ` · ${preview.los}`}</dd>
              <dt>Difficulty</dt><dd>{preview.difficulty}{preview.difficultySource && ` (${preview.difficultySource})`}</dd>
              <dt>Answer key</dt><dd>{preview.provenance.answerKey}{preview.review && ` · reviewer: ${preview.review.keyStatus}`}</dd>
              <dt>Source</dt><dd>{bank.sources.find(s => s.id === preview.provenance.sourceId)?.label}{preview.provenance.ref && ` · ${JSON.stringify(preview.provenance.ref)}`}</dd>
              {preview.provenance.notes.length > 0 && <><dt>Source notes</dt><dd>{preview.provenance.notes.join(' · ')}</dd></>}
              {preview.issues.length > 0 && <><dt>Issues</dt><dd>{preview.issues.join(' · ')}</dd></>}
              <dt>Content hash</dt><dd className="num">{preview.hash}</dd>
            </dl>
            <p className="muted small">Corrections are made in the source pipeline so they stay traceable to the original record; then run <code>npm run import</code>.</p>
          </div>
        </div>
      )}
    </main>
  )
}
