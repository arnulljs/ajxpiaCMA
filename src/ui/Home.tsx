// Drop-in practice: start instantly, resume exactly where you left off. Also lists other unfinished sessions.
import { useMemo, useState } from 'react'
import type { Data, StartOpts } from '../App.tsx'
import type { Session } from '../engine/session.ts'
import { progress } from '../engine/session.ts'
import { defaultFilters, select } from '../engine/select.ts'
import { dueQueue } from '../engine/review.ts'
import { PART_NAMES, SECTIONS } from '../config/syllabus.ts'

interface Props { data: Data; active: Session | undefined; onStart: (o: StartOpts) => void; onResume: () => void }

export function Home({ data, active, onStart, onResume }: Props) {
  const [part, setPart] = useState<1 | 2 | null>(active?.part ?? 1)
  const [sections, setSections] = useState<string[]>([])
  const scoped = sections.filter(id => part === null || id.startsWith(String(part)))
  const f = { ...defaultFilters(part), sections: scoped, includeEssays: true }
  const sel = useMemo(() => select(data.bank, f, data.history, null, () => 0.5), [data, part, scoped.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const unseen = sel.ids.filter(id => !data.history.seen.has(id)).length
  const due = dueQueue([...data.reviews.values()]).length
  const toggle = (id: string) => setSections(xs => (xs.includes(id) ? xs.filter(x => x !== id) : [...xs, id]))
  const cp = active && progress(active)
  const label = `${part ? `Part ${part}` : 'Both parts'}${scoped.length ? ` · ${scoped.join(', ')}` : ''}`

  return (
    <main className="shell home">
      <header className="masthead">
        <h1>Practice</h1>
        <p className="lede">Answer at your own pace. Every answer is explained in place, and your place is saved as you go.</p>
      </header>

      {active && cp && (
        <section className="resume" aria-labelledby="resume-h">
          <h2 id="resume-h">Continue where you left off</h2>
          <p className="muted num">{active.label} · question {active.index + 1} of {cp.total} · {cp.submitted} answered{cp.scored > 0 && ` · ${cp.correct} correct`}</p>
          <button type="button" className="primary" onClick={onResume}>Continue</button>
        </section>
      )}
      {due > 0 && <p className="due-note"><a href="#/review">{due} question{due > 1 ? 's are' : ' is'} due for review →</a></p>}

      <section aria-labelledby="new-h" className="new-practice">
        <h2 id="new-h">{active ? 'Start a new set' : 'Start practising'}</h2>
        <fieldset className="seg">
          <legend>Part</legend>
          {([1, 2, null] as const).map(p => (
            <label key={String(p)} className={part === p ? 'on' : ''}>
              <input type="radio" name="part" checked={part === p} onChange={() => setPart(p)} />
              {p ? <><span className="nw">Part {p}</span> <span className="muted">{PART_NAMES[p]}</span></> : 'Both parts'}
            </label>
          ))}
        </fieldset>
        <fieldset className="sections">
          <legend>Sections <span className="muted">— none selected means all</span></legend>
          {SECTIONS.filter(s => part === null || s.part === part).map(s => (
            <label key={s.id}>
              <input type="checkbox" checked={sections.includes(s.id)} onChange={() => toggle(s.id)} />
              <span className="code">{s.id}</span> {s.name}
            </label>
          ))}
        </fieldset>
        <p className="muted num" aria-live="polite">{sel.available} questions · {unseen} you have not seen. Unseen questions come first; case studies stay together.</p>
        <button type="button" className="primary" disabled={!sel.ids.length}
          onClick={() => onStart({ mode: 'dropin', label, part, ids: select(data.bank, f, data.history, null).ids })}>Start practice</button>
      </section>
    </main>
  )
}
