// Focus Session and Calculation Gym setup: a defined scope, size and optional time limit.
import { useMemo, useState } from 'react'
import type { Data, StartOpts } from '../App.tsx'
import type { Question } from '../domain/schema.ts'
import type { Session } from '../engine/session.ts'
import { progress } from '../engine/session.ts'
import type { Filters } from '../engine/select.ts'
import { defaultFilters, isCalculation, select } from '../engine/select.ts'
import { SECTIONS } from '../config/syllabus.ts'

interface Props {
  data: Data
  preset: 'focus' | 'gym'
  seed: { sections: string[] } | null
  active: Session | undefined
  onStart: (o: StartOpts) => void
  onResume: () => void
}

const KINDS: [Question['interaction']['kind'], string][] = [
  ['single', 'Multiple choice'], ['multi', 'Multiple selection'], ['numeric', 'Numerical entry'],
  ['dropdown', 'Dropdown'], ['categorize', 'Drag-and-drop'], ['ordering', 'Ordering'],
]
const COUNTS = [10, 20, 40, null] as const

export function Setup({ data, preset, seed, active, onStart, onResume }: Props) {
  const gym = preset === 'gym'
  const [f, setF] = useState<Filters>(() => ({
    ...defaultFilters(seed?.sections[0] ? (Number(seed.sections[0][0]) as 1 | 2) : 1),
    sections: seed?.sections ?? [], calcOnly: gym,
  }))
  const [count, setCount] = useState<number | null>(gym ? 10 : 20)
  const [limit, setLimit] = useState<string>('')
  const set = (patch: Partial<Filters>) => setF(x => ({ ...x, ...patch }))
  const toggleIn = <K extends 'sections' | 'subtopics' | 'difficulty' | 'kinds'>(key: K, v: Filters[K][number]) =>
    setF(x => ({ ...x, [key]: (x[key] as string[]).includes(v as string) ? (x[key] as string[]).filter(y => y !== v) : [...x[key], v] }))

  const sel = useMemo(() => select(data.bank, f, data.history, count, () => 0.5), [data, f, count])
  const secs = SECTIONS.filter(s => f.part === null || s.part === f.part)
  const subtopics = secs.filter(s => !f.sections.length || f.sections.includes(s.id)).flatMap(s => Object.entries(s.subtopics))
  const calcCount = (code: string) => data.bank.questions.filter(q => q.status === 'ready' && q.subtopic === code && isCalculation(q)).length
  const minutes = Number(limit) > 0 ? Number(limit) : null
  const label = `${gym ? 'Calculations' : 'Focus'} · ${f.part ? `Part ${f.part}` : 'Both parts'}${f.sections.length ? ` · ${f.sections.join(', ')}` : ''}${f.subtopics.length ? ` · ${f.subtopics.join(', ')}` : ''}`
  const cp = active && progress(active)

  return (
    <main className="shell setup">
      <header className="masthead">
        <h1>{gym ? 'Calculation gym' : 'Focus session'}</h1>
        <p className="lede">{gym
          ? 'Numerical questions only — computed answers and figure-based choices — with the full working after each answer.'
          : 'A defined set of questions on the scope you choose, with an optional time limit and a review at the end.'}</p>
      </header>

      {active && cp && (
        <section className="resume">
          <h2>Unfinished session</h2>
          <p className="muted num">{active.label} · question {active.index + 1} of {cp.total} · {cp.submitted} answered</p>
          <button type="button" className="primary" onClick={onResume}>Continue</button>
        </section>
      )}

      <form className="setup-form" onSubmit={e => {
        e.preventDefault()
        const fresh = select(data.bank, f, data.history, count)
        onStart({ mode: preset, label, part: f.part, ids: fresh.ids, limitMinutes: minutes })
      }}>
        <fieldset className="seg">
          <legend>Part</legend>
          {([1, 2, null] as const).map(p => (
            <label key={String(p)} className={f.part === p ? 'on' : ''}>
              <input type="radio" name="part" checked={f.part === p} onChange={() => set({ part: p, sections: [], subtopics: [] })} />
              {p ? `Part ${p}` : 'Both parts'}
            </label>
          ))}
        </fieldset>

        <fieldset className="sections">
          <legend>Sections <span className="muted">— none selected: a mix weighted by the syllabus</span></legend>
          {secs.map(s => (
            <label key={s.id}>
              <input type="checkbox" checked={f.sections.includes(s.id)} onChange={() => { toggleIn('sections', s.id); set({ subtopics: [] }) }} />
              <span className="code">{s.id}</span> {s.name}
            </label>
          ))}
        </fieldset>

        <details className="more" open={gym || f.subtopics.length > 0}>
          <summary>Subtopics</summary>
          <fieldset className="sections">
            <legend className="sr-only">Subtopics</legend>
            {subtopics.map(([code, name]) => (
              <label key={code}>
                <input type="checkbox" checked={f.subtopics.includes(code)} onChange={() => toggleIn('subtopics', code)} />
                <span className="code">{code}</span> {name}{gym && <span className="muted num"> · {calcCount(code)}</span>}
              </label>
            ))}
          </fieldset>
        </details>

        <div className="setup-row">
          <fieldset>
            <legend>Questions</legend>
            <div className="chips">
              {COUNTS.map(n => (
                <label key={String(n)} className={count === n ? 'on' : ''}>
                  <input type="radio" name="count" checked={count === n} onChange={() => setCount(n)} />{n ?? 'All'}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Questions to draw from</legend>
            <div className="chips">
              {([['all', 'Any'], ['unseen', 'Unseen only'], ['incorrect', 'Previously wrong']] as const).map(([v, l]) => (
                <label key={v} className={f.pool === v ? 'on' : ''}>
                  <input type="radio" name="pool" checked={f.pool === v} onChange={() => set({ pool: v })} />{l}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="limit">
            <span>Time limit <span className="muted">(minutes, optional)</span></span>
            <input type="number" min={1} max={300} inputMode="numeric" value={limit} onChange={e => setLimit(e.target.value)} placeholder="None" />
          </label>
        </div>

        <details className="more">
          <summary>Difficulty, format and sources</summary>
          <fieldset className="chips">
            <legend>Difficulty</legend>
            {(['low', 'medium', 'high', 'unclassified'] as const).map(d => (
              <label key={d} className={f.difficulty.includes(d) ? 'on' : ''}>
                <input type="checkbox" checked={f.difficulty.includes(d)} onChange={() => toggleIn('difficulty', d)} />{d}
              </label>
            ))}
          </fieldset>
          <fieldset className="chips">
            <legend>Formats</legend>
            {KINDS.filter(([k]) => !gym || k === 'single' || k === 'multi' || k === 'numeric').map(([k, l]) => (
              <label key={k} className={f.kinds.includes(k) ? 'on' : ''}>
                <input type="checkbox" checked={f.kinds.includes(k)} onChange={() => toggleIn('kinds', k)} />{l}
              </label>
            ))}
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={f.publisherKeysOnly} onChange={e => set({ publisherKeysOnly: e.target.checked })} />
            Only questions whose answer key comes from the publisher
          </label>
        </details>

        <p className="availability num" aria-live="polite">
          {sel.available === 0 ? 'No questions match these settings.'
            : `${sel.available} questions match${f.pool === 'unseen' ? ' (unseen)' : ''}; this session will have ${sel.ids.length}.`}
          {sel.shortage && <span className="shortage"> {sel.shortage}</span>}
          {f.pool === 'unseen' && count !== null && sel.available < count && sel.available > 0 &&
            <span className="shortage"> Not enough unseen questions for {count}. Start with {sel.available}, or choose “Any” to include questions you have seen.</span>}
        </p>
        <button type="submit" className="primary" disabled={!sel.ids.length}>Start {gym ? 'calculations' : 'session'}</button>
      </form>
    </main>
  )
}
