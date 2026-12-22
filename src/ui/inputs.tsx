// One input component per interaction kind. Each renders both the answering state and, once a result exists,
// its own feedback (correct answer shown in place, the candidate's answer kept visible for comparison).
import { useState } from 'react'
import type { Interaction } from '../domain/schema.ts'
import type { Answer, Result } from '../engine/grade.ts'
import { MathAware } from './Derivation.tsx'
import { Blocks, Rich } from './Blocks.tsx'

type Props<K extends Interaction['kind']> = {
  it: Extract<Interaction, { kind: K }>
  answer: Extract<Answer, { kind: K }>
  result: Result | null
  onChange: (a: Extract<Answer, { kind: K }>) => void
  qid: string
}

const LETTERS = 'ABCDEFGHIJ'
const Mark = ({ ok, label }: { ok: boolean; label: string }) =>
  <span className={`mark ${ok ? 'ok' : 'bad'}`}><span aria-hidden="true">{ok ? '✓' : '✗'}</span> {label}</span>

/* ---------- single + multi choice ---------- */
export function ChoiceInput({ it, answer, result, onChange, qid }: Props<'single'> | Props<'multi'>) {
  const multi = it.kind === 'multi'
  const picked = (i: number) => (answer.kind === 'multi' ? answer.choices.includes(i) : answer.choice === i)
  const isKey = (i: number) => (it.kind === 'multi' ? it.correct.includes(i) : it.correct === i)
  const toggle = (i: number) => {
    if (result) return
    if (answer.kind === 'single') (onChange as (a: Answer) => void)({ kind: 'single', choice: i })
    else {
      const next = answer.choices.includes(i) ? answer.choices.filter(x => x !== i) : [...answer.choices, i].sort()
      ;(onChange as (a: Answer) => void)({ kind: 'multi', choices: next })
    }
  }
  return (
    <fieldset className="choices">
      <legend className="sr-only">{multi ? `Select ${it.kind === 'multi' ? it.select : ''} answers` : 'Select one answer'}</legend>
      {multi && !result && <p className="hint">Select {it.kind === 'multi' ? it.select : ''}.</p>}
      {it.choices.map((c, i) => {
        const sel = picked(i), key = isKey(i)
        const state = !result ? (sel ? 'selected' : '') : key ? 'key' : sel ? 'wrong' : 'dim'
        return (
          <label key={i} className={`choice ${state}`}>
            <input type={multi ? 'checkbox' : 'radio'} name={qid} checked={sel} disabled={!!result} onChange={() => toggle(i)} />
            <span className="letter" aria-hidden="true">{LETTERS[i]}</span>
            <span className="choice-body">
              <Rich html={c.text} />
              {result && (
                <span className="choice-status">
                  {key && <Mark ok label={multi ? (sel ? 'Correct, selected' : 'Correct, not selected') : 'Correct answer'} />}
                  {!key && sel && <Mark ok={false} label="Your answer" />}
                </span>
              )}
              {/* Per-choice tables/images are part of the explanation: never shown before the answer is submitted. */}
              {result && c.extra.length > 0 && <Blocks blocks={c.extra} className="choice-extra working" />}
              {result && c.rationale && (c.extra.some(b => b.kind === 'table')
                ? <Rich as="p" className={`rationale ${key ? 'key' : ''}`} html={c.rationale} />
                : <MathAware className={`rationale ${key ? 'key' : ''}`} html={c.rationale} />)}
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}

/* ---------- numeric entry ---------- */
export function formatNumber(v: number, decimals: number) {
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}

export function NumericInput({ it, answer, result, onChange, qid }: Props<'numeric'>) {
  const key = `${it.prefix ?? ''}${formatNumber(it.value, it.decimals)}${it.suffix ?? ''}`
  return (
    <div className="numeric">
      <label className="numeric-field" htmlFor={`${qid}-n`}>
        {it.prefix && <span className="affix">{it.prefix}</span>}
        <input id={`${qid}-n`} inputMode="decimal" autoComplete="off" value={answer.input} disabled={!!result}
          aria-describedby={`${qid}-nh`} onChange={e => onChange({ kind: 'numeric', input: e.target.value })} />
        {it.suffix && <span className="affix">{it.suffix}</span>}
      </label>
      <p id={`${qid}-nh`} className="hint">
        {it.decimals ? `Enter to ${it.decimals} decimal place${it.decimals > 1 ? 's' : ''}.` : 'Enter a whole number.'}
        {' '}Commas are optional; use a minus sign or parentheses for negatives.
      </p>
      {result && (
        <p className="numeric-result">
          {result.correct ? <Mark ok label="Correct" /> : <Mark ok={false} label={result.parsed === null ? 'Not a number' : `You entered ${formatNumber(result.parsed!, it.decimals)}`} />}
          {' '}Answer: <strong className="num">{key}</strong>
          {it.tolerance > 0 && <span className="muted"> (accepted within ±{it.tolerance})</span>}
        </p>
      )}
    </div>
  )
}

/* ---------- dropdowns inside a sentence template ---------- */
export function DropdownInput({ it, answer, result, onChange, qid }: Props<'dropdown'>) {
  const set = (i: number, v: string) => {
    const values = [...answer.values]; values[i] = v || null
    onChange({ kind: 'dropdown', values })
  }
  return (
    <div className="dropdowns">
      {it.template.split('\n').filter(Boolean).map((line, li) => (
        <p key={li} className="template-line">
          {line.split(/(\{\d+\})/).map((part, pi) => {
            const m = part.match(/^\{(\d+)\}$/)
            if (!m) return <span key={pi}>{part}</span>
            const i = Number(m[1]) - 1, b = it.blanks[i]
            const ok = result?.marks[i]
            return (
              <span key={pi} className={`blank ${result ? (ok ? 'ok' : 'bad') : ''}`}>
                <select aria-label={`Blank ${i + 1}`} id={`${qid}-b${i}`} value={answer.values[i] ?? ''} disabled={!!result}
                  onChange={e => set(i, e.target.value)}>
                  <option value="">Select…</option>
                  {b.options.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
                {result && <span className="blank-mark" aria-hidden="true">{ok ? '✓' : '✗'}</span>}
                {result && !ok && <span className="blank-key">correct: <strong>{b.answer}</strong></span>}
              </span>
            )
          })}
        </p>
      ))}
    </div>
  )
}

/* ---------- categorize (drag-and-drop, with a select on every item as the keyboard/touch alternative) ---------- */
export function CategorizeInput({ it, answer, result, onChange }: Props<'categorize'>) {
  const [dragging, setDragging] = useState<string | null>(null)
  const home = new Map(Object.entries(it.answer).flatMap(([c, xs]) => xs.map(x => [x, c] as const)))
  const move = (item: string, cat: string | null) => {
    if (result) return
    const full = cat && it.maxPerCategory != null && Object.values(answer.placement).filter(v => v === cat).length >= it.maxPerCategory
    if (full && answer.placement[item] !== cat) return
    onChange({ kind: 'categorize', placement: { ...answer.placement, [item]: cat } })
  }
  const zone = (cat: string | null, label: string) => {
    const items = it.items.filter(i => (answer.placement[i] ?? null) === cat)
    return (
      <div key={label} className={`zone ${cat ? '' : 'pool'}`} onDragOver={e => { if (!result) e.preventDefault() }}
        onDrop={() => { if (dragging) move(dragging, cat); setDragging(null) }}>
        <h4>{label}{cat && it.maxPerCategory != null && <span className="muted"> · max {it.maxPerCategory}</span>}</h4>
        {items.length === 0 && <p className="zone-empty">{cat ? 'Drop items here' : 'All items placed'}</p>}
        <ul>
          {items.map(item => {
            const i = it.items.indexOf(item), ok = result?.marks[i]
            return (
              <li key={item} className={`chip ${result ? (ok ? 'ok' : 'bad') : ''}`} draggable={!result}
                onDragStart={() => setDragging(item)} onDragEnd={() => setDragging(null)}>
                <span className="chip-text">{item}</span>
                {!result && (
                  <select aria-label={`Category for: ${item}`} value={cat ?? ''} onChange={e => move(item, e.target.value || null)}>
                    <option value="">Unplaced</option>
                    {it.categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
                {result && (
                  <span className="chip-mark">{ok ? <Mark ok label="" /> : <Mark ok={false} label={`belongs in: ${home.get(item) ?? 'none (distractor)'}`} />}</span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    )
  }
  return (
    <div className="categorize">
      {zone(null, 'Items')}
      <div className="zones">{it.categories.map(c => zone(c, c))}</div>
    </div>
  )
}

/* ---------- ordering (drag, or move buttons) ---------- */
export function OrderingInput({ it, answer, result, onChange }: Props<'ordering'>) {
  const [dragging, setDragging] = useState<number | null>(null)
  const move = (from: number, to: number) => {
    if (result || to < 0 || to >= answer.order.length || from === to) return
    const order = [...answer.order]; const [x] = order.splice(from, 1); order.splice(to, 0, x)
    onChange({ kind: 'ordering', order })
  }
  return (
    <div className="ordering">
      <ol>
        {answer.order.map((item, i) => {
          const ok = result?.marks[i]
          return (
            <li key={item} className={`order-item ${result ? (ok ? 'ok' : 'bad') : ''}`} draggable={!result}
              onDragStart={() => setDragging(i)} onDragOver={e => { if (!result) e.preventDefault() }}
              onDrop={() => { if (dragging !== null) move(dragging, i); setDragging(null) }}>
              <span className="order-no">{i + 1}</span>
              <span className="order-text">{item}</span>
              {!result ? (
                <span className="order-btns">
                  <button type="button" aria-label={`Move up: ${item}`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                  <button type="button" aria-label={`Move down: ${item}`} disabled={i === answer.order.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                </span>
              ) : <span className="order-mark">{ok ? <Mark ok label="" /> : <Mark ok={false} label="" />}</span>}
            </li>
          )
        })}
      </ol>
      {result && !result.correct && (
        <div className="order-key">
          <h4>Correct order</h4>
          <ol>{it.answer.map(x => <li key={x}>{x}</li>)}</ol>
        </div>
      )}
    </div>
  )
}

/* ---------- essay (legacy format: write, then compare with the model answer) ---------- */
export function EssayInput({ it, answer, result, onChange, qid }: Props<'essay'>) {
  return (
    <div className="essay">
      {it.requirements.map((r, i) => (
        <div key={i} className="requirement">
          <label htmlFor={`${qid}-e${i}`}><span className="req-no">{i + 1}.</span> <Rich html={r.prompt} /></label>
          <textarea id={`${qid}-e${i}`} rows={4} value={answer.drafts[i]} disabled={!!result}
            onChange={e => { const drafts = [...answer.drafts]; drafts[i] = e.target.value; onChange({ kind: 'essay', drafts }) }} />
          {result && (
            <div className="model-answer">
              <h4>Model answer</h4>
              {r.modelAnswer ? <Blocks blocks={[{ kind: 'text', text: r.modelAnswer }]} /> : <p className="muted">The source gives no model answer for this requirement.</p>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
