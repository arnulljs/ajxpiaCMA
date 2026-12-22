// Practice runner for drop-in, focus, calculation-gym and review sessions. Every change is saved, so the
// candidate resumes exactly where they left off. Feedback appears after each submitted answer.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Bank } from '../domain/schema.ts'
import type { Answer } from '../engine/grade.ts'
import type { Confidence, ItemState, Session } from '../engine/session.ts'
import { addTime, finish, goTo, progress, setAnswer, setConfidence, submit, toggleFlag } from '../engine/session.ts'
import { saveSession } from '../engine/store.ts'
import { QuestionView } from './QuestionView.tsx'
import { CaseFrame } from './CaseFrame.tsx'
import { SessionSummary } from './SessionSummary.tsx'

interface Props {
  bank: Bank
  initial: Session
  onSubmitted: (s: Session, questionId: string, item: ItemState) => void
  onExit: (s: Session) => void
  onPracticeMore: (sections: string[]) => void
  starred: Set<string>
  onStar: (id: string) => void
  onReconfide: (sessionId: string, questionId: string, c: Confidence | null) => void
}

const mmss = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

export function Practice({ bank, initial, onSubmitted, onExit, onPracticeMore, starred, onStar, onReconfide }: Props) {
  const [s, setS] = useState(initial)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showTimer, setShowTimer] = useState(false)
  const byId = useRef(new Map(bank.questions.map(q => [q.id, q]))).current
  const qid = s.questionIds[s.index]
  const q = byId.get(qid)!
  const item = s.items[qid]

  useEffect(() => { saveSession(s).then(() => setSaveError(null), e => setSaveError(String(e?.message ?? e))) }, [s])

  // Active time on the current question: counts only while the page is visible.
  const shownAt = useRef(performance.now())
  const [now, setNow] = useState(Date.now())
  const flush = useCallback(() => {
    const t = performance.now(), ms = t - shownAt.current
    shownAt.current = t
    if (ms > 0 && !document.hidden) setS(x => addTime(x, x.questionIds[x.index], ms))
  }, [])
  useEffect(() => {
    shownAt.current = performance.now()
    const onVis = () => { if (document.hidden) flush(); else shownAt.current = performance.now() }
    document.addEventListener('visibilitychange', onVis)
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t) }
  }, [flush, qid])

  // Time limit (focus sessions): when it runs out, the session ends and unanswered questions stay unanswered.
  useEffect(() => { if (s.deadline && now >= s.deadline && !s.finishedAt) { flush(); setS(x => finish(x)) } }, [now, s.deadline, s.finishedAt, flush])

  const go = (i: number) => { flush(); setS(x => goTo(x, i)); window.scrollTo({ top: 0 }) }
  const goId = (id: string) => go(s.questionIds.indexOf(id))
  const onAnswer = (a: Answer) => setS(x => setAnswer(x, qid, a))
  const onSubmit = () => {
    const t = performance.now()
    const withTime = document.hidden ? s : addTime(s, qid, t - shownAt.current)
    shownAt.current = t
    const next = submit(withTime, q)
    setS(next)
    onSubmitted(next, qid, next.items[qid])
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)
      const choiceInput = t instanceof HTMLInputElement && (t.type === 'radio' || t.type === 'checkbox')
      if (s.finishedAt || e.ctrlKey || e.metaKey || e.altKey || (typing && !choiceInput)) return
      const it = q.interaction
      const k = e.key.toUpperCase()
      if (it.kind === 'single' && !item.result && /^[A-J]$/.test(k) && k.charCodeAt(0) - 65 < it.choices.length) {
        onAnswer({ kind: 'single', choice: k.charCodeAt(0) - 65 })
      } else if (e.key === 'ArrowRight' && !typing) go(s.index + 1)
      else if (e.key === 'ArrowLeft' && !typing) go(s.index - 1)
      else if (k === 'F') setS(x => toggleFlag(x, qid))
      else if (k === 'S') onStar(qid)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (s.finishedAt) {
    return <SessionSummary bank={bank} session={s} onReview={i => setS(x => ({ ...goTo(x, i), finishedAt: null, deadline: null }))}
      onDone={() => onExit(s)} onPracticeMore={onPracticeMore} />
  }

  const p = progress(s)
  const liveMs = item.timeMs + (item.result || document.hidden ? 0 : performance.now() - shownAt.current)
  const kase = q.caseId ? bank.cases.find(c => c.id === q.caseId) : undefined
  const caseIds = kase ? kase.childIds.filter(id => s.items[id]) : []

  const view = (
    <QuestionView bank={bank} q={q} answer={item.answer} result={item.result} onAnswer={onAnswer} onSubmit={onSubmit}
      inCase={!!kase} confidence={item.confidence} onConfidence={(c: Confidence | null) => { setS(x => setConfidence(x, qid, c)); if (item.result) onReconfide(s.id, qid, c) }}
      transferFor={s.transferFor[qid] ?? null} />
  )

  return (
    <div className={`practice ${kase ? 'with-case' : ''}`}>
      <div className="practice-bar">
        <button type="button" className="link" onClick={() => { flush(); onExit(s) }}>← Leave</button>
        <span className="count num">
          <span className="session-label">{s.label}</span> Question {s.index + 1} <span className="muted">of {p.total}</span>
        </span>
        <span className="score num muted">{p.scored ? `${p.correct} / ${p.scored} correct` : 'No answers yet'}</span>
        {s.deadline
          ? <span className={`num countdown ${s.deadline - now < 60_000 ? 'low' : ''}`} role="timer" aria-label="Time remaining">{mmss(s.deadline - now)} left</span>
          : <button type="button" className="link" aria-pressed={showTimer} onClick={() => setShowTimer(v => !v)}>
              {showTimer ? <span className="num">{mmss(liveMs)}</span> : 'Timer'}
            </button>}
        <button type="button" className={`link star ${starred.has(qid) ? 'on' : ''}`} aria-pressed={starred.has(qid)} title="Star to review later (S)"
          onClick={() => onStar(qid)}>{starred.has(qid) ? '★ Starred' : '☆ Star'}</button>
        <button type="button" className={`link flag ${item.flagged ? 'on' : ''}`} aria-pressed={item.flagged}
          onClick={() => setS(x => toggleFlag(x, qid))}>{item.flagged ? '⚑ Flagged' : '⚐ Flag'}</button>
      </div>
      <div className="progress" role="progressbar" aria-label="Answered" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.submitted}>
        <span style={{ transform: `scaleX(${p.total ? p.submitted / p.total : 0})` }} />
      </div>
      {saveError && <p role="alert" className="error">Progress is not being saved: {saveError}</p>}

      <div key={kase ? kase.id : qid} className="q-enter">
        {kase ? (
          <CaseFrame kase={kase} currentId={qid} onJump={goId}
            childStatus={caseIds.map(id => ({ id, answered: !!s.items[id].result, correct: s.items[id].result && s.items[id].answer.kind !== 'essay' ? s.items[id].result!.correct : null, flagged: s.items[id].flagged }))}
            footer={caseIds.every(id => s.items[id].result) && caseIds.length > 1 ? <CaseReview ids={caseIds} items={s.items} onJump={goId} /> : null}>
            <div key={qid} className="q-enter">{view}</div>
          </CaseFrame>
        ) : view}
      </div>

      <nav className="q-nav" aria-label="Question navigation">
        <button type="button" onClick={() => go(s.index - 1)} disabled={s.index === 0}>← Previous</button>
        {s.mode !== 'dropin' && (
          <button type="button" className="link" onClick={() => { flush(); setS(x => finish(x)) }}>Finish session</button>
        )}
        <button type="button" className={item.result ? 'primary' : ''} onClick={() => go(s.index + 1)} disabled={s.index === p.total - 1}>
          {item.result ? 'Next question →' : 'Skip →'}
        </button>
      </nav>
      {s.mode !== 'dropin' && s.index === p.total - 1 && item.result && (
        <p className="end-hint">That was the last question. <button type="button" className="primary" onClick={() => setS(x => finish(x))}>See session review</button></p>
      )}

      <details className="navigator">
        <summary>All questions <span className="muted">· {p.submitted} answered · {p.flagged} flagged</span></summary>
        <ol className="nav-grid">
          {s.questionIds.map((id, i) => {
            const st = s.items[id]
            const state = st.result ? (st.answer.kind === 'essay' ? 'done' : st.result.correct ? 'ok' : 'bad') : ''
            const label = `Question ${i + 1}${st.result ? (state === 'ok' ? ', correct' : state === 'bad' ? ', incorrect' : ', done') : ', unanswered'}${st.flagged ? ', flagged' : ''}`
            return (
              <li key={id}>
                <button type="button" className={`${state} ${i === s.index ? 'current' : ''} ${st.flagged ? 'flagged' : ''}`}
                  aria-label={label} aria-current={i === s.index ? 'step' : undefined} onClick={() => go(i)}>{i + 1}</button>
              </li>
            )
          })}
        </ol>
      </details>
    </div>
  )
}

function CaseReview({ ids, items, onJump }: { ids: string[]; items: Session['items']; onJump: (id: string) => void }) {
  const scored = ids.filter(id => items[id].answer.kind !== 'essay')
  const right = scored.filter(id => items[id].result?.correct).length
  return (
    <section className="case-review" aria-label="Case review">
      <h3>Case review</h3>
      <p className="num">{right} of {scored.length} questions fully correct.</p>
      <ol>
        {ids.map((id, i) => {
          const r = items[id].result!
          return (
            <li key={id}>
              <button type="button" className="link" onClick={() => onJump(id)}>Question {i + 1}</button>{' '}
              {items[id].answer.kind === 'essay' ? <span className="muted">model answer shown</span>
                : r.correct ? <span className="mark ok">✓ correct</span>
                : <span className="mark bad">✗ {r.parts.total > 1 ? `${r.parts.right} of ${r.parts.total} parts` : 'incorrect'}</span>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
