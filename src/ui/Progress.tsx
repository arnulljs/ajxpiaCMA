// Progress: answers practical questions (what next, where weak, retained, overconfident?) — no readiness score.
import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../App.tsx'
import type { Acc } from '../engine/analytics.ts'
import { analyse, EVIDENCE_LABEL, rate } from '../engine/analytics.ts'
import { allSessions } from '../engine/store.ts'
import { PART_NAMES, sectionById, subtopicName } from '../config/syllabus.ts'

const pct = (a: Acc) => (a.n ? `${Math.round((a.right / a.n) * 100)}%` : '—')
const n = (a: Acc) => (a.n ? `${a.right}/${a.n}` : '')

export function Progress({ data }: { data: Data }) {
  const [timed, setTimed] = useState<Set<string>>(new Set())
  useEffect(() => { allSessions().then(ss => setTimed(new Set(ss.filter(s => s.deadline).map(s => s.id))), () => {}) }, [])
  const a = useMemo(() => analyse(data.bank, data.attempts, data.exams, timed), [data, timed])
  const byId = new Map(data.bank.questions.map(q => [q.id, q]))

  if (!a.scored.length) {
    return (
      <main className="shell progress-page">
        <header className="masthead"><h1>Progress</h1></header>
        <p>No answers yet. Results appear here after you answer questions in Practice, Focus, Calculations or an Exam.</p>
      </main>
    )
  }
  const over = a.calibration.very.n >= 5 && rate(a.calibration.very)! < 0.8
  const validExams = a.exams.filter(x => x.validity !== 'invalid' && x.score)

  return (
    <main className="shell progress-page">
      <header className="masthead">
        <h1>Progress</h1>
        <p className="lede num">
          First-attempt accuracy <strong>{pct(a.first)}</strong> <span className="muted">({a.first.n} questions)</span>
          {a.repeat.n > 0 && <> · on repeats {pct(a.repeat)} <span className="muted">(familiarity, not counted as evidence)</span></>}
        </p>
      </header>

      <section aria-labelledby="next-h">
        <h2 id="next-h">What to work on next</h2>
        {a.next.length ? (
          <ol className="summary-list">
            {a.next.map(x => <li key={x.id}><span className="code">{x.id}</span> {sectionById.get(x.id)?.name} <span className="muted">— {x.reason}</span></li>)}
          </ol>
        ) : <p>Every section has at least 70% on first attempts with enough evidence. Keep reviewing and sit a full exam.</p>}
      </section>

      {([1, 2] as const).map(part => (
        <section key={part} aria-labelledby={`pp${part}`}>
          <h2 id={`pp${part}`}><span className="part-no">Part {part}</span> {PART_NAMES[part]}</h2>
          <div className="table-scroll" tabIndex={0} role="region" aria-label={`Part ${part} by section`}>
            <table className="plain stats">
              <thead><tr>
                <th>Section</th><th className="r">Weight</th><th className="r">First attempts</th><th>Evidence</th>
                <th className="r">After ≥1 day</th><th className="r">Seen</th>
              </tr></thead>
              <tbody>
                {a.sections.filter(s => s.part === part).map(s => (
                  <tr key={s.id}>
                    <th scope="row"><span className="code">{s.id}</span> {s.name}</th>
                    <td className="r num">{s.weight}%</td>
                    <td className="r num">{pct(s.first)} <span className="muted">{n(s.first)}</span></td>
                    <td><span className={`ev ${s.evidence}`}>{EVIDENCE_LABEL[s.evidence]}</span></td>
                    <td className="r num">{pct(s.delayed)} <span className="muted">{n(s.delayed)}</span></td>
                    <td className="r num muted">{s.distinctSeen}/{s.available}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="facts" aria-labelledby="habits-h">
        <h2 id="habits-h">How you answer</h2>
        <dl>
          <dt>Confidence calibration</dt>
          <dd className="num">
            Very sure {pct(a.calibration.very)} <span className="muted">({a.calibration.very.n})</span> · somewhat {pct(a.calibration.somewhat)} <span className="muted">({a.calibration.somewhat.n})</span> · guessing {pct(a.calibration.guess)} <span className="muted">({a.calibration.guess.n})</span>
            {over && <span className="tag warn">Overconfident: “very sure” answers are wrong more than 1 in 5 times</span>}
            {a.calibration.very.n + a.calibration.somewhat.n + a.calibration.guess.n === 0 && <span className="muted"> — rate your confidence before submitting to see this.</span>}
          </dd>
          <dt>Timed vs untimed (first attempts)</dt>
          <dd className="num">Timed {pct(a.timed)} <span className="muted">({a.timed.n})</span> · untimed {pct(a.untimed)} <span className="muted">({a.untimed.n})</span></dd>
          <dt>Calculations (first attempts)</dt>
          <dd className="num">{pct(a.calc)} <span className="muted">({a.calc.n})</span></dd>
          <dt>Retention</dt>
          <dd className="num">{a.delayed.n ? <>{pct(a.delayed)} correct when a question returned a day or more later <span className="muted">({a.delayed.n})</span></> : <span className="muted">No delayed re-attempts yet — Review brings questions back.</span>}</dd>
          <dt>Pace</dt>
          <dd className="num">{a.medianSeconds !== null ? `${Math.round(a.medianSeconds)} s median per question in practice` : '—'}</dd>
        </dl>
      </section>

      {a.recurring.length > 0 && (
        <section aria-labelledby="rec-h">
          <h2 id="rec-h">Recurring mistakes</h2>
          <ul className="summary-list compact">
            {a.recurring.slice(0, 10).map(r => {
              const q = byId.get(r.questionId)!
              return <li key={r.questionId}><span className="code">{q.subtopic}</span> {subtopicName(q.subtopic)} <span className="muted">· {q.topic} · missed {r.misses}×</span></li>
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="ex-h">
        <h2 id="ex-h">Exams</h2>
        {validExams.length ? (
          <table className="plain">
            <tbody>
              {validExams.map(x => (
                <tr key={x.id}><th scope="row">{new Date(x.mcq.startedAt).toLocaleDateString()} · Part {x.part}</th>
                  <td className="r num">MCQ {Math.round(x.score!.mcq.pct * 100)}%</td>
                  <td className="r num">{x.score!.cbq ? `Cases ${Math.round(x.score!.cbq.pct * 100)}%` : 'Cases —'}</td>
                  <td className="r num">≈ {x.score!.scaledEstimate}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No completed exams yet. Exam results are kept separate from practice.</p>}
      </section>
    </main>
  )
}
