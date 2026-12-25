import {
  Address,
  Asset,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { hex } from './engine.mjs'

const nativeAsset = Asset.native().contractId(Networks.TESTNET)

// This checks consistency between the signed request, the result metadata and the
// selected payout. Only a network lookup can independently confirm inclusion.
export function inspectReceipt(tx, raw, deployment) {
  const check = (ok) => {
    if (!ok) throw new Error('Receipt does not match the selected transaction')
  }
  const envelope = TransactionBuilder.fromXDR(raw.envelope, Networks.TESTNET)
  check(hex(envelope.hash()) === tx.hash)
  const sender = Keypair.fromPublicKey(envelope.source)
  check(envelope.signatures.some((sig) => sender.verify(envelope.hash(), sig.signature.value)))
  check(xdr.TransactionResult.fromXdr(raw.result, 'base64').result.type === 'txSuccess')
  const parsed = xdr.TransactionMeta.fromXdr(raw.meta, 'base64')
  const { contract, accounts } = deployment
  const op = envelope.operations[0]
  const categories = ['open', 'fund', 'tick', 'close', 'refund']
  if (!categories.includes(tx.name)) {
    check(['createAccounts', 'upload', 'deploy'].includes(tx.name))
    if (tx.name === 'deploy') check(scValToNative(parsed.value.sorobanMeta.returnValue) === contract)
    if (tx.name === 'upload')
      check(hex(scValToNative(parsed.value.sorobanMeta.returnValue)) === deployment.wasmHash)
    if (tx.name === 'createAccounts')
      check(accounts.every((a, i) => envelope.operations[i]?.destination === a))
    return { transfers: null }
  }
  check(envelope.operations.length === 1 && op.func.type === 'hostFunctionTypeInvokeContract')
  const call = op.func.value
  check(Address.fromScAddress(call.contractAddress).toString() === contract)
  check(new TextDecoder().decode(call.functionName.bytes) === tx.name)
  const id = scValToNative(call.args[0])
  const selectedRound = deployment.rounds?.find(r => r.txs.some(x => x.hash === tx.hash)) ?? deployment
  check(selectedRound.id === id)
  const events = parsed.value.operations[0].events
  const vaultEvent = events.find(
    (event) => event.contractId && StrKey.encodeContract(event.contractId.value) === contract,
  )
  check(vaultEvent)
  const topics = vaultEvent.body.value.topics.map(scValToNative)
  const result = scValToNative(vaultEvent.body.value.data)
  check(topics[1] === id)
  const expected = [0n, 0n, 0n, 0n, 0n]
  if (tx.name === 'open') {
    check(topics[0] === 'registered' && envelope.source === accounts[1])
    check(
      hex(result.terms) === hex(scValToNative(call.args[1])) &&
        hex(result.digest) === hex(scValToNative(call.args[2])),
    )
  } else if (tx.name === 'fund') {
    check(topics[0] === 'deposit' && result.slot === tx.slot && scValToNative(call.args[1]) === tx.slot)
    check(envelope.source === accounts[tx.slot] && result.amount === BigInt(tx.deposit))
    expected[tx.slot] = BigInt(tx.deposit)
  } else {
    if (tx.name === 'tick') {
      check(
        topics[0] === 'dividend' &&
          topics[2] === tx.period &&
          scValToNative(call.args[1]) + 1 === tx.period,
      )
    } else check(topics[0] === 'released' && result.cancelled === (tx.name === 'refund'))
    const returned = scValToNative(parsed.value.sorobanMeta.returnValue)
    check(tx.amounts.length === accounts.length && returned.length === accounts.length)
    tx.amounts.forEach((n, i) => {
      expected[i] = BigInt(n)
      check(returned[i] === expected[i] && result.amounts[i] === expected[i])
    })
  }
  const observed = expected.map(() => 0n)
  let transfers = 0
  for (const event of events) {
    const [name, from, to, unit] = event.body.value.topics.map(scValToNative)
    if (name !== 'transfer') continue
    check(StrKey.encodeContract(event.contractId.value) === nativeAsset && unit === 'native')
    const incoming = tx.name === 'fund'
    const i = accounts.indexOf(incoming ? from : to)
    const amount = scValToNative(event.body.value.data)
    check(i >= 0 && (incoming ? to : from) === contract && typeof amount === 'bigint' && amount > 0n)
    observed[i] += amount
    transfers++
  }
  check(expected.every((n, i) => n === observed[i]))
  return { transfers }
}
