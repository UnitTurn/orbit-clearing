// An offline, read-only walkthrough of the two archived Soroban rounds.
// Never queries the network. This checks local consistency, not ledger inclusion.
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { kernel, X } from '../src/engine.mjs'
import { compareTerms, checkedArchive, sample, sum, deposits } from '../src/oracle-model.mjs'
import { verifyRefReceipt } from '../src/ref-receipt.mjs'

const bytes = (name) => readFileSync(new URL('../' + name, import.meta.url))
const engine = kernel(bytes('wasm/settlement.wasm'))
const archive = (name) => JSON.parse(bytes('evidence/reflector-v2/' + name + '.json'))
const names = ['Recurring 50%', 'New highs 100%', 'At close (local)']
const format = (plans) =>
  plans.map((plan, i) => ({
    rule: names[i],
    pnl: plan.gross / X,
    paidEarly: plan.paid / X,
    profitAtClose: plan.topUp / X,
    collateralUsed: plan.bondUsed / X,
    treasuryNet: plan.net[0] / X,
    backersNet: plan.backers / X,
    returned: sum(plan.totalReceived) / X,
  }))
const plans = compareTerms(engine, sample)
console.log('Break-even example / four historical observations / local calculation in test XLM')
console.table(format(plans))
assert.deepEqual(
  plans.map((p) => p.bondUsed),
  [20 * X, 40 * X, 0],
)
const book = archive('session')
const pair = checkedArchive(engine, book)
assert.ok(pair, 'Expected two completed Testnet rounds in the published archive')
console.log('Testnet / ' + book.contract + ' / ' + new Date(book.t0 * 1000).toISOString())
console.table(format(pair.plans))
const receipts = archive('receipts')
for (const [i, round] of pair.rounds.entries()) {
  const { net, steps } = pair.plans[i]
  assert.equal(sum(net), 0)
  console.log(names[i] + ' / five net positions in test XLM: ' + net.map((x) => x / X).join(', '))
  assert.equal(sum(round.txs.filter((x) => x.name === 'fund_ref').map((x) => x.deposit)), sum(deposits))
  assert.ok(steps.length === 3 || steps.at(-1).stop)
  // Include the signed agreement, one scheduled observation and the final transfer.
  const tick =
    round.txs.find((t) => t.name === 'tick_ref' && t.amounts.some((v) => v > 0)) ??
    round.txs.find((t) => t.name === 'tick_ref')
  for (const row of [
    round.txs.find((t) => t.name === 'open_ref'),
    tick,
    round.txs.find((t) => t.name === 'close'),
  ]) {
    const checked = await verifyRefReceipt(book, round, row, receipts[row.hash])
    assert.equal(checked.ok, true)
    console.log('  ' + row.name + ' / ' + checked.count + ' transfers / ' + row.hash)
  }
}
console.log(
  'Paired replay and selected archived receipts agree. To confirm inclusion, use Check RPC in the app.',
)
