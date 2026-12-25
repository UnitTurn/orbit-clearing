// A read-only summary for someone following a round or taking over the CLI.
// By default only reads the bundled JSON and WASM. --live uses unsigned RPC calls.
import { readFile } from 'node:fs/promises'
import { Address, Networks } from '@stellar/stellar-sdk'
import { kernel } from '../../src/engine.mjs'
import { createServer, readRefState, simulateRead, u32, XLM } from './read.mjs'
import { replayRef } from './replay.mjs'

const dir = process.argv.find((x) => x.startsWith('--out='))?.slice(6) || 'reflector-v2'
if (!/^reflector-v2(?:-[a-z0-9-]+)?$/.test(dir)) throw Error('Invalid session directory')
const read = (file) => readFile(new URL('../../' + file, import.meta.url))
const session = JSON.parse(await read('evidence/' + dir + '/session.json'))
if (session.network !== Networks.TESTNET || session.asset !== XLM || session.version !== 2)
  throw Error('Expected Orbit V2 Testnet session')
const engine = kernel(await read('wasm/settlement.wasm'))
const live = process.argv.includes('--live')
const api = live ? createServer() : null
const fmt = (sec) => new Date(Number(sec) * 1000).toISOString()
const amount = (n) => Number(n) / 10_000_000
const states = ['funding', 'active', 'matured', 'stopped', 'closed', 'refunded', 'expired']
const output = {
  contract: session.contract,
  t0: session.t0 ? fmt(session.t0) : null,
  unit: 'test XLM',
  rounds: [],
}
for (const r of session.rounds) {
  const result = {
    id: r.id,
    mode: r.mode === 0 ? 'recurring' : 'high-water',
    archived: r.status,
    confirmedTransactions: r.txs.length,
    observations: r.observations,
  }
  if (r.status === 'closed' || r.status === 'expired') {
    const replay = replayRef(engine, r)
    result.gross = amount(replay.steps.at(-1)?.gross ?? 0)
    result.earlyPayments = amount(replay.paid)
    result.collateralDrawn = amount(replay.bondUsed)
    result.net = replay.net.map(amount)
  }
  if (live) {
    const { ledger, value } = await simulateRead(api, session.contract, 'round', u32(r.id))
    const ref = await readRefState(session.contract, r.id, { server: api })
    result.onChain = {
      ledger,
      phase: states[value.phase],
      fundedMask: value.funded,
      settledPeriods: value.index,
      gross: amount(value.gross),
      paidIncludingClose: amount(value.paid),
      lastPrice: ref.prev_price,
      lastTimestamp: ref.prev_time || null,
    }
    if (value.phase === 1) {
      result.onChain.nextDue = fmt(value.due)
      result.onChain.expiry = fmt(value.due + 3600n)
    } else if (value.phase === 0) result.onChain.fundBefore = fmt(value.due)
  }
  output.rounds.push(result)
}
if (live && session.contract) {
  const { ledger, value } = await simulateRead(
    api,
    XLM,
    'balance',
    new Address(session.contract).toScVal(),
  )
  output.onChainBalance = { ledger, amount: amount(value) }
}
console.log(JSON.stringify(output, null, 2))
