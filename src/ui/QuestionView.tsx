// One question: stem, answer input and (outside the exam) submit, feedback and explanation in place.
import type { Bank, Question } from '../domain/schema.ts'
import type { Answer, Result } from '../engine/grade.ts'
import { isAnswered } from '../engine/grade.ts'
import type { Confidence } from '../engine/session.ts'
import { subtopicName } from '../config/syllabus.ts'
import { Blocks } from './Blocks.tsx'
import { CategorizeInput, ChoiceInput, DropdownInput, EssayInput, NumericInput, OrderingInput } from './inputs.tsx'

interface Props {
  bank: Bank
  q: Question
  answer: Answer
  result: Result | null
  onAnswer: (a: Answer) => void
  onSubmit?: () => void // absent in the exam: answers are recorded, never checked
  inCase?: boolean // scenario shown by the surrounding case frame
  exam?: boolean
  confidence?: Confidence | null
  onConfidence?: (c: Confidence | null) => void
  transferFor?: string | null // review: this question stands in for a missed one
}

const CONF: [Confidence, string][] = [['guess', 'Guessing'], ['somewhat', 'Somewhat sure'], ['very', 'Very sure']]

export function QuestionView(p: Props) {
  const { bank, q, answer, result } = p
  const source = bank.sources.find(s => s.id === q.provenance.sourceId)
  const kase = q.caseId ? bank.cases.find(c => c.id === q.caseId) : undefined
  // The interaction kind and answer kind always match (emptyAnswer derives one from the other).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props: any = { answer, result, onChange: p.onAnswer, qid: q.id }
  const it = q.interaction
  const canSubmit = !!p.onSubmit && !result
  const confidence = p.onConfidence && it.kind !== 'essay' ? (
    <fieldset className="confidence">
      <legend className="sr-only">{result ? 'How sure were you? (optional)' : 'How sure are you? (optional)'}</legend>
      <span className="muted" aria-hidden="true">{result ? 'How sure were you?' : 'How sure?'}</span>
      {CONF.map(([c, label]) => (
        <button key={c} type="button" aria-pressed={p.confidence === c}
          className={p.confidence === c ? 'on' : ''} onClick={() => p.onConfidence!(p.confidence === c ? null : c)}>{label}</button>
      ))}
    </fieldset>
  ) : null

  return (
    <article className="question" aria-label="Question">
      <header className="q-meta">
        <span className="q-code">{q.subtopic}</span>
        <span>{subtopicName(q.subtopic)}</span>
        {!p.exam && q.difficulty !== 'unclassified' && <span className="muted">· {q.difficulty} difficulty</span>}
        {p.transferFor && <span className="tag">New question on a concept you missed</span>}
      </header>

      {kase && !p.inCase && (
        <details className="case-context" open>
          <summary>Case · {kase.title}</summary>
          <Blocks blocks={kase.scenario} className="scenario" />
        </details>
      )}

      <Blocks blocks={q.stem} className="stem" />

      <form onSubmit={e => { e.preventDefault(); if (canSubmit && isAnswered(answer)) p.onSubmit!() }}>
        {it.kind === 'single' || it.kind === 'multi' ? <ChoiceInput it={it} {...props} />
          : it.kind === 'numeric' ? <NumericInput it={it} {...props} />
          : it.kind === 'dropdown' ? <DropdownInput it={it} {...props} />
          : it.kind === 'categorize' ? <CategorizeInput it={it} {...props} />
          : it.kind === 'ordering' ? <OrderingInput it={it} {...props} />
          : <EssayInput it={it} {...props} />}
        {canSubmit && (
          <div className="actions">
            <button type="submit" className="primary" disabled={!isAnswered(answer)}>
              {it.kind === 'essay' ? 'Show model answers' : 'Submit answer'}
            </button>
            {confidence}
          </div>
        )}
        {canSubmit && it.kind === 'categorize' && <p className="hint">Drag items into categories, or use each item’s menu.</p>}
      </form>

      {result && confidence && <div className="confidence-after">{confidence}</div>}
      {result && <Feedback q={q} result={result} publisher={source?.publisher ?? q.provenance.sourceId} />}

      {!p.exam && (
        <footer className="provenance">
          <span>{source?.label ?? q.provenance.sourceId}</span>
          {q.provenance.statement && <span> · {q.provenance.statement}</span>}
          {q.provenance.answerKey === 'reviewer' && <span> · Answer key supplied by reviewer, not the publisher.</span>}
          {q.provenance.answerKey === 'generated' && <span> · Answer keys script-checked.</span>}
          {q.classification === 'inferred' && <span> · Topic classification inferred.</span>}
        </footer>
      )}
    </article>
  )
}

function Feedback({ q, result, publisher }: { q: Question; result: Result; publisher: string }) {
  const it = q.interaction
  const essay = it.kind === 'essay'
  const hasRationales = 'choices' in it && it.choices.some(c => c.rationale || c.extra.length)
  const by = q.explanation.by === 'publisher' ? `Explanation: ${publisher}`
    : q.explanation.by === 'reviewer' ? 'Explanation written by the reviewer — not from the publisher'
    : 'Explanation written for this bank'
  const verdict = essay ? 'Compare your answer with the model answer.'
    : result.correct ? 'Correct.'
    : result.parts.total > 1 && !('choices' in it) ? `Incorrect — ${result.parts.right} of ${result.parts.total} parts right.`
    : 'Incorrect.'

  return (
    <section className={`feedback ${essay ? '' : result.correct ? 'ok' : 'bad'}`} aria-live="polite">
      <p className="verdict"><span aria-hidden="true">{essay ? '' : result.correct ? '✓ ' : '✗ '}</span>{verdict}</p>
      {(q.explanation.blocks.length > 0 || hasRationales) && (
        <p className="by">{by}{!q.explanation.blocks.length && ' — given under each choice above.'}</p>
      )}
      {q.explanation.blocks.length > 0 && <Blocks blocks={q.explanation.blocks} className="explanation" math={!q.explanation.blocks.some(b => b.kind === 'table')} />}
      {!essay && !q.explanation.blocks.length && !hasRationales && (
        <p className="muted">The source provides no explanation for this question.</p>
      )}
      {q.review && q.review.notes.length > 0 && (
        <details className="review-notes">
          <summary>Reviewer notes ({q.review.notes.length}){q.review.keyStatus === 'caveat' && ' — key correct with a caveat'}</summary>
          <ul>{q.review.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
