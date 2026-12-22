// Case-based question environment: shared scenario + exhibits beside the active child question.
// Desktop: split panes (scenario pane can be collapsed or widened). Narrow screens: Case / Question tabs.
// Both panes stay mounted when switching, so answers and scroll positions are preserved.
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Case } from '../domain/schema.ts'
import { DataTable, paragraphs, Rich } from './Blocks.tsx'

export interface ChildStatus { id: string; answered: boolean; correct: boolean | null; flagged: boolean }

interface Props {
  kase: Case
  children: ReactNode
  childStatus: ChildStatus[] // in case order (only the children present in this session)
  currentId: string
  onJump: (id: string) => void
  footer?: ReactNode // case-level review once every child is submitted
}

export function CaseFrame({ kase, children, childStatus, currentId, onJump, footer }: Props) {
  const [tab, setTab] = useState<'case' | 'question'>('question')
  const [collapsed, setCollapsed] = useState(false)
  const [wide, setWide] = useState(false)
  let exhibit = 0
  const exhibits = kase.scenario.filter(b => b.kind === 'table').length

  return (
    <div className={`case-frame ${collapsed ? 'collapsed' : ''} ${wide ? 'wide' : ''}`} data-tab={tab}>
      <div className="case-tabs" role="tablist" aria-label="Case view">
        <button role="tab" aria-selected={tab === 'case'} onClick={() => setTab('case')}>Case &amp; exhibits</button>
        <button role="tab" aria-selected={tab === 'question'} onClick={() => setTab('question')}>
          Question {childStatus.findIndex(c => c.id === currentId) + 1} of {childStatus.length}
        </button>
      </div>

      <aside className="case-pane" aria-label={`Case: ${kase.title}`}>
        <div className="case-pane-head">
          <p className="kicker">Case study</p>
          <h2>{kase.title}</h2>
          <div className="pane-tools">
            {exhibits > 1 && (
              <nav aria-label="Exhibits" className="exhibit-nav">
                {Array.from({ length: exhibits }, (_, i) => (
                  <a key={i} href={`#${kase.id}-ex${i + 1}`} onClick={e => {
                    e.preventDefault(); document.getElementById(`${kase.id}-ex${i + 1}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                  }}>Exhibit {i + 1}</a>
                ))}
              </nav>
            )}
            <button type="button" className="link desk-only" onClick={() => setWide(w => !w)} aria-pressed={wide}>{wide ? 'Narrow' : 'Widen'}</button>
            <button type="button" className="link desk-only" onClick={() => setCollapsed(true)}>Hide case</button>
          </div>
        </div>
        <div className="case-body">
          {kase.scenario.map((b, i) => {
            if (b.kind === 'text') return paragraphs(b.text).map((p, j) => <Rich key={`${i}.${j}`} as="p" html={p} />)
            if (b.kind === 'table') {
              exhibit++
              return (
                <figure key={i} id={`${kase.id}-ex${exhibit}`} className="exhibit">
                  {exhibits > 1 && <figcaption>Exhibit {exhibit}</figcaption>}
                  <DataTable align={b.table.align} data={b.table.data} caption={`Exhibit ${exhibit}`} />
                </figure>
              )
            }
            if (b.kind === 'list') return <ul key={i}>{b.items.map((x, j) => <li key={j}><Rich html={x} /></li>)}</ul>
            return <img key={i} className="exhibit-img" src={b.src} alt={b.alt ?? 'Exhibit'} />
          })}
          {kase.provenanceNote && <p className="provenance">{kase.provenanceNote}</p>}
        </div>
      </aside>

      <section className="question-pane" aria-label="Case questions">
        {collapsed && <button type="button" className="link show-case" onClick={() => setCollapsed(false)}>← Show case</button>}
        <ol className="child-nav" aria-label="Questions in this case">
          {childStatus.map((c, i) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onJump(c.id); setTab('question') }} aria-current={c.id === currentId ? 'step' : undefined}
                className={`${c.id === currentId ? 'current' : ''} ${c.correct === true ? 'ok' : c.correct === false ? 'bad' : c.answered ? 'done' : ''} ${c.flagged ? 'flagged' : ''}`}
                aria-label={`Question ${i + 1}${c.correct === true ? ', correct' : c.correct === false ? ', incorrect' : c.answered ? ', answered' : ', not answered'}${c.flagged ? ', flagged' : ''}`}>
                {i + 1}
              </button>
            </li>
          ))}
        </ol>
        {children}
        {footer}
      </section>
    </div>
  )
}
