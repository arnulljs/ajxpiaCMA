// End-of-session review: what went wrong, where, and what to practise next. Not a wall of statistics.
import type { Bank } from '../domain/schema.ts'
import type { Session } from '../engine/session.ts'
import { progress } from '../engine/session.ts'
import { sectionById, subtopicName } from '../config/syllabus.ts'

interface Props {
  bank: Bank
  session: Session
  onReview: (index: number) => void
  onDone: () => void
  onPracticeMore: (sections: string[]) => void
}

export function SessionSummary({ bank, session: s, onReview, onDone, onPracticeMore }: Props) {
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const p = progress(s)
  const rows = s.questionIds.map((id, index) => ({ id, index, q: byId.get(id)!, st: s.items[id] }))
  const scored = rows.filter(r => r.st.answer.kind !== 'essay')
  const unanswered = scored.filter(r => !r.st.result)
  const wrong = scored.filter(r => r.st.result && !r.st.result.correct)
    .sort((a, b) => Number(b.st.confidence === 'very') - Number(a.st.confidence === 'very'))
  const totalMs = rows.reduce((t, r) => t + r.st.timeMs, 0)

  const bySection = new Map<string, { right: number; total: number }>()
  for (const r of scored.filter(r => r.st.result)) {
    const v = bySection.get(r.q.section) ?? { right: 0, total: 0 }
    v.total++; if (r.st.result!.correct) v.right++
    bySection.set(r.q.section, v)
  }
  const weakest = [...bySection].filter(([, v]) => v.right / v.total < 0.7).sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total)

  return (
    <main className="shell summary">
      <header className="masthead">
        <p className="kicker">{s.label}</p>
        <h1>Session review</h1>
        <p className="lede num">
          {p.correct} of {p.scored} answered correctly{unanswered.length > 0 && ` · ${unanswered.length} not answered`}
          {' · '}{Math.round(totalMs / 60000)} min active{p.scored > 0 && `, ${Math.round(totalMs / 1000 / Math.max(1, p.submitted))} s per question`}
        </p>
      </header>

      {wrong.length > 0 && (
        <section aria-labelledby="mistakes-h">
          <h2 id="mistakes-h">Mistakes to understand</h2>
          <ol className="summary-list">
            {wrong.map(r => (
              <li key={r.id}>
                <button type="button" className="link-strong" onClick={() => onReview(r.index)}>
                  {r.q.subtopic} {subtopicName(r.q.subtopic)}
                </button>
                <span className="muted"> · {r.q.topic}</span>
                {r.st.confidence === 'very' && <span className="tag warn">You were very sure</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {bySection.size > 0 && (
        <section aria-labelledby="by-sec-h">
          <h2 id="by-sec-h">By section</h2>
          <table className="plain">
            <tbody>
              {[...bySection].map(([sec, v]) => (
                <tr key={sec}>
                  <th scope="row"><span className="code">{sec}</span> {sectionById.get(sec)?.name}</th>
                  <td className="r num">{v.right} / {v.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section aria-labelledby="next-h">
        <h2 id="next-h">Next</h2>
        {weakest.length > 0
          ? <p>Weakest here: {weakest.map(([sec]) => `${sec} ${sectionById.get(sec)?.name}`).join('; ')}. Practise new questions there; missed questions return in Review.</p>
          : <p>No section fell below 70% in this set. Missed questions return in Review.</p>}
        <div className="actions">
          {weakest.length > 0 && <button type="button" className="primary" onClick={() => onPracticeMore(weakest.map(([sec]) => sec))}>Practise weak sections</button>}
          {unanswered.length > 0 && <button type="button" onClick={() => onReview(unanswered[0].index)}>Answer the rest</button>}
          <button type="button" className="link" onClick={onDone}>Done</button>
        </div>
      </section>
    </main>
  )
}
