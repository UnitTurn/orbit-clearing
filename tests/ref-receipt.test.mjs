import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { rpc, scValToNative, xdr } from '@stellar/stellar-sdk'
import { confirmRefReceipt, verifyRefReceipt } from '../src/ref-receipt.mjs'

const file = (name) => new URL('../evidence/reflector-v2/' + name + '.json', import.meta.url)
const read = (name) => JSON.parse(readFileSync(file(name)))
const book = existsSync(file('session')) && read('session')
const ready = { skip: book?.finished ? false : 'Waiting for the V2 Testnet archive' }
const round = book?.finished && book.rounds[0]
const receipts = book?.finished && read('receipts')
const find = (name) => round.txs.find((row) => row.name === name)

test('reference verifier never silently accepts an unknown or V1-only method', async () => {
  await assert.rejects(verifyRefReceipt(null, null, { name: 'tick' }, null), { code: 'UNSUPPORTED' })
  await assert.rejects(verifyRefReceipt(null, null, { name: 'other' }, null), { code: 'UNSUPPORTED' })
})

test(
  'open_ref binds both rates and rejects an agreement copied from the other round',
  ready,
  async () => {
    const recurring = book.rounds.find((r) => r.mode === 0)
    const high = book.rounds.find((r) => r.mode === 1)
    for (const r of [recurring, high]) {
      const open = r.txs.find((row) => row.name === 'open_ref')
      const raw = receipts[open.hash]
      const agreement = Buffer.from(r.agreementXdr, 'base64')
      const digest = createHash('sha256').update(agreement).digest('hex')
      assert.equal(digest, r.commitment)
      const fields = scValToNative(xdr.ScVal.fromXdr(agreement))
      assert.equal(fields.rate, r.mode === 0 ? 50 : 100)
      const start = await verifyRefReceipt(book, r, open, raw)
      assert.equal(start.count, 0)
      const other = r === high ? recurring : high
      const wrong = { ...r, agreementXdr: other.agreementXdr }
      await assert.rejects(verifyRefReceipt(book, wrong, open, raw), { code: 'MISMATCH' })
    }
  },
)

test('V2 selected deposit, observation and release match the signed archive', ready, async () => {
  const fund = find('fund_ref')
  const deposit = await verifyRefReceipt(book, round, fund, receipts[fund.hash])
  assert.equal(deposit.count, 1)
  assert.equal(deposit.transfers[fund.slot], fund.deposit)
  const tick = find('tick_ref')
  const step = await verifyRefReceipt(book, round, tick, receipts[tick.hash])
  assert.equal(step.ok, true)
  assert.deepEqual(step.observation.current, round.observations[1])
  assert.deepEqual(step.transfers, round.summary.steps[0].amounts)
  assert.equal(step.count, step.transfers.filter((n) => n > 0).length)
  const close = find('close')
  const release = await verifyRefReceipt(book, round, close, receipts[close.hash])
  assert.deepEqual(release.transfers, round.summary.release)
  assert.equal(release.confirmed, undefined)
})

test('V2 rejects mismatched price, period, transfer, result and round', ready, async () => {
  const tick = find('tick_ref')
  const raw = receipts[tick.hash]
  const wrongPrice = structuredClone(round)
  wrongPrice.observations[1].price = String(BigInt(round.observations[1].price) + 1n)
  const wrongAmount = { ...tick, amounts: tick.amounts.map((n, i) => n + (i === 0 ? 1 : 0)) }
  const mismatch = { code: 'MISMATCH' }
  await assert.rejects(verifyRefReceipt(book, wrongPrice, tick, raw), mismatch)
  await assert.rejects(verifyRefReceipt(book, round, { ...tick, period: 2 }, raw), mismatch)
  await assert.rejects(verifyRefReceipt(book, round, wrongAmount, raw), mismatch)
  const altResult = receipts[find('close').hash].result
  await assert.rejects(verifyRefReceipt(book, round, tick, { ...raw, result: altResult }), mismatch)
  await assert.rejects(verifyRefReceipt(book, { ...round, id: round.id + 1 }, tick, raw), mismatch)
})

test(
  'RPC check requires matching Testnet result, ledger and XDR, and reports unavailable history',
  ready,
  async (t) => {
    const row = find('close')
    const raw = receipts[row.hash]
    const response = {
      status: 'SUCCESS',
      ledger: row.ledger,
      createdAt: row.timestamp,
      envelopeXdr: xdr.TransactionEnvelope.fromXdr(raw.envelope, 'base64'),
      resultXdr: xdr.TransactionResult.fromXdr(raw.result, 'base64'),
      resultMetaXdr: xdr.TransactionMeta.fromXdr(raw.meta, 'base64'),
    }
    const lookup = t.mock.method(rpc.Server.prototype, 'getTransaction', async () => response)
    const check = () => confirmRefReceipt(book, row, raw)
    assert.equal((await check()).confirmed, true)
    assert.equal(lookup.mock.calls[0].arguments[0], row.hash)
    // Different Core instances may order ledger changes differently or omit
    // diagnostics. Neither difference may hide a real payment discrepancy.
    const alternate = xdr.TransactionMeta.fromXdr(raw.meta, 'base64')
    alternate.value.operations[0].changes.reverse()
    alternate.value.diagnosticEvents.length = 0
    lookup.mock.mockImplementation(async () => ({ ...response, resultMetaXdr: alternate }))
    assert.equal((await check()).confirmed, true)
    alternate.value.operations[0].events.reverse()
    await assert.rejects(check(), { code: 'MISMATCH' })
    alternate.value.operations[0].events.reverse()
    alternate.value.operations[0].changes.pop()
    await assert.rejects(check(), { code: 'MISMATCH' })
    lookup.mock.mockImplementation(async () => ({ ...response, ledger: row.ledger + 1 }))
    await assert.rejects(check(), { code: 'MISMATCH' })
    lookup.mock.mockImplementation(async () => ({ status: 'NOT_FOUND' }))
    await assert.rejects(check(), { code: 'NOT_FOUND' })
    lookup.mock.mockImplementation(async () => {
      throw Error('offline')
    })
    await assert.rejects(check(), { code: 'RPC_UNAVAILABLE' })
  },
)
