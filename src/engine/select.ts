// Question selection shared by every mode: filters, case-unit integrity, weighting, honest shortages.
import type { Bank, Question } from '../domain/schema.ts'
import { SECTIONS } from '../config/syllabus.ts'

export interface History { seen: Set<string>; lastWrong: Set<string> } // from the attempt log

export interface Filters {
  part: 1 | 2 | null
  sections: string[] // empty = all in part
  subtopics: string[] // empty = all
  difficulty: Question['difficulty'][] // empty = any
  kinds: Question['interaction']['kind'][] // empty = any
  calcOnly: boolean
  pool: 'all' | 'unseen' | 'incorrect'
  publisherKeysOnly: boolean
  includeEssays: boolean // legacy essays are practice-only: never in exams, optional elsewhere
}

export const defaultFilters = (part: 1 | 2 | null = 1): Filters => ({
  part, sections: [], subtopics: [], difficulty: [], kinds: [], calcOnly: false, pool: 'all', publisherKeysOnly: false, includeEssays: false,
})

const FIGURE = /^\s*[−-]?\s*[$€£¥]?\s*\(?[\d,]+(\.\d+)?\)?\s*%?\s*(units|days|times|million|years)?\.?\s*$/i

/** A calculation question: numeric entry, or a choice question whose options are all figures. */
export function isCalculation(q: Question): boolean {
  const it = q.interaction
  if (it.kind === 'numeric') return true
  if (it.kind === 'single' || it.kind === 'multi') return it.choices.every(c => FIGURE.test(c.text.replace(/<[^>]+>/g, '')))
  return false
}

/** Largest-remainder apportionment of n across weights (sums exactly to n). */
export function allocate(weights: Record<string, number>, n: number): Record<string, number> {
  const total = Object.values(weights).reduce((a, b) => a + b, 0)
  const raw = Object.entries(weights).map(([k, w]) => [k, (w / total) * n] as const)
  const out = Object.fromEntries(raw.map(([k, v]) => [k, Math.floor(v)]))
  let left = n - Object.values(out).reduce((a, b) => a + b, 0)
  for (const [k] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left-- <= 0) break; out[k]++ }
  return out
}

export function shuffle<T>(xs: T[], rand = Math.random): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

/** Units are a standalone question, or a whole case (all children, in order). */
export function units(bank: Bank, f: Filters, h: History): string[][] {
  const ok = (q: Question) =>
    (q.status === 'ready' || (q.status === 'practice-only' && f.includeEssays)) &&
    (f.part === null || q.part === f.part) &&
    (!f.sections.length || f.sections.includes(q.section)) &&
    (!f.subtopics.length || f.subtopics.includes(q.subtopic)) &&
    (!f.difficulty.length || f.difficulty.includes(q.difficulty)) &&
    (!f.kinds.length || f.kinds.includes(q.interaction.kind)) &&
    (!f.calcOnly || isCalculation(q)) &&
    (!f.publisherKeysOnly || q.provenance.answerKey === 'publisher')
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const out: string[][] = []
  const used = new Set<string>()
  for (const q of bank.questions) {
    if (used.has(q.id) || !ok(q)) continue
    const c = q.caseId ? bank.cases.find(x => x.id === q.caseId) : undefined
    let unit = [q.id]
    // Narrow filters (a subtopic, calculations only) may pick single case children: they are shown with the case
    // scenario but not as a full case. Broad filters keep the case whole when every child qualifies.
    if (c && c.childIds.every(id => ok(byId.get(id)!))) unit = c.childIds
    unit.forEach(id => used.add(id))
    out.push(unit)
  }
  const pass = (u: string[]) =>
    f.pool === 'all' ? true : f.pool === 'unseen' ? u.every(id => !h.seen.has(id)) : u.some(id => h.lastWrong.has(id))
  return out.filter(pass)
}

export interface Selection { ids: string[]; available: number; shortage: string | null }

/** Pick up to `count` questions. Mixed scope (no sections chosen, one part) follows the syllabus weights.
 *  Unseen units come first unless the pool is restricted. Never pads with filler. */
export function select(bank: Bank, f: Filters, h: History, count: number | null, rand = Math.random): Selection {
  const all = units(bank, f, h)
  const available = all.flat().length
  const order = (us: string[][]) => {
    const fresh = us.filter(u => !u.some(id => h.seen.has(id)))
    const seen = us.filter(u => u.some(id => h.seen.has(id)))
    return [...shuffle(fresh, rand), ...shuffle(seen, rand)]
  }
  const take = (us: string[][], n: number) => {
    const out: string[] = []
    for (const u of us) { if (out.length >= n) break; if (out.length + u.length <= n || out.length === 0) out.push(...u) }
    return out
  }
  if (count === null || count >= available) {
    return { ids: order(all).flat(), available, shortage: count !== null && count > available ? `Only ${available} questions match; showing all of them.` : null }
  }
  const byId = new Map(bank.questions.map(q => [q.id, q]))
  const weighted = f.part !== null && !f.sections.length && !f.subtopics.length
  if (!weighted) return { ids: take(order(all), count), available, shortage: null }

  const secs = SECTIONS.filter(s => s.part === f.part)
  const target = allocate(Object.fromEntries(secs.map(s => [s.id, s.weight])), count)
  const bySection = Object.fromEntries(secs.map(s => [s.id, order(all.filter(u => byId.get(u[0])!.section === s.id))]))
  const picked: string[] = []
  const short: string[] = []
  for (const s of secs) {
    const got = take(bySection[s.id], target[s.id])
    if (got.length < target[s.id]) short.push(`${s.id} ${got.length}/${target[s.id]}`)
    picked.push(...got)
  }
  // Fill any shortfall from the remaining questions, then interleave so sections are mixed.
  const rest = order(all.filter(u => !picked.includes(u[0])))
  picked.push(...take(rest, count - picked.length))
  const unitsPicked = all.filter(u => picked.includes(u[0]))
  return {
    ids: shuffle(unitsPicked, rand).flat(), available,
    shortage: short.length ? `Not enough questions for the weighted mix in ${short.join(', ')}; filled from other sections.` : null,
  }
}
