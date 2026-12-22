import type { Bank } from '../domain/schema.ts'
import { PART_NAMES, SECTIONS } from '../config/syllabus.ts'

export function BankOverview({ bank, onBack }: { bank: Bank; onBack: () => void }) {
  const ready = bank.questions.filter(q => q.status === 'ready')
  return (
    <main className="shell">
      <button type="button" className="link" onClick={onBack}>← Practice</button>
      <header className="masthead">
        <p className="kicker">ajxpiaCMA</p>
        <h1>Question bank</h1>
        <p className="muted">
          {ready.length} ready · {bank.questions.filter(q => q.status === 'needs-review').length} need review ·{' '}
          {bank.questions.filter(q => q.status === 'practice-only').length} practice-only · {bank.cases.length} cases
        </p>
      </header>
      {([1, 2] as const).map(part => (
        <section key={part} aria-labelledby={`p${part}`} className="overview">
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
