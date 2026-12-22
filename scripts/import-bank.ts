// Import the pipeline's question_bank.json into public/bank.json.
//   npm run import:preview   → validate + report, write nothing
//   npm run import           → write bank (only if content changed), append import history, write report
// Options: --src <dir containing question_bank.json>  (default: parent folder)
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Bank } from '../src/domain/schema.ts'
import type { Bank as BankT } from '../src/domain/schema.ts'
import { nearDuplicates, normalize } from './normalize.ts'
import { qualityReport } from './report.ts'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const root = resolve(import.meta.dirname, '..')
const srcArg = args.indexOf('--src')
const srcDir = srcArg >= 0 ? resolve(args[srcArg + 1]) : resolve(root, '..')
const OUT = join(root, 'public/bank.json')
const HISTORY = join(root, 'reports/import-history.json')
const REPORT = join(root, 'reports/import-report.md')

const rawText = readFileSync(join(srcDir, 'question_bank.json'), 'utf8')
const sha = createHash('sha256').update(rawText).digest('hex')
const auditPath = join(srcDir, 'question_quality_audit.json')
const audit = existsSync(auditPath) ? JSON.parse(readFileSync(auditPath, 'utf8')) : undefined

const bank = Bank.parse(normalize(JSON.parse(rawText), sha, audit)) // throws with a precise path on any malformed record
const near = nearDuplicates(bank.questions.filter(q => !q.duplicateOf))

const prev: BankT | null = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null
const prevHash = new Map(prev?.questions.map(q => [q.id, q.hash]) ?? [])
const nextIds = new Set(bank.questions.map(q => q.id))
const diff = {
  added: bank.questions.filter(q => !prevHash.has(q.id)).map(q => q.id),
  changed: bank.questions.filter(q => prevHash.has(q.id) && prevHash.get(q.id) !== q.hash).map(q => q.id),
  removed: [...prevHash.keys()].filter(id => !nextIds.has(id)),
}
const out = JSON.stringify(bank, null, 1) + '\n'
const unchanged = prev !== null && JSON.stringify(prev, null, 1) + '\n' === out

const report = qualityReport(bank, near, diff, audit !== undefined)
if (dryRun) {
  console.log(report)
  console.log(unchanged ? 'Preview: no changes vs current bank.' : `Preview: +${diff.added.length} ~${diff.changed.length} -${diff.removed.length} (nothing written)`)
} else {
  writeFileSync(REPORT, report)
  if (unchanged) console.log('No changes: bank.json already matches the source. Nothing written.')
  else {
    writeFileSync(OUT, out)
    const history = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, 'utf8')) : []
    history.push({
      at: new Date().toISOString(), source: join(srcDir, 'question_bank.json'), sha256: sha,
      questions: bank.questions.length, cases: bank.cases.length, ...diff,
    })
    writeFileSync(HISTORY, JSON.stringify(history, null, 1) + '\n')
    console.log(`Imported ${bank.questions.length} questions, ${bank.cases.length} cases: +${diff.added.length} ~${diff.changed.length} -${diff.removed.length}`)
  }
  console.log(`Report: ${REPORT}`)
}
