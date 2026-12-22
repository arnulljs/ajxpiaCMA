import { Bank } from './schema.ts'

/** Fetch and validate the imported bank. Invalid data never reaches the UI. */
export async function loadBank(): Promise<Bank> {
  const res = await fetch('/bank.json')
  if (!res.ok) throw new Error('Question bank not found. Run `npm run import` to build public/bank.json.')
  const parsed = Bank.safeParse(await res.json())
  if (!parsed.success) throw new Error(`Question bank failed validation: ${parsed.error.issues.slice(0, 3).map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  return parsed.data
}
