// Drop-in practice: answer at your own pace; every change is saved so you resume exactly where you left off.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Bank } from '../domain/schema.ts'
import type { Answer } from '../engine/grade.ts'
import type { Session } from '../engine/session.ts'
import { addTime, goTo, progress, setAnswer, submit, toggleFlag } from '../engine/session.ts'
import { addAttempt, saveSession } from '../engine/store.ts'
import { QuestionView } from './QuestionView.tsx'

interface Props { bank: Bank; initial: Session; seen: Set<string>; onExit: () => void }

export function Practice({ bank, initial, seen, onExit }: Props) {
  const [s, setS] = useState(initial)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [showTimer, setShowTimer] = useState(false)
  const byId = useRef(new Map(bank.questions.map(q => [q.id, q]))).current
  const qid = s.questionIds[s.index]
  const q = byId.get(qid)!
  const item = s.items[qid]

  // Persist every state change. A failed save is shown, never swallowed.
  useEffect(() => { saveSession(s).then(() => setSaveError(null), e => setSaveError(String(e?.message ?? e))) }, [s])

  // Active time on the current question: counts only while the page is visible and the question is open.
  const shownAt = useRef(performance.now())
  const [, tick] = useState(0)
  const flush = useCallback(() => {
    const now = performance.now(), ms = now - shownAt.current
    shownAt.current = now
    if (ms > 0 && !document.hidden) setS(x => addTime(x, x.questionIds[x.index], ms))
  }, [])
  useEffect(() => {
    shownAt.current = performance.now()
    const onVis = () => { if (document.hidden) flush(); else shownAt.current = performance.now() }
    document.addEventListener('visibilitychange', onVis)
    const t = setInterval(() => tick(n => n + 1), 1000)
    return () => { document.removeEventListener('visibilitychange', onVis); clearInterval(t) }
  }, [flush, qid])

  const go = (i: number) => { flush(); setS(x => goTo(x, i)); window.scrollTo({ top: 0 }) }
  const onAnswer = (a: Answer) => setS(x => setAnswer(x, qid, a))
  const onSubmit = () => {
    // Computed outside a state updater: updaters must stay pure (React may run them twice).
    const now = performance.now()
    const withTime = document.hidden ? s : addTime(s, qid, now - shownAt.current)
    shownAt.current = now
    const next = submit(withTime, q)
    const st = next.items[qid]
    setS(next)
    addAttempt({
      questionId: qid, sessionId: s.id, mode: s.mode, answer: st.answer, correct: st.result!.correct,
      firstAttempt: !seen.has(qid), at: Date.now(), timeMs: Math.round(st.timeMs),
    }).catch(e => setSaveError(String(e?.message ?? e)))
    seen.add(qid)
  }

  // Keyboard: A–J choose (single choice), ←/→ move, F flag. Ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)
      const choiceInput = t instanceof HTMLInputElement && (t.type === 'radio' || t.type === 'checkbox')
      if (e.ctrlKey || e.metaKey || e.altKey || (typing && !choiceInput)) return
      const it = q.interaction
      const k = e.key.toUpperCase()
      if (it.kind === 'single' && !item.result && /^[A-J]$/.test(k) && k.charCodeAt(0) - 65 < it.choices.length) {
        onAnswer({ kind: 'single', choice: k.charCodeAt(0) - 65 })
      } else if (e.key === 'ArrowRight' && !typing) go(s.index + 1)
      else if (e.key === 'ArrowLeft' && !typing) go(s.index - 1)
      else if (k === 'F') setS(x => toggleFlag(x, qid))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const p = progress(s)
  const liveMs = item.timeMs + (item.result || document.hidden ? 0 : performance.now() - shownAt.current)
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

  return (
    <div className="practice">
      <div className="practice-bar">
        <button type="button" className="link" onClick={() => { flush(); onExit() }}>← Leave</button>
        <span className="count num">Question {s.index + 1} <span className="muted">of {p.total}</span></span>
        <span className="score num muted">{p.scored ? `${p.correct} / ${p.scored} correct` : 'No answers yet'}</span>
        <button type="button" className="link" aria-pressed={showTimer} onClick={() => setShowTimer(v => !v)}>
          {showTimer ? <span className="num">{mmss(liveMs)}</span> : 'Timer'}
        </button>
        <button type="button" className={`link flag ${item.flagged ? 'on' : ''}`} aria-pressed={item.flagged}
          onClick={() => setS(x => toggleFlag(x, qid))}>{item.flagged ? '⚑ Flagged' : '⚐ Flag'}</button>
      </div>
      <div className="progress" role="progressbar" aria-label="Answered" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.submitted}>
        <span style={{ transform: `scaleX(${p.total ? p.submitted / p.total : 0})` }} />
      </div>
      {saveError && <p role="alert" className="error">Progress is not being saved: {saveError}</p>}

      <div key={qid} className="q-enter">
        <QuestionView bank={bank} q={q} answer={item.answer} result={item.result} onAnswer={onAnswer} onSubmit={onSubmit} />
      </div>

      <nav className="q-nav" aria-label="Question navigation">
        <button type="button" onClick={() => go(s.index - 1)} disabled={s.index === 0}>← Previous</button>
        <button type="button" className={item.result ? 'primary' : ''} onClick={() => go(s.index + 1)} disabled={s.index === p.total - 1}>
          {item.result ? 'Next question →' : 'Skip →'}
        </button>
      </nav>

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
