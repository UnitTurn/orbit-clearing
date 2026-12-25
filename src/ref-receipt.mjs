import {
  Address,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  hash,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { hex, X } from './engine.mjs'
import { createServer, feedInfo, XLM } from '../scripts/reflector/read.mjs'
import { sizes } from '../scripts/reflector/replay.mjs'

const deposits = [1000, 20, 48, 32, 100].map((n) => n * X)
const networkId = hex(hash(new TextEncoder().encode(Networks.TESTNET)))
const methods = new Map([
  ['open_ref', 3],
  ['fund_ref', 3],
  ['tick_ref', 2],
  ['close', 1],
  ['refund', 1],
  ['expire_ref', 2],
])

function failure(code, message) {
  return Object.assign(new Error(message), { code })
}
function check(ok, part) {
  if (!ok) throw failure('MISMATCH', 'Receipt mismatch in ' + part)
}
function sameAmounts(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === 5 &&
    expected.every((n, i) => BigInt(n) === BigInt(actual[i]))
  )
}

// A source signature authenticates the request, not the execution result. Check
// the operation's result commitment against the return value and events from
// the same metadata. Ledger inclusion is a separate, opt-in RPC check below.
function unpack(book, round, row, raw) {
  check(book.version === 2 && book.network === Networks.TESTNET && book.asset === XLM, 'network')
  check(
    Object.entries(feedInfo).every(([k, v]) => book.feed[k] === v),
    'oracle',
  )
  check(book.accounts.length === 5 && new Set(book.accounts).size === 5, 'participants')
  check(round.t0 === book.t0 && round.t0 % 300 === 0 && [0, 1].includes(round.mode), 'terms')
  const selected = round.txs.find((item) => item.hash === row.hash)
  check(
    selected?.name === row.name && selected.ledger === row.ledger && selected.timestamp === row.timestamp,
    'round',
  )
  const tx = TransactionBuilder.fromXDR(raw.envelope, Networks.TESTNET)
  const id = tx.hash()
  const key = Keypair.fromPublicKey(tx.source)
  check(hex(id) === row.hash && tx.signatures.some((s) => key.verify(id, s.signature.value)), 'signature')
  const [op] = tx.operations
  check(
    tx.operations.length === 1 &&
      (!op.source || op.source === tx.source) &&
      op.func.type === 'hostFunctionTypeInvokeContract',
    'invocation',
  )
  const call = op.func.value
  const args = call.args.map(scValToNative)
  check(
    Address.fromScAddress(call.contractAddress).toString() === book.contract &&
      new TextDecoder().decode(call.functionName.bytes) === row.name &&
      args.length === methods.get(row.name) &&
      args[0] === round.id,
    'contract or call',
  )
  const result = xdr.TransactionResult.fromXdr(raw.result, 'base64').result
  check(result.type === 'txSuccess' && result.results.length === 1, 'transaction result')
  const invocation = result.results[0].tr.invokeHostFunctionResult
  const meta = xdr.TransactionMeta.fromXdr(raw.meta, 'base64').value
  const events = meta.operations[0].events
  check(
    meta.operations.length === 1 &&
      events.length === row.eventCount &&
      raw.events.length === events.length &&
      events.every((event, i) => event.toXdr('base64') === raw.events[i]),
    'event archive',
  )
  const returnValue = meta.sorobanMeta.returnValue ?? xdr.ScVal.scvVoid()
  const outcome = new xdr.InvokeHostFunctionSuccessPreImage({ returnValue, events })
  check(
    invocation.type === 'invokeHostFunctionSuccess' &&
      hex(hash(outcome.toXdr())) === hex(invocation.success.value),
    'operation result',
  )
  const decoded = events
    .filter((e) => e.type.name === 'contract')
    .map((e) => ({
      contract: e.contractId && StrKey.encodeContract(e.contractId.value),
      topics: e.body.value.topics.map(scValToNative),
      data: scValToNative(e.body.value.data),
    }))
  function event(name, period) {
    const matches = decoded.filter((ev) => ev.contract === book.contract && ev.topics[0] === name)
    check(matches.length === 1, name)
    const { topics, data } = matches[0]
    check(
      topics[1] === round.id && topics.length === (period == null ? 2 : 3) && topics[2] === period,
      name + ' topics',
    )
    return data
  }
  return { source: tx.source, args, event, decoded, returned: scValToNative(returnValue) }
}

// The V2 contract hashes the complete canonical Agreement, not its compact
// ten-byte header. Check the signed arguments and both representations.
function checkOpening(book, round, row, args, registered, returned) {
  const { id, mode, t0, commitment, agreementXdr } = round
  const rate = mode === 0 ? 50 : 100
  const expected = Uint8Array.of(2, mode, rate, 120, 3, 60, 60, 20, 48, 0)
  check(
    args[1] === mode &&
      args[2] === BigInt(t0) &&
      t0 >= row.timestamp + 300 &&
      t0 <= row.timestamp + 600 &&
      hex(registered.terms) === hex(expected),
    'registered terms',
  )
  const agreement = xdr.ScVal.fromXdr(agreementXdr, 'base64')
  check(
    agreement.toXdr('base64') === agreementXdr &&
      hex(hash(agreement.toXdr())) === commitment &&
      hex(registered.digest) === commitment &&
      hex(returned) === commitment,
    'agreement XDR',
  )
  const a = scValToNative(agreement)
  check(
    a.version === 2 &&
      a.id === id &&
      a.mode === mode &&
      a.rate === rate &&
      hex(a.network) === networkId &&
      a.vault === book.contract &&
      a.token === XLM &&
      a.actors.length === 5 &&
      book.accounts.every((key, i) => key === a.actors[i]) &&
      sameAmounts(a.deposits, deposits),
    'agreement parties',
  )
  check(
    a.feed === feedInfo.contract &&
      a.asset === feedInfo.asset &&
      a.base === feedInfo.base &&
      a.decimals === feedInfo.decimals &&
      a.resolution === feedInfo.resolution &&
      a.t0 === BigInt(t0) &&
      a.deposit_until === BigInt(t0 - 30) &&
      a.window === 3600n &&
      a.expiry === 'last_done',
    'agreement schedule',
  )
  check(
    a.sizes.length === sizes.length &&
      sizes.every((size, i) => a.sizes[i] === size) &&
      a.direction === 'Up' &&
      a.cost === 60 &&
      a.tie === 60 &&
      a.pool_bps === 3000 &&
      a.stop_bps === 1000 &&
      a.multiplier === 120 &&
      a.first_loss === false,
    'agreement policy',
  )
}

function readObservation(round, row, observed, dividend) {
  const i = row.period - 1
  const step = round.summary.steps[i]
  const previous = round.observations[i]
  const current = round.observations[i + 1]
  const { t_prev, p_prev, t_next, p_next, size, q, delta } = observed
  check(
    observed.feed === feedInfo.contract &&
      previous.timestamp === round.t0 + i * 300 &&
      current.timestamp === previous.timestamp + 300 &&
      current.timestamp <= row.timestamp &&
      row.timestamp < current.timestamp + 3600 &&
      t_prev === BigInt(previous.timestamp) &&
      t_next === BigInt(current.timestamp) &&
      p_prev > 0n &&
      p_next > 0n &&
      String(p_prev) === previous.price &&
      String(p_next) === current.price,
    'scheduled prices',
  )
  check(
    size === sizes[i] &&
      q === (p_next > p_prev ? 100 : p_next < p_prev ? 0 : 60) &&
      delta === BigInt(size * (q - 60) * (X / 100)),
    'leg payoff',
  )
  check(
    step.period === row.period &&
      step.size === size &&
      step.q === q &&
      BigInt(step.delta) === delta &&
      dividend.stopped === step.stop &&
      ['gross', 'paid', 'peak'].every((k) => dividend[k] === BigInt(step[k])) &&
      sameAmounts(step.amounts, row.amounts) &&
      step.cut === row.amounts.reduce((a, b) => a + b, 0),
    'dividend summary',
  )
  return { period: row.period, previous, current, q, delta: Number(delta) }
}

function inspect(book, round, row, raw) {
  const { source, args, event, decoded, returned } = unpack(book, round, row, raw)
  const incoming = row.name === 'fund_ref'
  const expected = [0, 0, 0, 0, 0]
  let observation
  if (row.name === 'open_ref') {
    check(source === book.accounts[1], 'strategist')
    checkOpening(book, round, row, args, event('registered'), returned)
  } else if (incoming) {
    const deposit = event('deposit')
    check(
      args[1] === row.slot &&
        deposit.slot === row.slot &&
        source === book.accounts[row.slot] &&
        hex(args[2]) === round.commitment &&
        row.timestamp < round.t0 - 30 &&
        row.deposit === deposits[row.slot] &&
        deposit.amount === BigInt(row.deposit),
      'deposit',
    )
    expected[row.slot] = row.deposit
  } else {
    check(
      row.amounts.length === 5 && row.amounts.every((v) => Number.isSafeInteger(v) && v >= 0),
      'amounts',
    )
    let payout
    if (row.name === 'tick_ref') {
      check(args[1] + 1 === row.period && args[1] < sizes.length, 'period')
      payout = event('dividend', row.period)
      observation = readObservation(round, row, event('observed', row.period), payout)
    } else {
      payout = event('released')
      if (row.name === 'expire_ref') {
        const expired = event('expired')
        check(
          expired.index === args[1] &&
            expired.deadline <= BigInt(row.timestamp) &&
            expired.deadline === BigInt(round.t0 + 300 * (args[1] + 1) + 3600),
          'expiry',
        )
      }
      check(payout.cancelled === (row.name === 'refund'), 'release status')
      if (row.name === 'close') check(sameAmounts(round.summary.release, row.amounts), 'final summary')
    }
    check(
      sameAmounts(returned, row.amounts) && sameAmounts(payout.amounts, row.amounts),
      'payment result',
    )
    row.amounts.forEach((n, i) => {
      expected[i] = n
    })
  }

  const transfers = expected.map(() => 0)
  let count = 0
  for (const { contract, topics, data } of decoded) {
    const [tag, from, to, asset] = topics
    if (tag !== 'transfer') continue
    const slot = book.accounts.indexOf(incoming ? from : to)
    check(
      contract === XLM &&
        asset === 'native' &&
        (incoming ? to : from) === book.contract &&
        slot >= 0 &&
        transfers[slot] === 0 &&
        typeof data === 'bigint' &&
        data > 0n &&
        data === BigInt(expected[slot]),
      'native SAC transfer',
    )
    transfers[slot] = Number(data)
    count++
  }
  check(sameAmounts(transfers, expected), 'native SAC totals')
  return { ok: true, transfers, count, ledger: row.ledger, observation }
}

export async function verifyRefReceipt(book, round, row, xdrRecord) {
  if (!methods.has(row?.name)) throw failure('UNSUPPORTED', 'Unsupported reference round operation')
  try {
    return inspect(book, round, row, xdrRecord)
  } catch (error) {
    if (error.code === 'MISMATCH') throw error
    throw failure('MISMATCH', 'Could not decode reference receipt')
  }
}

// Stellar Core can emit the same ledger entry changes in a different order
// and attach provider-specific diagnostics. Compare copies, keeping every
// change (including duplicates) and the exact ordered payment events intact.
// https://github.com/stellar/stellar-core/blob/master/docs/software/commands.md
function comparableMeta(base64) {
  const meta = xdr.TransactionMeta.fromXdr(base64, 'base64')
  check(meta.type === 'v4' && meta.value.operations.length === 1, 'metadata version')
  const value = meta.value
  value.diagnosticEvents.length = 0
  const changes = value.operations[0].changes
  const encoded = new Map(changes.map((x) => [x, x.toXdr('base64')]))
  changes.sort((a, b) => (encoded.get(a) < encoded.get(b) ? -1 : encoded.get(a) > encoded.get(b) ? 1 : 0))
  return meta.toXdr('base64')
}

export async function confirmRefReceipt(book, row, xdrRecord) {
  const round = book.rounds.find((r) => r.txs.some((tx) => tx.hash === row.hash))
  const local = await verifyRefReceipt(book, round, row, xdrRecord)
  let remote
  try {
    remote = await createServer().getTransaction(row.hash)
  } catch {
    throw failure('RPC_UNAVAILABLE', 'Stellar Testnet RPC unavailable')
  }
  if (remote?.status === 'NOT_FOUND') throw failure('NOT_FOUND', 'Transaction unavailable in RPC history')
  check(
    remote?.status === 'SUCCESS' &&
      remote.ledger === row.ledger &&
      Number(remote.createdAt) === row.timestamp &&
      remote.envelopeXdr?.toXdr('base64') === xdrRecord.envelope &&
      remote.resultXdr?.toXdr('base64') === xdrRecord.result &&
      remote.resultMetaXdr &&
      comparableMeta(remote.resultMetaXdr.toXdr('base64')) === comparableMeta(xdrRecord.meta),
    'Testnet RPC',
  )
  return { ...local, confirmed: true }
}
