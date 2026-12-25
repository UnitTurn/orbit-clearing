import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { X, defaults, examples, calculate, kernel, digest, hex, pack } from '../src/engine.mjs'
import { backtest } from '../src/risk.mjs'
import { seal } from '../src/seal.mjs'
import { inspectReceipt } from '../src/receipt.mjs'
import { xdr, scValToNative, Networks, TransactionBuilder } from '@stellar/stellar-sdk'

const read = (name) => readFileSync(new URL('../' + name, import.meta.url))
const json = (name) => JSON.parse(read(name))
const wasm = kernel(read('wasm/settlement.wasm'))
const calc = (cfg) => calculate(wasm, cfg)

test('same P&L, different payout timing and no distribution of principal', () => {
  const [rec, high] = examples.map(calc)
  assert.deepEqual(
    rec.rows.map((r) => r.slice / X),
    [40, 20, 0, 10, 15, 7.5],
  )
  assert.deepEqual(
    high.rows.map((r) => r.slice / X),
    [80, 0, 0, 0, 20, 0],
  )
  assert.equal(rec.close.sweep / X, 7.5)
  assert.equal(high.close.sweep, 0)
  for (const result of [rec, high]) {
    assert.equal(result.close.profits[0], 30 * X)
    assert.ok(result.rows.every((r) => r.slice <= Math.max(r.available, 0)))
    assert.equal(
      result.close.totals.reduce((a, b) => a + b, 0),
      1200 * X,
    )
  }
})
test('adjustable weighted stake, 30% fixed, exact final release', () => {
  const t = calc({ ...defaults, boost: 125, quotes: [100] })
  assert.deepEqual(t.weights, [300000000, 166666667, 320000000, 213333333, 0])
  const changed = calc({ ...defaults, boost: 100, stake: 10, a: 60 })
  assert.deepEqual(changed.weights, [30 * X, 7 * X, 42 * X, 21 * X, 0])
  assert.equal(t.close.sweep, 50 * X)
})
test('price gaps and a profitable first payout followed by a drawdown', () => {
  const gap = calc(examples[2]),
    stop = calc(examples[3])
  assert.equal(gap.close.uncovered, 40 * X)
  assert.equal(gap.close.amounts[0], 960 * X)
  assert.equal(stop.close.cover, 75 * X)
  assert.equal(stop.close.profits[0], 10.5 * X)
  assert.equal(
    stop.close.amounts.slice(1, 4).reduce((a, b) => a + b, 0),
    25 * X,
  )
})
test('preflight rejects split orders and altered packets', async () => {
  assert.equal(calc({ ...defaults, order1: 150, order2: 150 }).admitted, false)
  assert.throws(() => pack({ ...defaults, boost: 151 }))
  assert.equal((await seal(defaults)).commitment, hex(await digest(pack(defaults))))
  await assert.rejects(() => seal(defaults, true), { name: 'OperationError' })
})
test('sample risk screen rejects concentrated gains even when the net result is positive', () => {
  const out = backtest(json('assets/sample.json'), 'tail')
  assert.equal(out.n, 30)
  assert.ok(out.blocked && out.pnl > 0 && out.flags.low && out.flags.dependent)
  assert.equal(out.longest, 18)
})
test('archived first dividend matches the signed Testnet envelope and actual token transfers', () => {
  const dir = 'evidence/run-1798178086064/'
  const session = json(dir + 'session.json')
  const tx = session.rounds[0].txs.find((r) => r.name === 'tick')
  const proof = json(dir + 'receipts.json')[tx.hash]
  const envelope = TransactionBuilder.fromXDR(proof.envelope, Networks.TESTNET)
  assert.equal(hex(envelope.hash()), tx.hash)
  assert.equal(xdr.TransactionResult.fromXdr(proof.result, 'base64').result.type, 'txSuccess')
  const metadata = xdr.TransactionMeta.fromXdr(proof.meta, 'base64').value
  const actual = [0, 0, 0, 0, 0]
  for (const ev of metadata.operations[0].events) {
    const [tag, from, to, token] = ev.body.value.topics.map(scValToNative)
    if (tag !== 'transfer') continue
    assert.equal(from, session.contract)
    assert.equal(token, 'native')
    const slot = session.accounts.indexOf(to)
    assert.ok(slot >= 0)
    actual[slot] += Number(scValToNative(ev.body.value.data))
  }
  assert.deepEqual(actual, calc(defaults).rows[0].shares)
  assert.deepEqual(actual, tx.amounts)
  assert.equal(inspectReceipt(tx, proof, session).transfers, 4)
  assert.throws(
    () => inspectReceipt({ ...tx, name: 'tick_ref' }, proof, session),
    /Receipt does not match/,
  )
  assert.throws(
    () => inspectReceipt(tx, proof, { ...session, rounds: [{ ...session.rounds[0], id: 2 }] }),
    /Receipt does not match/,
  )
  const altered = { ...tx, amounts: tx.amounts.map((amount, i) => (i === 0 ? amount + 1 : amount)) }
  assert.throws(() => inspectReceipt(altered, proof, session), /Receipt does not match/)
})
