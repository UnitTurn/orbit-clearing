// npm dependencies come from Orbit. No private-key inputs or key files.
// Run from any directory. --resume uses an unrelated temporary fee payer.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import assert from 'node:assert/strict'
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'
import { kernel } from '../../src/engine.mjs'
import {
  createServer,
  checkFeed,
  feedInfo,
  readReflector,
  simulateRead,
  u32,
  u64,
  RPC_URL,
  XLM,
} from './read.mjs'
import { replayRef } from './replay.mjs'
import { recoverJournal } from './recover.mjs'

const args = process.argv.slice(2)
const resume = args.includes('--resume')
const fresh = args.includes('--broadcast')
if (fresh === resume) {
  console.log(
    'No transactions sent. Pass --broadcast for a new paired Testnet run, or --resume to advance an already funded run.',
  )
  process.exit(0)
}
const suffix =
  args.find((x) => x.startsWith('--out='))?.slice(6) ??
  (fresh ? 'reflector-v2-' + Date.now() : 'reflector-v2')
if (!/^reflector-v2(?:-[a-z0-9-]+)?$/.test(suffix)) throw Error('Choose a reflector-v2 directory name')
const root = fileURLToPath(new URL('../../', import.meta.url))
const path = join(root, 'evidence', suffix)
const wasm = await readFile(join(root, 'wasm', 'orbit_ref_v2.wasm'))
const engine = kernel(await readFile(join(root, 'wasm', 'settlement.wasm')))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const network = Networks.TESTNET
const api = createServer()
const raw = async (name) => JSON.parse(await readFile(join(path, name + '.json'), 'utf8'))
const seed = [1000, 20, 48, 32, 100].map((n) => n * 1e7)
const encode = (n) => n.toXdr('base64')
const toAddress = (k) => new Address(k.publicKey()).toScVal()
const fmt = (t) => new Date(Number(t) * 1000).toISOString()
const log = (...a) => console.log(new Date().toISOString(), ...a)
const clean = (e) =>
  String(e?.message ?? e)
    .replace(/S[A-Z2-7]{55}/g, '[redacted]')
    .slice(0, 600)
const payer = Keypair.random()
const keys = resume ? [] : seed.map(() => Keypair.random())
const session = resume
  ? await raw('session')
  : {
      version: 2,
      network,
      rpcUrl: RPC_URL,
      asset: XLM,
      contract: null,
      wasmHash: sha(wasm),
      accounts: keys.map((k) => k.publicKey()),
      feed: feedInfo,
      t0: null,
      setup: [],
      rounds: [],
      finished: false,
    }
const receipts = resume ? await raw('receipts') : {}

async function save() {
  // Keep the visible archive self-contained even if a reader opens it mid-write.
  for (const [name, value] of [
    ['receipts', receipts],
    ['session', session],
  ]) {
    const file = join(path, name + '.json')
    await writeFile(file + '.tmp', JSON.stringify(value, null, 2) + '\n')
    await rename(file + '.tmp', file)
  }
}

async function retry(fn, limit = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn()
    } catch (err) {
      if (
        attempt >= limit ||
        err instanceof assert.AssertionError ||
        /HostError|Error\(Contract/.test(clean(err))
      )
        throw err
      log('Retry', attempt, clean(err))
      await pause(Math.min(12000, 1800 * attempt))
    }
  }
}
async function ledgerTime() {
  const { closeTime } = await retry(() => api.getLatestLedger())
  const n = Number(closeTime)
  assert(Number.isSafeInteger(n) && n > 0)
  return n
}
async function waitUntil(at) {
  for (;;) {
    const gap = at - (await ledgerTime())
    if (gap <= 0) return
    if (gap > 10) log('Waiting for ledger', fmt(at), gap, 'seconds')
    await pause(Math.max(1800, Math.min(300000, gap * 1000)))
  }
}
async function faucet() {
  const address = payer.publicKey()
  await retry(async () => {
    try {
      await api.getAccount(address)
      return
    } catch {}
    const res = await fetch('https://friendbot.stellar.org/?addr=' + address, {
      signal: AbortSignal.timeout(35000),
    })
    if (!res.ok) throw Error('Friendbot HTTP ' + res.status)
    await res.arrayBuffer()
  })
  await retry(() => api.getAccount(address))
}
async function send(key, op, name, group, extra = {}) {
  const prepared = await retry(async () => {
    const account = await api.getAccount(key.publicKey())
    const builder = new TransactionBuilder(account, { fee: '10000', networkPassphrase: network })
    for (const operation of [op].flat()) builder.addOperation(operation)
    const draft = builder.setTimeout(150).build()
    return name === 'createAccounts' ? draft : api.prepareTransaction(draft)
  })
  prepared.sign(key)
  const hash = Buffer.from(prepared.hash()).toString('hex')
  const sent = await retry(async () => {
    const response = await api.sendTransaction(prepared)
    if (response.status === 'TRY_AGAIN_LATER') throw Error('RPC busy')
    return response
  })
  const result = await retry(() =>
    api.pollTransaction(hash, { attempts: sent.status === 'ERROR' ? 5 : 45, sleepStrategy: () => 1300 }),
  )
  if (result.status !== 'SUCCESS')
    throw Error(
      'Unconfirmed ' +
        name +
        ' ' +
        hash +
        ' ' +
        result.status +
        ' ' +
        sent.status +
        ' ' +
        (sent.errorResult ? encode(sent.errorResult) : ''),
    )
  return capture(result, hash, name, group, extra)
}

async function capture(result, hash, name, group, extra) {
  const out = result.returnValue ? scValToNative(result.returnValue) : null
  const rawEvents = result.events.contractEventsXdr.flat()
  const tx = {
    name,
    hash,
    ledger: result.ledger,
    timestamp: Number(result.createdAt),
    eventCount: rawEvents.length,
    ...extra,
  }
  if (['tick_ref', 'close', 'expire_ref', 'refund'].includes(name)) tx.amounts = out.map(Number)
  receipts[hash] = {
    envelope: encode(result.envelopeXdr),
    result: encode(result.resultXdr),
    meta: encode(result.resultMetaXdr),
    events: rawEvents.map(encode),
  }
  group.push(tx)
  if (group !== session.setup && name !== 'open_ref')
    rebuild(session.rounds.find((r) => r.txs === group))
  await save()
  log(name, extra.slot ?? extra.period ?? '', tx.ledger, tx.hash)
  return { tx, out }
}
async function deploy() {
  const balances = ['3000', '400', '400', '400', '1000']
  await send(
    payer,
    keys.map((k, i) =>
      Operation.createAccount({ destination: k.publicKey(), startingBalance: balances[i] }),
    ),
    'createAccounts',
    session.setup,
  )
  const uploaded = await send(payer, Operation.uploadContractWasm({ wasm }), 'upload', session.setup)
  assert.equal(Buffer.from(uploaded.out).toString('hex'), session.wasmHash)
  const deployment = await send(
    payer,
    Operation.createCustomContract({
      address: new Address(payer.publicKey()),
      wasmHash: uploaded.out,
      constructorArgs: [new Address(XLM).toScVal(), xdr.ScVal.scvVec(keys.map(toAddress))],
    }),
    'deploy',
    session.setup,
  )
  session.contract = deployment.out
  await save()
  log('Deployed', session.contract)
}
const op = (r, method, ...params) => new Contract(session.contract).call(method, u32(r.id), ...params)
const view = async (r, name) =>
  (await retry(() => simulateRead(api, session.contract, name, u32(r.id)))).value
async function openAndFund() {
  let now = await ledgerTime()
  // Both opens need to be at least 300 seconds before the exact same boundary.
  // Leave a minimum of two minutes for opening both before that cutoff.
  if (now % 300 > 180) {
    await waitUntil(now - (now % 300) + 300)
    now = await ledgerTime()
  }
  session.t0 = now - (now % 300) + 600
  log('Scheduled paired rounds', session.t0, fmt(session.t0), 'to', fmt(session.t0 + 900))
  for (const mode of [0, 1]) {
    const r = { id: mode + 1, mode, t0: session.t0, status: 'funding', observations: [], txs: [] }
    session.rounds.push(r)
    const { tx, out } = await send(keys[1], op(r, 'open_ref', u32(mode), u64(r.t0)), 'open_ref', r.txs)
    assert(tx.timestamp + 300 <= r.t0 && r.t0 <= tx.timestamp + 600)
    const xdrBytes = await view(r, 'agreement')
    r.agreementXdr = Buffer.from(xdrBytes).toString('base64')
    r.commitment = Buffer.from(out).toString('hex')
    assert.equal(sha(xdrBytes), r.commitment)
    const manifest = scValToNative(xdr.ScVal.fromXdr(xdrBytes))
    assert.equal(manifest.vault, session.contract)
    assert.equal(manifest.feed, feedInfo.contract)
    assert.equal(manifest.token, XLM)
    assert.deepEqual(manifest.actors, session.accounts)
    assert.equal(manifest.id, r.id)
    assert.equal(manifest.mode, r.mode)
    assert.equal(manifest.t0, BigInt(r.t0))
    assert.deepEqual(manifest.sizes, [100, 100, 50])
    assert.equal(manifest.rate, mode === 0 ? 50 : 100)
    await save()
  }
  for (const r of session.rounds) {
    for (const slot of [1, 2, 3, 4, 0]) {
      const packet = nativeToScVal(Buffer.from(r.commitment, 'hex'))
      const { tx } = await send(keys[slot], op(r, 'fund_ref', u32(slot), packet), 'fund_ref', r.txs, {
        slot,
        deposit: seed[slot],
      })
      assert(tx.timestamp < r.t0 - 30)
    }
    const state = await view(r, 'round')
    assert.equal(state.funded, 31)
    assert.equal(state.phase, 1)
    assert.equal(state.due, BigInt(r.t0 + 300))
    r.status = 'active'
    await save()
    log('Fully funded', r.id, 'first due', fmt(state.due))
  }
}

function event(tx, name, id) {
  const raw = receipts[tx.hash]
  const meta = xdr.TransactionMeta.fromXdr(raw.meta, 'base64').value
  const found = meta.operations[0].events
    .filter((e) => e.contractId && StrKey.encodeContract(e.contractId.value) === session.contract)
    .map((e) => ({
      topics: e.body.value.topics.map(scValToNative),
      data: scValToNative(e.body.value.data),
    }))
    .filter((e) => e.topics[0] === name && e.topics[1] === id)
  assert.equal(found.length, 1, 'Expected one ' + name + ' event')
  return found[0]
}
function rebuild(r) {
  r.observations = []
  r.status = r.txs.filter((t) => t.name === 'fund_ref').length === 5 ? 'active' : 'funding'
  for (const tx of r.txs) {
    if (tx.name === 'tick_ref') {
      const { topics, data: o } = event(tx, 'observed', r.id)
      const { data: d } = event(tx, 'dividend', r.id)
      const period = tx.period
      assert.equal(topics[2], period)
      assert.equal(o.feed, feedInfo.contract)
      const first = { timestamp: Number(o.t_prev), price: String(o.p_prev) }
      const next = { timestamp: Number(o.t_next), price: String(o.p_next) }
      if (period === 1) r.observations.push(first)
      assert.deepEqual(first, r.observations.at(-1))
      assert.equal(next.timestamp, r.t0 + 300 * period)
      assert(tx.timestamp >= next.timestamp && tx.timestamp < next.timestamp + 3600)
      r.observations.push(next)
      const step = replayRef(engine, r).steps.at(-1)
      assert.equal(step.period, period)
      assert.equal(step.size, o.size)
      assert.equal(step.q, o.q)
      assert.equal(step.delta, Number(o.delta))
      assert.equal(step.gross, Number(d.gross))
      assert.equal(step.peak, Number(d.peak))
      assert.equal(step.paid, Number(d.paid))
      assert.equal(step.stop, d.stopped)
      assert.deepEqual(step.amounts, tx.amounts)
      assert.deepEqual(step.amounts, d.amounts.map(Number))
      r.status = step.stop ? 'stopped' : period === 3 ? 'matured' : 'active'
    }
    if (tx.name === 'close' || tx.name === 'expire_ref') {
      r.status = tx.name === 'close' ? 'closed' : 'expired'
      r.summary = replayRef(engine, r)
      assert.deepEqual(r.summary.release, tx.amounts)
      assert.deepEqual(event(tx, 'released', r.id).data.amounts.map(Number), tx.amounts)
    }
    if (tx.name === 'refund') r.status = 'refunded'
  }
}

// Reconcile the local journal with the chain on every step. No fallback to a
// last-price sample, and no substitution after a timeout.
async function advance(r) {
  const s = await view(r, 'round')
  const i = r.txs.filter((tx) => tx.name === 'tick_ref').length
  assert.equal(
    s.index,
    i,
    'Ledger ahead of journal. Recover missing confirmed transactions before advancing.',
  )
  assert.equal(Buffer.from(s.digest).toString('hex'), r.commitment)
  const due = Number(s.due)
  let name,
    params = [],
    extra = {}
  if (s.phase === 2 || s.phase === 3) name = 'close'
  else if (s.phase === 0) {
    if ((await ledgerTime()) < due) return due
    name = 'refund'
  } else {
    assert.equal(s.phase, 1)
    assert.equal(due, r.t0 + (i + 1) * 300)
    const now = await ledgerTime()
    if (now < due) return due
    if (now < due + 3600) {
      if (!i) await readReflector({ timestamp: r.t0, server: api })
      await readReflector({ timestamp: due, server: api })
      name = 'tick_ref'
      extra = { period: i + 1 }
    } else name = 'expire_ref'
    params = [u32(i)]
  }
  await send(payer, op(r, name, ...params), name, r.txs, extra)
  log('Round', r.id, r.status, r.observations.at(-1) || '', r.summary?.net ?? '')
  return 0
}

async function settle() {
  const active = () =>
    session.rounds.filter((r) => !['closed', 'expired', 'refunded'].includes(r.status))
  while (active().length) {
    let next = Infinity
    for (const r of active()) {
      try {
        next = Math.min(next, await advance(r))
      } catch (err) {
        if (err instanceof assert.AssertionError) throw err
        log('Not advanced', r.id, clean(err))
        next = Math.min(next, Math.floor(Date.now() / 1000) + 15)
      }
    }
    if (active().length && next > 0) await waitUntil(next)
  }
  session.finished = session.rounds.length === 2 && session.rounds.every((r) => r.status === 'closed')
  if (session.finished) {
    const [a, b] = session.rounds
    assert.deepEqual(a.observations, b.observations, 'Oracle values diverged across the two rounds')
  }
  await save()
  log('Completed', session.finished, path)
}

async function main() {
  assert.equal((await retry(() => api.getNetwork())).passphrase, network)
  assert.equal(session.network, network)
  assert.equal(session.asset, Asset.native().contractId(network))
  assert.equal(session.wasmHash, sha(wasm))
  if (resume) {
    assert(session.contract && session.rounds.length > 0)
    for (const r of session.rounds) rebuild(r)
    if (session.rounds.every((r) => r.status === 'closed')) {
      await settle()
      return
    }
    assert.equal(sha(await api.getContractWasmByContractId(session.contract)), session.wasmHash)
    const known = () => session.rounds.flatMap((r) => r.txs.map((tx) => tx.hash))
    await retry(() => recoverJournal(api, session, known(), capture))
    if (session.rounds.every((r) => ['closed', 'expired', 'refunded'].includes(r.status))) {
      await settle()
      return
    }
  } else {
    await checkFeed(api)
    await mkdir(path)
  }
  await faucet()
  if (fresh) {
    await deploy()
    await openAndFund()
  }
  await settle()
}
main().catch((err) => {
  console.error('Stopped', clean(err), err.stack?.split('\n').slice(1, 4).join('\n'))
  process.exitCode = 1
})
