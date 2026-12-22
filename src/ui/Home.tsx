// Start or resume drop-in practice.
import { useMemo, useState } from 'react'
import type { Bank } from '../domain/schema.ts'
import type { Scope, Session } from '../engine/session.ts'
import { buildPool, progress } from '../engine/session.ts'
import { PART_NAMES, SECTIONS } from '../config/syllabus.ts'

interface Props {
  bank: Bank
  seen: Set<string>
  current: Session | null
  onResume: () => void
  onStart: (scope: Scope) => void
  onBank: () => void
}

export function Home({ bank, seen, current, onResume, onStart, onBank }: Props) {
  const [part, setPart] = useState<1 | 2 | null>(current?.scope.part ?? 1)
  const [sections, setSections] = useState<string[]>([])
  const scope: Scope = { part, sections: sections.filter(id => part === null || id.startsWith(String(part))) }
  const pool = useMemo(() => buildPool(bank, scope, seen, () => 0.5), [bank, seen, scope.part, scope.sections.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const unseen = pool.filter(id => !seen.has(id)).length
  const visible = SECTIONS.filter(s => part === null || s.part === part)
  const toggle = (id: string) => setSections(xs => (xs.includes(id) ? xs.filter(x => x !== id) : [...xs, id]))
  const cp = current && progress(current)

  return (
    <main className="shell home">
      <header className="masthead">
        <p className="kicker">ajxpiaCMA</p>
        <h1>Practice</h1>
        <p className="lede">Answer at your own pace. Each answer is explained in place, and your place is saved as you go.</p>
      </header>

      {current && cp && (
        <section className="resume" aria-labelledby="resume-h">
          <h2 id="resume-h">Continue where you left off</h2>
          <p className="muted num">
            {current.scope.part ? `Part ${current.scope.part}` : 'Both parts'}
            {current.scope.sections.length > 0 && ` · ${current.scope.sections.join(', ')}`}
            {` · question ${current.index + 1} of ${cp.total} · ${cp.submitted} answered`}
            {cp.scored > 0 && ` · ${cp.correct} correct`}
          </p>
          <button type="button" className="primary" onClick={onResume}>Continue</button>
        </section>
      )}

      <section aria-labelledby="new-h" className="new-practice">
        <h2 id="new-h">{current ? 'Start a new set' : 'Start practising'}</h2>
        <fieldset className="seg">
          <legend>Part</legend>
          {([1, 2, null] as const).map(p => (
            <label key={String(p)} className={part === p ? 'on' : ''}>
              <input type="radio" name="part" checked={part === p} onChange={() => setPart(p)} />
              {p ? <>Part {p} <span className="muted">{PART_NAMES[p]}</span></> : 'Both parts'}
            </label>
          ))}
        </fieldset>
        <fieldset className="sections">
          <legend>Sections <span className="muted">— none selected means all</span></legend>
          {visible.map(s => (
            <label key={s.id}>
              <input type="checkbox" checked={sections.includes(s.id)} onChange={() => toggle(s.id)} />
              <span className="code">{s.id}</span> {s.name}
            </label>
          ))}
        </fieldset>
        <p className="muted num" aria-live="polite">
          {pool.length} questions available · {unseen} you have not seen. Unseen questions come first; case questions stay together.
        </p>
        <button type="button" className="primary" disabled={!pool.length} onClick={() => onStart(scope)}>Start practice</button>
      </section>

      <footer className="home-foot">
        <button type="button" className="link" onClick={onBank}>Question bank and coverage →</button>
      </footer>
    </main>
  )
}
