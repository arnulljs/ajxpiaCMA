import { useEffect, useState } from 'react'
import type { Bank } from './domain/schema.ts'
import { loadBank } from './domain/loadBank.ts'
import type { Scope, Session } from './engine/session.ts'
import { buildPool, newSession } from './engine/session.ts'
import { allAttempts, getMeta, getSession, saveSession, setMeta } from './engine/store.ts'
import { Home } from './ui/Home.tsx'
import { Practice } from './ui/Practice.tsx'
import { BankOverview } from './ui/BankOverview.tsx'
import './App.css'

type View = 'home' | 'practice' | 'bank'
const CURRENT = 'dropin.current'

export function App() {
  const [bank, setBank] = useState<Bank | null>(null)
  const [seen, setSeen] = useState<Set<string>>(new Set())
  const [current, setCurrent] = useState<Session | null>(null)
  const [view, setView] = useState<View>('home')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([loadBank(), allAttempts(), getMeta<string>(CURRENT).then(id => (id ? getSession(id) : undefined))])
      .then(([b, attempts, s]) => {
        setBank(b)
        setSeen(new Set(attempts.map(a => a.questionId)))
        // Drop a saved session whose questions no longer exist in the bank (e.g. after a re-import).
        const ids = new Set(b.questions.map(q => q.id))
        setCurrent(s && s.questionIds.every(id => ids.has(id)) ? s : null)
      })
      .catch(e => setError(String(e?.message ?? e)))
  }, [])

  // Back/forward between home and practice.
  useEffect(() => {
    const onHash = () => setView((location.hash.slice(1) as View) || 'home')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const show = (v: View) => { location.hash = v === 'home' ? '' : v; setView(v) }

  if (error) return <main className="shell"><p role="alert" className="error">{error}</p></main>
  if (!bank) return <main className="shell"><p className="muted" aria-live="polite">Loading question bank…</p></main>

  const start = async (scope: Scope) => {
    const s = newSession(bank, scope, buildPool(bank, scope, seen))
    await saveSession(s).catch(() => {}) // a save failure is surfaced inside Practice on the next change
    await setMeta(CURRENT, s.id).catch(() => {})
    setCurrent(s)
    show('practice')
  }
  const exit = async () => {
    if (current) setCurrent((await getSession(current.id).catch(() => undefined)) ?? current)
    show('home')
  }

  if (view === 'practice' && current) return <Practice key={current.id} bank={bank} initial={current} seen={seen} onExit={exit} />
  if (view === 'bank') return <BankOverview bank={bank} onBack={() => show('home')} />
  return <Home bank={bank} seen={seen} current={current} onResume={() => show('practice')} onStart={start} onBank={() => show('bank')} />
}
