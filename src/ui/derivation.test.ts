import { describe, expect, it } from 'vitest'
import { sentences, splitTop } from './Derivation.tsx'

describe('derivation splitting', () => {
  it('splits sentences but not decimals or parentheses', () => {
    expect(sentences('NRV = $95.00 − $6.00 − (8% × $95.00 = $7.60) = $81.40. The lower of cost ($82.00) is $81.40.'))
      .toEqual(['NRV = $95.00 − $6.00 − (8% × $95.00 = $7.60) = $81.40', 'The lower of cost ($82.00) is $81.40.'])
  })
  it('splits an equation chain only at top-level "="', () => {
    expect(splitTop('NRV = $95.00 − (8% × $95.00 = $7.60) = $81.40', /^\s=\s/)).toEqual(['NRV', '$95.00 − (8% × $95.00 = $7.60)', '$81.40'])
  })
  it('ignores "=" inside markup', () => {
    expect(splitTop('<u class="x2">a</u> = b', /^\s=\s/)).toEqual(['<u class="x2">a</u>', 'b'])
  })
})

describe('prose guard', () => {
  it('splits semicolon-chained equations into separate sentences', () => {
    expect(sentences('bake 100 = $400; bake 200 = $500')).toEqual(['bake 100 = $400', 'bake 200 = $500'])
  })
})

describe('source lines', () => {
  it('continues "=" lines and re-joins PDF wraps', async () => {
    const { logicalLines } = await import('./Derivation.tsx')
    expect(logicalLines('Increased units = .1 (15,000) + .35 (30,000)\n= 1,500 + 10,500\n= 46,500 units\nIncreased profit = $93,000 - $40,000'))
      .toEqual(['Increased units = .1 (15,000) + .35 (30,000) = 1,500 + 10,500 = 46,500 units', 'Increased profit = $93,000 - $40,000'])
    expect(logicalLines('justify the use of the lockbox\nas shown below.\nDaily collections: 300 x $2,500 = $750,000'))
      .toEqual(['justify the use of the lockbox as shown below.', 'Daily collections: 300 x $2,500 = $750,000'])
  })
})
