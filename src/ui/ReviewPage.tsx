// Spaced review. Due questions in priority order; for each, an unseen question on the same subtopic comes first
// (transfer: can you apply it to something new?), then the original (can you now get it right?).
import type { Data, StartOpts } from '../App.tsx'
import type { Session } from '../engine/session.ts'
import { progress } from '../engine/session.ts'
import { dueQueue, priority } from '../engine/review.ts'
import { REVIEW } from '../config/review.ts'
import { subtopicName } from '../config/syllabus.ts'

interface Props { data: Data; active: Session | undefined; onStart: (o: StartOpts) => void; onResume: () => void }

const GROUPS = ['', 'Wrong, and you were very sure', 'Wrong', 'Right, but guessing', 'Right, somewhat sure', 'Right, very sure']
const DAY = 86_400_000
const MAX = 20

export function ReviewPage({ data, active, onStart, onResume }: Props) {
  const now = Date.now()
  const all = [...data.reviews.values()]
  const due = dueQueue(all, now)
  const upcoming = all.filter(r => r.due > now && r.due <= now + 7 * DAY).length
  const byId = new Map(data.bank.questions.map(q => [q.id, q]))
  const usable = due.filter(r => byId.get(r.questionId)?.status === 'ready')
  const cp = active && progress(active)

  const build = () => {
    const ids: string[] = []
    const transferFor: Record<string, string> = {}
    const taken = new Set<string>()
    for (const r of usable.slice(0, MAX)) {
      const q = byId.get(r.questionId)!
      if (!r.lastCorrect) {
        const alt = data.bank.questions.find(x => x.status === 'ready' && x.subtopic === q.subtopic && !x.caseId &&
          !data.history.seen.has(x.id) && !taken.has(x.id) && x.id !== q.id)
        if (alt) { ids.push(alt.id); taken.add(alt.id); transferFor[alt.id] = q.id }
      }
      if (!taken.has(q.id)) { ids.push(q.id); taken.add(q.id) }
    }
    onStart({ mode: 'review', label: 'Review', part: null, ids, transferFor })
  }

  return (
    <main className="shell review-page">
      <header className="masthead">
        <h1>Review</h1>
        <p className="lede">Questions come back on a schedule based on whether you were right and how sure you were.
          For a concept you missed, you first get a question you have not seen, then the original.</p>
      </header>

      {active && cp && (
        <section className="resume">
          <h2>Review in progress</h2>
          <p className="muted num">question {active.index + 1} of {cp.total} · {cp.submitted} answered</p>
          <button type="button" className="primary" onClick={onResume}>Continue</button>
        </section>
      )}

      {usable.length === 0 ? (
        <p>{all.length === 0 ? 'Nothing to review yet. Answer some questions in Practice first.' : 'Nothing is due right now.'}
          {upcoming > 0 && ` ${upcoming} question${upcoming > 1 ? 's come' : ' comes'} due in the next 7 days.`}</p>
      ) : (
        <section aria-labelledby="due-h">
          <h2 id="due-h" className="num">{usable.length} due{usable.length > MAX && ` · this session takes the first ${MAX}`}</h2>
          <table className="plain">
            <tbody>
              {[1, 2, 3, 4, 5].map(g => {
                const n = usable.filter(r => priority(r) === g).length
                return n ? <tr key={g}><th scope="row">{GROUPS[g]}</th><td className="r num">{n}</td></tr> : null
              })}
            </tbody>
          </table>
          <ul className="summary-list compact">
            {usable.slice(0, 8).map(r => {
              const q = byId.get(r.questionId)!
              return <li key={r.questionId}><span className="code">{q.subtopic}</span> {subtopicName(q.subtopic)} <span className="muted">· {q.topic}</span></li>
            })}
            {usable.length > 8 && <li className="muted">and {usable.length - 8} more</li>}
          </ul>
          <button type="button" className="primary" onClick={build}>Start review</button>
          {upcoming > 0 && <p className="muted num">{upcoming} more due in the next 7 days.</p>}
        </section>
      )}

      <section aria-labelledby="star-h" className="starred">
        <h2 id="star-h">Starred questions</h2>
        {data.starred.size === 0
          ? <p className="muted">Star any question while practising (☆ or the S key) to collect it here.</p>
          : <>
              <p className="muted num">{data.starred.size} starred. They stay here until you unstar them.</p>
              <button type="button" onClick={() => onStart({ mode: 'review', label: 'Starred', part: null,
                ids: data.bank.questions.filter(q => data.starred.has(q.id)).map(q => q.id) })}>Practise starred questions</button>
            </>}
      </section>

      <details className="method">
        <summary>How scheduling works</summary>
        <p>First interval: right and very sure {REVIEW.initialDays.correct.very} days; right and somewhat sure {REVIEW.initialDays.correct.somewhat};
          right but guessing {REVIEW.initialDays.correct.guess}; wrong {REVIEW.initialDays.incorrect.somewhat} day (wrong while very sure: due again immediately).
          Each later success multiplies the interval by {REVIEW.growth.join(', then ')}, up to {REVIEW.maxDays} days; a miss resets it to {REVIEW.resetDays} day.
          These are starting defaults to tune, not a validated algorithm. Questions you skip are not treated as wrong.</p>
      </details>
    </main>
  )
}
