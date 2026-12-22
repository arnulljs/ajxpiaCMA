// Tables that PDF/web extraction flattened into text (one row per line, or "a | b | c" rows).
// Offers two views of the same source text: cells (split into a table) or lines (source rows, aligned digits).
// Safety: a row is only split if its cells rejoin to the original line exactly; otherwise the text is left as is.
import { useSyncExternalStore } from 'react'
import { Rich } from './Blocks.tsx'

const FIG = /^[(+−-]?[$€£¥]?\(?[\d.][\d.,]*%?\)?$/
const strip = (s: string) => s.replace(/<[^>]+>/g, '')

export type Segment = { kind: 'prose'; text: string } | { kind: 'table'; caption: string[]; rows: string[][]; lines: string[] }
  | { kind: 'schedule'; lines: string[] }

/** Split a source row into [label, ...figures]; a small integer right after a word stays in the label ("Year 1"). */
export function cells(line: string): string[] {
  if (/\s\|\s|^\|\s/.test(line)) return line.split('|').map(c => c.trim())
  const t = line.trim().split(/\s+/)
  let i = t.length
  while (i > 0 && FIG.test(strip(t[i - 1])) && !(i - 2 >= 0 && /^\d{1,2}$/.test(t[i - 1]) && /[A-Za-z]$/.test(t[i - 2]))) i--
  if (i === t.length) return [line.trim()]
  if (i === 0) i = 1 // all figures: first one is the row label
  return [t.slice(0, i).join(' '), ...t.slice(i)]
}
const rejoins = (line: string, c: string[]) =>
  /\|/.test(line) ? c.join('|').replace(/\s+/g, '') === line.replace(/\s+/g, '') : c.join(' ') === line.trim().replace(/\s+/g, ' ')

const isPipe = (l: string) => /\s\|\s|^\|\s/.test(l)
const isData = (l: string) => !/\s=\s/.test(l) && strip(l).length <= 100 && (isPipe(l) || cells(l).length >= 2)
const isHeader = (l: string) => { const s = strip(l).trim(); return s.length > 0 && s.length <= 60 && !/[.:?!]$/.test(s) && cells(l).length === 1 }

export function splitTables(text: string): Segment[] {
  const lines = text.split('\n')
  const out: Segment[] = []
  let prose: string[] = []
  const flush = () => { if (prose.length) out.push({ kind: 'prose', text: prose.join('\n') }); prose = [] }
  for (let i = 0; i < lines.length;) {
    // A schedule whose rows carry working ("Year 1 $60,000 x .6 = $36,000 $104,000"): cells can't be split
    // safely, so the source line layout is kept, under its header line when there is one.
    const lead = /^(\S+) \d+\b/.exec(lines[i].trim())?.[1]
    let k = i
    while (lead && k < lines.length && lines[k].trim().startsWith(lead + ' ') && /^\S+ \d+\b/.test(lines[k].trim())) k++
    if (lead && k - i >= 3 && lines.slice(i, k).some(l => /\s=\s/.test(l))) {
      const head = prose.length && isHeader(prose[prose.length - 1]) ? [prose.pop()!] : []
      flush()
      out.push({ kind: 'schedule', lines: [...head, ...lines.slice(i, k)] })
      i = k
      continue
    }
    let j = i
    while (j < lines.length && isData(lines[j])) j++
    const run = lines.slice(i, j)
    const pipes = run.filter(isPipe).length
    const ok = run.length >= 3 || (pipes >= 2 && pipes === run.length)
    if (!ok || !run.every(l => rejoins(l, cells(l)))) { prose.push(lines[i]); i++; continue }
    const caption: string[] = []
    while (caption.length < 2 && prose.length && isHeader(prose[prose.length - 1])) caption.unshift(prose.pop()!)
    flush()
    const rows = run.map(cells)
    // Rows written "| a | b" all start with an empty cell: drop it rather than mistake row 1 for a header.
    if (rows.every(r => r[0] === '')) rows.forEach(r => r.shift())
    out.push({ kind: 'table', caption, rows, lines: [...caption, ...run] })
    i = j
  }
  flush()
  return out
}

/** Column headers for captions whose PDF line breaks merged the headers. Only a rearrangement of the caption's own
 *  words is accepted (checked below), so no text can be added or changed. */
const HEADER_SPLITS: Record<string, string[]> = {
  'Present Value of Option Investment Cash Inflows at 16% IRR': ['Option', 'Investment', 'Present Value of Cash Inflows at 16%', 'IRR'],
  'Sales increase (units) Probability': ['Sales increase (units)', 'Probability'],
}
const words = (xs: string[]) => xs.join(' ').split(/\s+/).sort().join(' ')
export function headerFor(caption: string[], width: number): string[] | null {
  const h = HEADER_SPLITS[caption.join(' ')]
  return h && h.length === width && words(h) === words(caption) ? h : null
}

/* view preference, shared by every table and remembered */
const KEY = 'ajx.tableView'
const subs = new Set<() => void>()
const getView = () => (localStorage.getItem(KEY) === 'lines' ? 'lines' : 'cells')
const setView = (v: 'cells' | 'lines') => { localStorage.setItem(KEY, v); subs.forEach(f => f()) }
const useView = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, getView)

export function ExtractedTable({ seg }: { seg: Extract<Segment, { kind: 'table' }> }) {
  const view = useView()
  const width = Math.max(...seg.rows.map(r => r.length))
  const pipeHeader = seg.rows[0][0] === '' && seg.rows.length > 1
  const split = headerFor(seg.caption, width)
  const head = pipeHeader ? seg.rows[0] : split
  const body = pipeHeader ? seg.rows.slice(1) : seg.rows
  return (
    <figure className="xtable">
      <div className="xtable-toggle" role="group" aria-label="Table view">
        <button type="button" aria-pressed={view === 'cells'} onClick={() => setView('cells')}>Cells</button>
        <button type="button" aria-pressed={view === 'lines'} onClick={() => setView('lines')}>Lines</button>
      </div>
      {view === 'lines' ? (
        <div className="xtable-lines">{seg.lines.map((l, i) => <Rich key={i} as="div" html={l} />)}</div>
      ) : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label={seg.caption.join(' ') || 'Table'}>
          {seg.caption.length > 0 && !split && <Rich as="p" className="xtable-caption" html={seg.caption.join(' ')} />}
          <table className="data">
            {head && <thead><tr>{Array.from({ length: width }, (_, i) => <th key={i} scope="col" className={i ? 'r' : undefined}><Rich html={head[i] ?? ''} /></th>)}</tr></thead>}
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri}>{Array.from({ length: width }, (_, i) => (i === 0
                  ? <th key={i} scope="row"><Rich html={r[0]} /></th>
                  : <td key={i} className="r"><Rich html={r[i] ?? ''} /></td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  )
}
