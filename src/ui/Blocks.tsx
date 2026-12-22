// Renders content blocks (stems, scenarios, explanations). Text may carry the vetted inline-HTML subset.
import type { Block } from '../domain/schema.ts'
import { badMarkup } from '../domain/validate.ts'
import { MathAware } from './Derivation.tsx'
import { ExtractedTable, splitTables } from './TableText.tsx'

/** Inline rich text. Markup was vetted at import; anything unexpected is shown as plain text, never injected. */
export function Rich({ html, as: Tag = 'span', className }: { html: string; as?: 'span' | 'p' | 'div'; className?: string }) {
  return badMarkup(html).length
    ? <Tag className={className}>{html}</Tag>
    : <Tag className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Paragraphs split on blank lines. Inside a paragraph, line breaks are kept only for list-like lines
 *  (•, -, 1.), because PDF-extracted text breaks lines mid-sentence. */
export function paragraphs(text: string): string[] {
  return text.split(/\n\s*\n/).map(p => {
    const lines = p.split('\n').map(l => l.trim()).filter(Boolean)
    return lines.reduce((acc, l, i) => (i === 0 ? l : /^([•\-–]|\d+[.)])\s/.test(l) ? `${acc}<br>${l}` : /[A-Za-z]-$/.test(acc) ? `${acc}${l}` : `${acc} ${l}`), '')
  }).filter(Boolean)
}

export function DataTable({ align, data, caption }: { align: string[]; data: string[][]; caption?: string }) {
  const [head, ...rows] = data
  // First row is a header when none of its non-label cells is a figure (e.g. "Year 1", "Actual", or a title row).
  const isFigure = (c: string) => /^\s*[$€£¥(\d\u2212.-]/.test(c.replace(/<[^>]+>/g, ''))
  const hasHeader = rows.length > 0 && head.slice(1).every(c => !isFigure(c))
  const body = hasHeader ? rows : data
  const cls = (i: number) => (align[i] === 'R' ? 'r' : align[i] === 'C' ? 'c' : undefined)
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
      <table className="data">
        {hasHeader && (
          <thead><tr>{head.map((c, i) => <th key={i} className={cls(i)} scope="col"><Rich html={c} /></th>)}</tr></thead>
        )}
        <tbody>
          {body.map((r, ri) => (
            <tr key={ri}>{r.map((c, i) => (i === 0
              ? <th key={i} scope="row"><Rich html={c} /></th>
              : <td key={i} className={cls(i)}><Rich html={c} /></td>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Blocks({ blocks, className, math }: { blocks: Block[]; className?: string; math?: boolean }) {
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'text': return splitTables(b.text).map((seg, k) => seg.kind === 'table'
            ? <ExtractedTable key={`${i}.${k}`} seg={seg} />
            : seg.kind === 'schedule'
              ? <div key={`${i}.${k}`} className="xtable-lines schedule">{seg.lines.map((l, j) => <Rich key={j} as="div" html={l} />)}</div>
            : math
              ? seg.text.split(/\n\s*\n/).map((p, j) => <MathAware key={`${i}.${k}.${j}`} html={p} />)
              : paragraphs(seg.text).map((p, j) => <Rich key={`${i}.${k}.${j}`} as="p" html={p} />))
          case 'table': return <DataTable key={i} align={b.table.align} data={b.table.data} />
          case 'list': return <ul key={i} className="stem-list">{b.items.map((x, j) => <li key={j}><Rich html={x} /></li>)}</ul>
          case 'image': return <img key={i} className="exhibit-img" src={b.src} alt={b.alt ?? 'Exhibit'} />
        }
      })}
    </div>
  )
}
