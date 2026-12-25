import { Address, Networks, TransactionBuilder, scValToNative } from '@stellar/stellar-sdk'
import { strict as assert } from 'node:assert'

// Recover receipts if a fee payer disappeared after submitting, or a different
// caller advanced this deployment. No access to the original keys is needed.
export async function recoverJournal(api, session, known, capture) {
  const deployment = session.setup.find((tx) => tx.name === 'deploy')
  assert(deployment && session.contract)
  const filters = [{ type: 'contract', contractIds: [session.contract] }]
  const page = await api.getEvents({ startLedger: deployment.ledger, filters, limit: 100 })
  const seen = new Set(known)
  // The bounded pair emits far fewer than 100 events. Other activity is
  // ignored unless its confirmed transaction explicitly targets a known ID.
  for (const e of page.events) {
    if (e.inSuccessfulContractCall === false || seen.has(e.txHash)) continue
    const [name, id] = e.topic.map(scValToNative)
    if (!['deposit', 'observed', 'dividend', 'released', 'expired'].includes(name)) continue
    const r = session.rounds.find((r) => r.id === id)
    if (!r) continue
    assert.match(e.txHash, /^[a-f0-9]{64}$/)
    const res = await api.getTransaction(e.txHash)
    assert.equal(res.status, 'SUCCESS')
    assert.equal(res.ledger, e.ledger)
    const env = TransactionBuilder.fromXDR(res.envelopeXdr.toXdr('base64'), Networks.TESTNET)
    assert.equal(Buffer.from(env.hash()).toString('hex'), e.txHash)
    if (env.operations[0]?.func?.type !== 'hostFunctionTypeInvokeContract') continue
    const func = env.operations[0].func.value
    if (Address.fromScAddress(func.contractAddress).toString() !== session.contract) continue
    const method = new TextDecoder().decode(func.functionName.bytes)
    if (!['fund_ref', 'tick_ref', 'expire_ref', 'refund', 'close'].includes(method)) continue
    assert.equal(scValToNative(func.args[0]), id)
    const extra = {}
    if (method === 'fund_ref') {
      const data = scValToNative(e.value)
      extra.slot = scValToNative(func.args[1])
      assert.equal(data.slot, extra.slot)
      assert.equal(Buffer.from(scValToNative(func.args[2])).toString('hex'), r.commitment)
      extra.deposit = Number(data.amount)
    }
    if (method === 'tick_ref') extra.period = scValToNative(func.args[1]) + 1
    await capture(res, e.txHash, method, r.txs, extra)
    seen.add(e.txHash)
  }
}
