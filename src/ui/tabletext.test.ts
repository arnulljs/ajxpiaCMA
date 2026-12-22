import { describe, expect, it } from 'vitest'
import { cells, splitTables } from './TableText.tsx'

const harper = `prepared for each
of the four options.
Present Value of
Option Investment Cash Inflows at 16% IRR
X $3,950,000 $3,800,000 15.5%
Y 3,000,000 3,750,000 19.0%
Z 2,000,000 2,825,000 17.5%
W 800,000 1,100,000 18.0%
If there are no capital rationing constraints, which option should Harper recommend?`

describe('flattened tables', () => {
  it('splits rows into label + figures, keeping "Year 1" together', () => {
    expect(cells('X $3,950,000 $3,800,000 15.5%')).toEqual(['X', '$3,950,000', '$3,800,000', '15.5%'])
    expect(cells('Year 1 $60,000')).toEqual(['Year 1', '$60,000'])
    expect(cells('15,000 .10')).toEqual(['15,000', '.10'])
    expect(cells('Accounts payable | 12,900 | 10,745')).toEqual(['Accounts payable', '12,900', '10,745'])
  })
  it('finds the table, takes short header lines as caption, keeps prose', () => {
    const s = splitTables(harper)
    expect(s.map(x => x.kind)).toEqual(['prose', 'table', 'prose'])
    const t = s[1] as Extract<typeof s[1], { kind: 'table' }>
    expect(t.caption).toEqual(['Present Value of', 'Option Investment Cash Inflows at 16% IRR'])
    expect(t.rows).toHaveLength(4)
    // nothing lost: every source line appears exactly once across segments
    expect(s.flatMap(x => (x.kind === 'prose' ? x.text.split('\n') : x.lines))).toEqual(harper.split('\n'))
  })
  it('leaves equations and ordinary prose alone', () => {
    expect(splitTables('Daily collections: 300 x $2,500 = $750,000\nDaily interest: $750,000 x .08 = $60,000\nReduction in days: $90,000 ÷ $60,000 = 1.5 days').map(x => x.kind)).toEqual(['prose'])
  })
})

describe('header splits', () => {
  it('accept only a rearrangement of the caption words', async () => {
    const { headerFor } = await import('./TableText.tsx')
    expect(headerFor(['Present Value of', 'Option Investment Cash Inflows at 16% IRR'], 4)).toEqual(['Option', 'Investment', 'Present Value of Cash Inflows at 16%', 'IRR'])
    expect(headerFor(['Sales increase', '(units) Probability'], 2)).toEqual(['Sales increase (units)', 'Probability'])
    expect(headerFor(['Sales increase', '(units) Probability'], 3)).toBeNull()
  })
})

describe('review fixes', () => {
  it('keeps "Year n … = …" schedules as lines under their header', () => {
    const t = 'Quint’s payback period is 3.7 years as shown below.\nAfter-tax cash flow Investment less cash flow\nYear 1 $60,000 x .6 = $36,000 $104,000\nYear 2 $60,000 x .6 = $36,000 68,000\nYear 3 $60,000 x .6 = $36,000 32,000\nYear 4 $80,000 x .6 = $48,000 $32,000 ÷ $48,000 = .667\nPayback period = 3.7 years'
    const s = splitTables(t)
    expect(s.map(x => x.kind)).toEqual(['prose', 'schedule', 'prose'])
    expect((s[1] as { lines: string[] }).lines[0]).toBe('After-tax cash flow Investment less cash flow')
  })
  it('reads "+110,000" rows and all-pipe rows', () => {
    const doran = splitTables('Net income $920,000\nDepreciation expense +110,000\nIncrease in payables +45,000\nIncrease in receivables -73,000\nCash flow $1,018,000')
    expect(doran[0].kind).toBe('table')
    const p = splitTables('| Finished goods produced | 160,000 units\n| Raw materials purchased | 500,000 pounds\n| Cost per pound | $2.02')[0] as { rows: string[][] }
    expect(p.rows[0]).toEqual(['Finished goods produced', '160,000 units'])
  })
})
