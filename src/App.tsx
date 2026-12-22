// Phase 2 shell: proves the real bank loads and validates in the browser. Practice UI arrives in Phase 3.
import { useEffect, useState } from 'react'
import type { Bank } from './domain/schema.ts'
import { loadBank } from './domain/loadBank.ts'
import { PART_NAMES, SECTIONS } from './config/syllabus.ts'
import './App.css'

export function App() {
  const [bank, setBank] = useState<Bank | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { loadBank().then(setBank, e => setError(String(e.message ?? e))) }, [])

  if (error) return <main className="shell"><p role="alert" className="error">{error}</p></main>
  if (!bank) return <main className="shell"><p className="muted" aria-live="polite">Loading question bank…</p></main>

  const ready = bank.questions.filter(q => q.status === 'ready')
  return (
    <main className="shell">
      <header className="masthead">
        <p className="kicker">ajxpiaCMA</p>
        <h1>Question bank</h1>
        <p className="muted">
          {ready.length} ready · {bank.questions.filter(q => q.status === 'needs-review').length} need review ·{' '}
          {bank.questions.filter(q => q.status === 'practice-only').length} practice-only · {bank.cases.length} cases
        </p>
      </header>
      {([1, 2] as const).map(part => (
        <section key={part} aria-labelledby={`p${part}`}>
          <h2 id={`p${part}`}><span className="part-no">Part {part}</span> {PART_NAMES[part]}</h2>
          <table>
            <thead><tr><th>Section</th><th className="r">Weight</th><th className="r">Ready</th><th className="r">Publisher key</th></tr></thead>
            <tbody>
              {SECTIONS.filter(s => s.part === part).map(s => {
                const qs = ready.filter(q => q.section === s.id)
                return (
                  <tr key={s.id}>
                    <td><span className="code">{s.id}</span> {s.name}</td>
                    <td className="r">{s.weight}%</td>
                    <td className="r">{qs.length}</td>
                    <td className="r">{qs.filter(q => q.provenance.answerKey === 'publisher').length}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  )
}
