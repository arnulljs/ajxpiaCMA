// App shell: loads the bank and the candidate's history, routes between experiences, records every answer.
import { useEffect, useMemo, useState } from 'react'
import type { Bank } from './domain/schema.ts'
import { loadBank } from './domain/loadBank.ts'
import type { ItemState, Mode, Session } from './engine/session.ts'
import { newSession } from './engine/session.ts'
import type { Attempt } from './engine/store.ts'
import { addAttempt, putAttempt, allAttempts, allExams, allReviews, getMeta, getSession, saveReview, saveSession, setMeta } from './engine/store.ts'
import type { ReviewRecord } from './engine/review.ts'
import { replay, schedule } from './engine/review.ts'
import type { Confidence } from './engine/session.ts'
import type { ExamAttempt } from './engine/exam.ts'
import type { History } from './engine/select.ts'
import { Home } from './ui/Home.tsx'
import { Practice } from './ui/Practice.tsx'
import { Setup } from './ui/Setup.tsx'
import { ReviewPage } from './ui/ReviewPage.tsx'
import { ExamPage } from './ui/ExamPage.tsx'
import { Progress } from './ui/Progress.tsx'
import { BankPage } from './ui/BankPage.tsx'
import './App.css'

export type Route = '' | 'session' | 'focus' | 'gym' | 'review' | 'exam' | 'progress' | 'bank'
const MODES: Mode[] = ['dropin', 'focus', 'gym', 'review']
const NAV: [Route, string][] = [['', 'Practice'], ['focus', 'Focus'], ['gym', 'Calculations'], ['review', 'Review'], ['exam', 'Exam'], ['progress', 'Progress'], ['bank', 'Bank']]

export interface Data {
  bank: Bank
  attempts: Attempt[]
  reviews: Map<string, ReviewRecord>
  exams: ExamAttempt[]
  history: History
  starred: Set<string>
  toggleStar: (id: string) => void
}

export interface StartOpts { mode: Mode; label: string; part: 1 | 2 | null; ids: string[]; limitMinutes?: number | null; transferFor?: Record<string, string> }

export function historyOf(attempts: Attempt[], exams: ExamAttempt[]): History {
  const seen = new Set<string>()
  const last = new Map<string, Attempt>()
  for (const a of [...attempts].sort((x, y) => x.at - y.at)) { seen.add(a.questionId); last.set(a.questionId, a) }
  for (const x of exams) for (const id of [...x.mcq.ids, ...(x.cbq.startedAt ? x.cbq.ids : [])]) seen.add(id)
  return { seen, lastWrong: new Set([...last].filter(([, a]) => !a.correct && a.answer.kind !== 'essay').map(([id]) => id)) }
}

export function App() {
  const [bank, setBank] = useState<Bank | null>(null)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [reviews, setReviews] = useState<Map<string, ReviewRecord>>(new Map())
  const [exams, setExams] = useState<ExamAttempt[]>([])
  const [active, setActive] = useState<Partial<Record<Mode, Session>>>({})
  const [running, setRunning] = useState<Mode | null>(null)
  const [route, setRoute] = useState<Route>((location.hash.replace(/^#\/?/, '') as Route) || '')
  const [error, setError] = useState<string | null>(null)
  const [seed, setSeed] = useState<{ sections: string[] } | null>(null)
  const [starred, setStarred] = useState<Set<string>>(new Set())

  useEffect(() => {
    (async () => {
      const b = await loadBank()
      const ids = new Set(b.questions.map(q => q.id))
      const [att, rev, ex, st] = await Promise.all([allAttempts(), allReviews(), allExams(), getMeta<string[]>('starred')])
      setStarred(new Set((st ?? []).filter(id => ids.has(id))))
      const act: Partial<Record<Mode, Session>> = {}
      for (const m of MODES) {
        const id = await getMeta<string>(`active.${m}`)
        const s = id ? await getSession(id) : undefined
        // Keep only sessions that match the current format and whose questions still exist in the bank.
        if (s && s.label !== undefined && !s.finishedAt && s.questionIds.every(q => ids.has(q))) act[m] = s
      }
      setBank(b); setAttempts(att); setReviews(new Map(rev.map(r => [r.questionId, r]))); setExams(ex); setActive(act)
      if (ex.some(x => x.status === 'in-progress')) go('exam') // a strict attempt resumes immediately
    })().catch(e => setError(String(e?.message ?? e)))
  }, [])

  useEffect(() => {
    const onHash = () => setRoute((location.hash.replace(/^#\/?/, '') as Route) || '')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = (r: Route) => { location.hash = r ? `/${r}` : ''; setRoute(r); window.scrollTo({ top: 0 }) }

  const history = useMemo(() => historyOf(attempts, exams), [attempts, exams])

  if (error) return <main className="shell"><p role="alert" className="error">{error}</p></main>
  if (!bank) return <main className="shell"><p className="muted" aria-live="polite">Loading question bank…</p></main>
  const toggleStar = (id: string) => setStarred(s => {
    const next = new Set(s)
    if (!next.delete(id)) next.add(id)
    setMeta('starred', [...next]).catch(() => {})
    return next
  })
  const data: Data = { bank, attempts, reviews, exams, history, starred, toggleStar }

  const start = async (o: StartOpts) => {
    const s = newSession(bank, { mode: o.mode, label: o.label, part: o.part, limitMinutes: o.limitMinutes, transferFor: o.transferFor }, o.ids)
    await saveSession(s).catch(() => {})
    await setMeta(`active.${o.mode}`, s.id).catch(() => {})
    setActive(a => ({ ...a, [o.mode]: s }))
    setRunning(o.mode)
    go('session')
  }
  const resume = (m: Mode) => { setRunning(m); go('session') }

  /** Every scored answer: append to the attempt log and update that question's review schedule. */
  const record = (attempt: Attempt) => {
    setAttempts(xs => [...xs, attempt])
    addAttempt(attempt).then(id => setAttempts(xs => xs.map(a => (a === attempt ? { ...a, id } : a))), () => {})
    if (attempt.answer.kind === 'essay') return
    setReviews(m => {
      const r = schedule(m.get(attempt.questionId), attempt.questionId, attempt.correct, attempt.confidence, attempt.at)
      saveReview(r).catch(() => {})
      return new Map(m).set(r.questionId, r)
    })
  }
  /** Confidence given or changed after answering: update that attempt, then rebuild the question's schedule. */
  const reconfide = (sessionId: string, qid: string, confidence: Confidence | null) => setAttempts(xs => {
    const mine = xs.filter(a => a.questionId === qid && a.sessionId === sessionId)
    const target = mine[mine.length - 1]
    if (!target) return xs
    const updated = { ...target, confidence }
    // ponytail: if the add hasn't returned an id yet (clicked within ms of submitting), only memory is updated
    if (updated.id !== undefined) putAttempt(updated).catch(() => {})
    const next = xs.map(a => (a === target ? updated : a))
    const r = replay(qid, next.filter(a => a.questionId === qid && a.answer.kind !== 'essay'))
    if (r) { saveReview(r).catch(() => {}); setReviews(m => new Map(m).set(qid, r)) }
    return next
  })
  const onSubmitted = (s: Session, qid: string, item: ItemState) => record({
    questionId: qid, sessionId: s.id, mode: s.mode, confidence: item.confidence, answer: item.answer,
    correct: !!item.result?.correct, firstAttempt: !history.seen.has(qid), at: Date.now(), timeMs: Math.round(item.timeMs),
  })
  const exitSession = async (s: Session) => {
    const latest = (await getSession(s.id).catch(() => undefined)) ?? s
    if (latest.finishedAt) { await setMeta(`active.${s.mode}`, null).catch(() => {}) }
    setActive(a => ({ ...a, [s.mode]: latest.finishedAt ? undefined : latest }))
    setRunning(null)
    go(s.mode === 'dropin' ? '' : s.mode)
  }

  const session = running ? active[running] : undefined
  const examRunning = exams.some(x => x.status === 'in-progress')
  const page = route === 'session' && session
    ? <Practice key={session.id} bank={bank} starred={starred} onStar={toggleStar} onReconfide={reconfide} initial={session} onSubmitted={onSubmitted} onExit={exitSession}
        onPracticeMore={sections => { exitSession(session); setSeed({ sections }); go('focus') }} />
    : route === 'focus' || route === 'gym'
      ? <Setup key={route} data={data} preset={route} seed={seed} active={active[route]} onStart={start} onResume={() => resume(route)} />
      : route === 'review' ? <ReviewPage data={data} active={active.review} onStart={start} onResume={() => resume('review')} />
      : route === 'exam' ? <ExamPage data={data} onExamsChange={setExams} onRecord={record} />
      : route === 'progress' ? <Progress data={data} />
      : route === 'bank' ? <BankPage data={data} />
      : <Home data={data} active={active.dropin} onStart={start} onResume={() => resume('dropin')} />

  return (
    <>
      {!(route === 'exam' && examRunning) && route !== 'session' && (
        <header className="topbar">
          <a className="brand" href="#" onClick={e => { e.preventDefault(); go('') }}>ajxpiaCMA</a>
          <nav aria-label="Main">
            {NAV.map(([r, label]) => (
              <a key={r} href={`#/${r}`} aria-current={route === r ? 'page' : undefined} onClick={e => { e.preventDefault(); go(r) }}>{label}</a>
            ))}
          </nav>
        </header>
      )}
      {page}
    </>
  )
}
