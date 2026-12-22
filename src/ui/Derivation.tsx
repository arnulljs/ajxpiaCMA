// Lays out math-heavy explanation prose as stepped derivations instead of one dense paragraph.
// Presentation only: the source text is kept verbatim, just broken at sentence and "=" boundaries.
import { Rich } from './Blocks.tsx'

/** Split at top-level occurrences of sep (not inside parentheses or tags). */
export function splitTop(s: string, sep: RegExp): string[] {
  const out: string[] = []
  let depth = 0, tag = false, start = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '<') tag = true
    else if (c === '>') tag = false
    else if (!tag && c === '(') depth++
    else if (!tag && c === ')') depth = Math.max(0, depth - 1)
    else if (!tag && depth === 0) {
      const m = sep.exec(s.slice(i))
      if (m && m.index === 0) { out.push(s.slice(start, i)); i += m[0].length - 1; start = i + 1 }
    }
  }
  out.push(s.slice(start))
  return out
}

// Sentence ends: ". " or "; " followed by a capital, digit, currency or "(" — decimals like $1.25 have no space.
export const sentences = (s: string) => splitTop(s, /^(?:[.]\s+(?=[A-Z0-9$€£¥(])|;\s+)/).map(x => x.trim()).filter(Boolean)
const EQ = /^\s=\s/
export const hasMath = (s: string) => /\s=\s/.test(s)

function Step({ text }: { text: string }) {
  const parts = splitTop(text, EQ)
  if (parts.length < 2) return <Rich as="p" className="d-prose" html={text} />
  let [lhs] = parts
  let lead = ''
  const colon = lhs.lastIndexOf(': ')
  if (colon > -1) { lead = lhs.slice(0, colon + 1); lhs = lhs.slice(colon + 2) }
  // A left side that reads as prose ("rises by", "is") is a sentence, not an equation.
  if (lhs.length > 48 || /\b(by|to|of|at|is|are|was|be)$/i.test(lhs.trim())) return <Rich as="p" className="d-prose" html={text} />
  const rhs = parts.slice(1)
  // A trailing clause after the result (", so current tax is …") is prose, not part of the result.
  const last = splitTop(rhs[rhs.length - 1].replace(/[.;]$/, ''), /^,\s+(?=[a-z])/)
  rhs[rhs.length - 1] = last[0]
  const note = last.slice(1).join(', ')
  return (
    <div className="d-step">
      {lead && <Rich as="p" className="d-prose" html={lead} />}
      <div className="d-eq" role="group">
        {rhs.map((r, i) => (
          <div className="d-row" key={i}>
            <Rich className="d-lhs" html={i === 0 ? lhs : ''} />
            <span className="d-op" aria-hidden={i > 0}>=</span>
            <Rich className={`d-rhs ${i === rhs.length - 1 ? 'd-result' : ''}`} html={r.replace(/[.;]$/, '')} />
          </div>
        ))}
      </div>
      {note && <Rich as="p" className="d-prose d-note" html={note.charAt(0).toUpperCase() + note.slice(1) + '.'} />}
    </div>
  )
}

export function Derivation({ html, className }: { html: string; className?: string }) {
  return <div className={`derivation ${className ?? ''}`}>{sentences(html).map((s, i) => <Step key={i} text={s} />)}</div>
}

/** Paragraph text: derivation layout when it contains equations, plain paragraph otherwise. */
export function MathAware({ html, className }: { html: string; className?: string }) {
  return hasMath(html) ? <Derivation html={html} className={className} /> : <Rich as="p" className={className} html={html} />
}
