import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { kernel, X } from '../src/engine.mjs'
import { compareTerms, sample, parseClaim, priceText, sum } from '../src/oracle-model.mjs'
import { simulateRate } from '../scripts/reflector/replay.mjs'
import { landing } from '../src/preferences.mjs'
import { previewWindow } from '../src/recent-quotes.mjs'

const e = kernel(readFileSync(new URL('../wasm/settlement.wasm', import.meta.url)))
test('the live preview refuses stale and missing quotes, and skips legs after a stop', () => {
  const readings = sample.observations.map((o, i) => ({ ...o, price: String(10 - i) }))
  const end = readings.at(-1).timestamp
  assert.throws(() => previewWindow(e, readings, end + 601), { code: 'STALE' })
  assert.throws(() => previewWindow(e, readings.slice(1), end))
  const v = previewWindow(e, readings, end)
  assert.ok(v.skipped)
  assert.equal(v.plans[0].gross, -120 * X)
  assert.equal(v.active.observations.length, 3)
})
test('the local break-even example separates gross collateral from backer net', () => {
  const plans = compareTerms(e, sample)
  assert.deepEqual(
    plans.map((p) => [p.gross, p.bondUsed, p.backers, p.net[0]]),
    [
      [0, 20 * X, -52307692, 6 * X],
      [0, 40 * X, -104615385, 12 * X],
      [0, 0, 0, 0],
    ],
  )
  assert.equal(landing('?lang=en').view, 4)
  assert.equal(landing('?case=gap').view, 0)
  assert.equal(landing('?view=oracle&source=settled').view, 4)
})
test('rate sensitivity changes only the local recurring share and preserves escrow', () => {
  const p = simulateRate(e, sample, 25)
  assert.equal(p.paid, 10 * X)
  assert.equal(p.bondUsed, 10 * X)
  assert.equal(sum(p.totalReceived), 1200 * X)
  assert.throws(() => simulateRate(e, sample, 101))
  assert.deepEqual(simulateRate(e, sample, 50).net, compareTerms(e, sample)[0].net)
  const down = {
    ...sample,
    observations: sample.observations.slice(0, 3).map((o, i) => ({ ...o, price: String(3 - i) })),
  }
  assert.equal(compareTerms(e, down)[2].net[0], -20 * X)
})
test('no floating point conversion of raw oracle values or claim inputs', () => {
  assert.equal(priceText(sample.observations[0].price, true), '49,675.06000473429890')
  assert.equal(parseClaim('20.0000001'), 20 * X + 1)
  for (const v of ['-1', '100.1', '1e-7', '0.00000001', 'NaN', '']) assert.equal(parseClaim(v), null)
})
