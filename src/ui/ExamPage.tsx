// Exam Lock-In: intro → strict timed attempt (no feedback) → results and answer review. Separate history.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Data } from '../App.tsx'
import type { Bank } from '../domain/schema.ts'
import type { Answer } from '../engine/grade.ts'
import { emptyAnswer, grade } from '../engine/grade.ts'
import type { ExamAttempt } from '../engine/exam.ts'
import { abandon, activeIds, answer, deadline, endSection, flag, moveTo, planExam, reopen, startExam, tick, visibility } from '../engine/exam.ts'
import type { Attempt } from '../engine/store.ts'
import { saveExam } from '../engine/store.ts'
import { EXAM, unconfirmedRules } from '../config/exam.ts'
import { PART_NAMES, SECTIONS, sectionById } from '../config/syllabus.ts'
import { QuestionView } from './QuestionView.tsx'
import { CaseFrame } from './CaseFrame.tsx'

interface Props { data: Data; onExamsChange: (f: (xs: ExamAttempt[]) => ExamAttempt[]) => void; onRecord: (a: Attempt) => void }

const reopened = new Set<string>() // attempts already reopened in this page load
const touched = (q: Bank['questions'][number], a: Answer) => JSON.stringify(a) !== JSON.stringify(emptyAnswer(q.interaction))
const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}
const STATUS: Record<ExamAttempt['status'], string> = {
  'in-progress': 'In progress', completed: 'Completed', 'ended-below-threshold': `Ended after MCQ (below ${EXAM.mcq.thresholdToProceed.value * 100}%)`,
  abandoned: 'Abandoned', interrupted: 'Interrupted',
}

export function ExamPage({ data, onExamsChange, onRecord }: Props) {
  const running = data.exams.find(x => x.status === 'in-progress')
  const [viewing, setViewing] = useState<string | null>(null)
  const update = (x: ExamAttempt) => onExamsChange(xs => (xs.some(y => y.id === x.id) ? xs.map(y => (y.id === x.id ? x : y)) : [...xs, x]))

  const finished = (x: ExamAttempt) => {
    // Exposure + evidence: answered questions become attempts (mode 'exam'). Unanswered are not counted as wrong.
    const byId = new Map(data.bank.questions.map(q => [q.id, q]))
    const presented = [...x.mcq.ids, ...(x.cbq.startedAt ? x.cbq.ids : [])]
    for (const id of presented) {
      const q = byId.get(id)!
      if (!touched(q, x.answers[id])) continue
      onRecord({ questionId: id, sessionId: x.id, mode: 'exam', confidence: null, answer: x.answers[id],
        correct: grade(q, x.answers[id]).correct, firstAttempt: !data.history.seen.has(id), at: x.lastSeenAt, timeMs: 0 })
    }
    setViewing(x.id)
  }

  if (running) return <Runner key={running.id} bank={data.bank} initial={running} onChange={update} onFinished={finished} />
  const shown = data.exams.find(x => x.id === viewing)
  if (shown) return <Results bank={data.bank} x={shown} onBack={() => setViewing(null)} />
  return <Intro data={data} onStart={x => { saveExam(x).catch(() => {}); update(x) }} onView={setViewing} />
}

/* ---------------- intro + history ---------------- */
function Intro({ data, onStart, onView }: { data: Data; onStart: (x: ExamAttempt) => void; onView: (id: string) => void }) {
  const [part, setPart] = useState<1 | 2>(1)
  const [publisherOnly, setPublisherOnly] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const plan = useMemo(() => planExam(data.bank, part, data.history, publisherOnly, () => 0.5), [data, part, publisherOnly])
  const open = unconfirmedRules()
  const rules: [string, string, string][] = [
    ['Multiple-choice section', `${EXAM.mcq.questions.value} questions · ${EXAM.mcq.minutes.value} minutes · ${EXAM.mcq.weight.value}% of score`, EXAM.mcq.questions.status],
    ['To reach the case section', `at least ${EXAM.mcq.thresholdToProceed.value * 100}% of multiple-choice answers correct`, EXAM.mcq.thresholdToProceed.status],
    ['Case section', `${EXAM.cbq.cases.value} case studies · ${EXAM.cbq.minutes.value} minutes · ${EXAM.cbq.weight.value}% of score`, EXAM.cbq.minutes.status],
    ['Returning to multiple choice', EXAM.navigation.returnToMcqAfterProceeding.value ? 'allowed' : 'not allowed once the case section starts', EXAM.navigation.returnToMcqAfterProceeding.status],
    ['Partial credit on case questions', EXAM.cbq.partialCredit.value ? 'yes' : 'none (all-or-nothing per question)', EXAM.cbq.partialCredit.status],
    ['Score', `estimated on 0–${EXAM.scoring.scaleMax.value}; ${EXAM.scoring.passingScore.value} to pass (IMA scaling is not published — this is a linear estimate)`, EXAM.scoring.passingScore.status],
  ]
  const STATUS_LABEL: Record<string, string> = { ima: 'IMA', 'ima-excerpt': 'IMA (excerpt)', 'third-party': 'Prep providers — unconfirmed', unverified: 'Unverified', 'app-policy': 'App policy' }

  return (
    <main className="shell exam-intro">
      <header className="masthead">
        <h1>Exam</h1>
        <p className="lede">A timed, strict simulation: no feedback, no explanations, and no pausing. Results and explanations come after you submit.</p>
      </header>

      <fieldset className="seg">
        <legend>Part</legend>
        {([1, 2] as const).map(p => (
          <label key={p} className={part === p ? 'on' : ''}>
            <input type="radio" name="xpart" checked={part === p} onChange={() => setPart(p)} /><span className="nw">Part {p}</span> <span className="muted">{PART_NAMES[p]}</span>
          </label>
        ))}
      </fieldset>

      <table className="plain rules">
        <caption>Rules used in this simulation</caption>
        <tbody>
          {rules.map(([k, v, st]) => (
            <tr key={k}><th scope="row">{k}</th><td>{v}</td><td className={`status ${st}`}>{STATUS_LABEL[st]}</td></tr>
          ))}
        </tbody>
      </table>
      {open.length > 0 && <p className="muted small">{open.length} rules are not yet confirmed against the IMA candidate handbook and may change.</p>}

      <section className="plan">
        <h2>This attempt</h2>
        <p className="num">{plan.mcqIds.length} multiple-choice questions by syllabus weight · {plan.caseIds.length} case studies.</p>
        {plan.notes.map((n, i) => <p key={i} className="shortage">{n}</p>)}
        <label className="check">
          <input type="checkbox" checked={publisherOnly} onChange={e => setPublisherOnly(e.target.checked)} />
          Only questions whose answer key comes from the publisher (fewer questions available)
        </label>
      </section>

      <section className="warning" aria-labelledby="warn-h">
        <h2 id="warn-h">Before you start</h2>
        <ul>
          <li>The clock runs continuously, including if you close the page. You can reopen within {EXAM.interruption.resumeAfterCrashMinutes.value} minutes; after that the attempt ends as interrupted.</li>
          <li>Leaving the page for more than {EXAM.interruption.hiddenSecondsBeforeFlag.value} seconds is recorded and flags the attempt.</li>
          <li>Choosing “Leave exam” ends the attempt as abandoned. It will not count as a completed exam.</li>
          <li>A browser cannot lock your computer. These rules are recorded honestly, not enforced.</li>
        </ul>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} /> I understand
        </label>
        <button type="button" className="primary" disabled={!agreed || !plan.mcqIds.length}
          onClick={() => onStart(startExam(data.bank, part, planExam(data.bank, part, data.history, publisherOnly), publisherOnly))}>
          Start Part {part} exam
        </button>
      </section>

      {data.exams.length > 0 && (
        <section aria-labelledby="hist-h">
          <h2 id="hist-h">Exam history</h2>
          <table className="plain history">
            <thead><tr><th>Date</th><th>Part</th><th>Result</th><th className="r">Estimate</th></tr></thead>
            <tbody>
              {[...data.exams].sort((a, b) => b.mcq.startedAt - a.mcq.startedAt).map(x => (
                <tr key={x.id}>
                  <td><button type="button" className="link-strong" onClick={() => onView(x.id)}>{new Date(x.mcq.startedAt).toLocaleString()}</button></td>
                  <td>Part {x.part}</td>
                  <td>{STATUS[x.status]}{x.validity !== 'valid' && <span className={`tag ${x.validity === 'invalid' ? 'warn' : ''}`}>{x.validity === 'invalid' ? 'not valid' : 'flagged'}</span>}</td>
                  <td className="r num">{x.score && x.validity !== 'invalid' ? x.score.scaledEstimate : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  )
}

/* ---------------- strict runner ---------------- */
function Runner({ bank, initial, onChange, onFinished }: { bank: Bank; initial: ExamAttempt; onChange: (x: ExamAttempt) => void; onFinished: (x: ExamAttempt) => void }) {
  const [x, setX] = useState<ExamAttempt>(() => {
    if (reopened.has(initial.id)) return tick(bank, initial)
    reopened.add(initial.id)
    return initial.events.length === 1 && Date.now() - initial.lastSeenAt < 5000 ? initial : reopen(bank, initial)
  })
  const [now, setNow] = useState(Date.now())
  const [confirm, setConfirm] = useState<'end' | 'leave' | null>(null)
  const [showNav, setShowNav] = useState(false)
  const byId = useRef(new Map(bank.questions.map(q => [q.id, q]))).current
  const lastSaved = useRef(0)

  // Persist: immediately on meaningful change, otherwise a heartbeat every 5 s (lastSeenAt detects closed pages).
  useEffect(() => {
    const t = Date.now()
    if (t - lastSaved.current > 5000 || x.status !== 'in-progress') { lastSaved.current = t; saveExam(x).catch(() => {}) }
    onChange(x)
    if (x.status !== 'in-progress') onFinished(x)
  }, [x]) // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (next: ExamAttempt) => { lastSaved.current = 0; setX(next) }

  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); setX(v => tick(bank, v)) }, 1000)
    const onVis = () => setX(v => visibility(v, document.hidden))
    const onUnload = (e: BeforeUnloadEvent) => { saveExam(x).catch(() => {}); e.preventDefault() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('beforeunload', onUnload)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('beforeunload', onUnload) }
  }) // re-bound each render so the unload save has the latest state

  if (x.status !== 'in-progress' || x.section === 'done') return <main className="shell"><p className="muted">Scoring…</p></main>

  const ids = activeIds(x)
  const idx = x.position[x.section]
  const qid = ids[idx]
  const q = byId.get(qid)!
  const left = (deadline(x) ?? now) - now
  const answered = ids.filter(id => touched(byId.get(id)!, x.answers[id])).length
  const flagged = ids.filter(id => x.flags[id]).length
  const kase = x.section === 'cbq' ? bank.cases.find(c => c.id === q.caseId) : undefined
  const caseNo = kase ? x.cbq.caseIds.indexOf(kase.id) : -1

  const view = <QuestionView bank={bank} q={q} answer={x.answers[qid]} result={null} exam inCase={!!kase}
    onAnswer={a => commit(answer(x, qid, a))} />

  return (
    <div className={`exam-run ${kase ? 'with-case' : ''}`}>
      <header className="exam-bar">
        <span className="exam-title">Part {x.part} · {x.section === 'mcq' ? 'Multiple choice' : `Case study ${caseNo + 1} of ${x.cbq.caseIds.length}`}</span>
        <span className="num">Question {idx + 1} of {ids.length}</span>
        <span className={`num countdown ${left < 5 * 60_000 ? 'low' : ''}`} role="timer" aria-label="Time remaining in section">{clock(left)}</span>
        <button type="button" className={`link flag ${x.flags[qid] ? 'on' : ''}`} aria-pressed={!!x.flags[qid]} onClick={() => commit(flag(x, qid))}>
          {x.flags[qid] ? '⚑ Flagged' : '⚐ Flag'}
        </button>
        <button type="button" className="link" onClick={() => setShowNav(v => !v)} aria-expanded={showNav}>Overview</button>
      </header>
      {x.validity !== 'valid' && <p className="exam-flag">This attempt is flagged: {x.notes.at(-1)}</p>}

      {showNav && (
        <nav className="exam-overview" aria-label="All questions in this section">
          <p className="muted num">{answered} answered · {ids.length - answered} unanswered · {flagged} flagged</p>
          <ol className="nav-grid">
            {ids.map((id, i) => (
              <li key={id}><button type="button" onClick={() => { commit(moveTo(x, i)); setShowNav(false) }}
                className={`${touched(byId.get(id)!, x.answers[id]) ? 'done' : ''} ${i === idx ? 'current' : ''} ${x.flags[id] ? 'flagged' : ''}`}
                aria-label={`Question ${i + 1}${touched(byId.get(id)!, x.answers[id]) ? ', answered' : ', unanswered'}${x.flags[id] ? ', flagged' : ''}`}>{i + 1}</button></li>
            ))}
          </ol>
        </nav>
      )}

      <div key={kase ? kase.id : qid} className="q-enter">
        {kase ? (
          <CaseFrame kase={kase} currentId={qid} onJump={id => commit(moveTo(x, ids.indexOf(id)))}
            childStatus={kase.childIds.map(id => ({ id, answered: touched(byId.get(id)!, x.answers[id]), correct: null, flagged: !!x.flags[id] }))}>
            <div key={qid}>{view}</div>
          </CaseFrame>
        ) : view}
      </div>

      <nav className="q-nav" aria-label="Question navigation">
        <button type="button" onClick={() => commit(moveTo(x, idx - 1))} disabled={idx === 0}>← Previous</button>
        <button type="button" className="link danger" onClick={() => setConfirm('leave')}>Leave exam</button>
        {idx < ids.length - 1
          ? <button type="button" onClick={() => commit(moveTo(x, idx + 1))}>Next →</button>
          : <button type="button" className="primary" onClick={() => setConfirm('end')}>{x.section === 'mcq' ? 'Finish multiple choice' : 'Submit exam'}</button>}
      </nav>
      {idx < ids.length - 1 && <p className="end-section"><button type="button" className="link" onClick={() => setConfirm('end')}>{x.section === 'mcq' ? 'Finish multiple-choice section…' : 'Submit exam…'}</button></p>}

      {confirm && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-h">
          <div className="modal-box">
            {confirm === 'end' ? <>
              <h2 id="confirm-h">{x.section === 'mcq' ? 'Finish the multiple-choice section?' : 'Submit the exam?'}</h2>
              <p className="num">{ids.length - answered} unanswered · {flagged} flagged.</p>
              {x.section === 'mcq' && <p>You cannot return to these questions. The case section starts only if at least {EXAM.mcq.thresholdToProceed.value * 100}% are correct.</p>}
              <div className="actions">
                <button type="button" className="primary" onClick={() => { setConfirm(null); commit(endSection(bank, x)) }}>{x.section === 'mcq' ? 'Finish section' : 'Submit exam'}</button>
                <button type="button" onClick={() => setConfirm(null)}>Keep working</button>
              </div>
            </> : <>
              <h2 id="confirm-h">Leave the exam?</h2>
              <p>The attempt ends as abandoned and will not count as a completed exam. Your answers are kept for review.</p>
              <div className="actions">
                <button type="button" className="primary danger" onClick={() => { setConfirm(null); commit(abandon(bank, x)) }}>Leave and abandon</button>
                <button type="button" onClick={() => setConfirm(null)}>Stay</button>
              </div>
            </>}
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- results + answer review ---------------- */
function Results({ bank, x, onBack }: { bank: Bank; x: ExamAttempt; onBack: () => void }) {
  const [reviewAt, setReviewAt] = useState<number | null>(null)
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const ids = [...x.mcq.ids, ...(x.cbq.startedAt ? x.cbq.ids : [])]
  const s = x.score
  const pct = (v: number) => `${Math.round(v * 100)}%`

  if (reviewAt !== null) {
    const id = ids[reviewAt], q = byId.get(id)!, a = x.answers[id]
    const kase = q.caseId && x.cbq.ids.includes(id) ? bank.cases.find(c => c.id === q.caseId) : undefined
    const view = <QuestionView bank={bank} q={q} answer={a} result={grade(q, a)} onAnswer={() => {}} inCase={!!kase} />
    return (
      <div className={`practice ${kase ? 'with-case' : ''}`}>
        <div className="practice-bar">
          <button type="button" className="link" onClick={() => setReviewAt(null)}>← Results</button>
          <span className="count num">Exam review · question {reviewAt + 1} of {ids.length}</span>
          {!touched(q, a) && <span className="tag">Not answered</span>}
        </div>
        <div key={id} className="q-enter">
          {kase ? <CaseFrame kase={kase} currentId={id} onJump={j => setReviewAt(ids.indexOf(j))}
            childStatus={kase.childIds.map(c => ({ id: c, answered: touched(byId.get(c)!, x.answers[c]), correct: grade(byId.get(c)!, x.answers[c]).correct, flagged: !!x.flags[c] }))}>{view}</CaseFrame> : view}
        </div>
        <nav className="q-nav">
          <button type="button" onClick={() => setReviewAt(reviewAt - 1)} disabled={reviewAt === 0}>← Previous</button>
          <button type="button" onClick={() => setReviewAt(reviewAt + 1)} disabled={reviewAt === ids.length - 1}>Next →</button>
        </nav>
      </div>
    )
  }

  return (
    <main className="shell results">
      <button type="button" className="link" onClick={onBack}>← Exam</button>
      <header className="masthead">
        <p className="kicker">Part {x.part} exam · {new Date(x.mcq.startedAt).toLocaleString()}</p>
        <h1>{STATUS[x.status]}</h1>
        {s && x.validity !== 'invalid' && (
          <p className="score-line num"><span className="big">{s.scaledEstimate}</span> <span className="muted">/ {EXAM.scoring.scaleMax.value} estimated ·
            {s.passEstimate ? ' at or above' : ' below'} the {EXAM.scoring.passingScore.value} passing line</span></p>
        )}
        {x.validity === 'invalid' && <p className="exam-flag">This attempt is not valid and is excluded from exam results.</p>}
        {x.validity === 'flagged' && <p className="exam-flag">This attempt was flagged: it counts, but the conditions were not clean.</p>}
      </header>

      {s && (
        <table className="plain">
          <tbody>
            <tr><th scope="row">Multiple choice ({EXAM.mcq.weight.value}%)</th><td className="r num">{s.mcq.correct} / {s.mcq.total}</td><td className="r num">{pct(s.mcq.pct)}</td></tr>
            <tr><th scope="row">Case studies ({EXAM.cbq.weight.value}%)</th>
              <td className="r num">{s.cbq ? `${s.cbq.correct} / ${s.cbq.total}` : '—'}</td>
              <td className="r num">{s.cbq ? pct(s.cbq.pct) : x.cbq.ids.length ? `not reached (< ${EXAM.mcq.thresholdToProceed.value * 100}%)` : 'none'}</td></tr>
            <tr className="total"><th scope="row">Weighted</th><td /><td className="r num">{s.weighted.toFixed(1)}%</td></tr>
          </tbody>
        </table>
      )}
      <p className="muted small">The score is a linear estimate: {EXAM.mcq.weight.value}% × multiple-choice accuracy + {EXAM.cbq.weight.value}% × case accuracy, scaled to {EXAM.scoring.scaleMax.value}. IMA’s actual scaling is not published.</p>

      {s && Object.keys(s.bySection).length > 0 && (
        <section>
          <h2>By section</h2>
          <table className="plain">
            <thead><tr><th>Section</th><th className="r">Weight</th><th className="r">Correct</th></tr></thead>
            <tbody>
              {SECTIONS.filter(sec => s.bySection[sec.id]).map(sec => (
                <tr key={sec.id}><th scope="row"><span className="code">{sec.id}</span> {sectionById.get(sec.id)?.name}</th>
                  <td className="r num">{sec.weight}%</td><td className="r num">{s.bySection[sec.id].correct} / {s.bySection[sec.id].total}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {x.notes.length > 0 && <section><h2>Notes</h2><ul>{x.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></section>}

      <section>
        <h2>Review your answers</h2>
        <p className="muted">Every question with your answer, the correct answer and the explanation.</p>
        <ol className="nav-grid wide">
          {ids.map((id, i) => {
            const q = byId.get(id)!, a = x.answers[id]
            const st = !touched(q, a) ? 'unanswered' : grade(q, a).correct ? 'ok' : 'bad'
            return <li key={id}><button type="button" className={st} onClick={() => setReviewAt(i)}
              aria-label={`Question ${i + 1}, ${st === 'ok' ? 'correct' : st === 'bad' ? 'incorrect' : 'not answered'}`}>{i + 1}</button></li>
          })}
        </ol>
      </section>
    </main>
  )
}
