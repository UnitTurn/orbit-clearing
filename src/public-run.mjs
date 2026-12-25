// Testnet only. Secret keys stay in this function, never in evidence or browser storage.
import {
  rpc,
  Keypair,
  Operation,
  TransactionBuilder,
  Networks,
  Contract,
  Address,
  Asset,
  nativeToScVal,
  xdr,
  scValToNative,
} from '@stellar/stellar-sdk'

import { calculate, digest, hex, roles } from './engine.mjs'
import { seal } from './seal.mjs'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function assertEq(a, b) {
  if (a !== b) throw Error('Expected ' + String(b) + ', received ' + String(a))
}
export async function runPublic({
  contract,
  engine,
  examples,
  onProgress = () => {},
  save = async () => {},
}) {
  const rpcUrl = 'https://soroban-testnet.stellar.org'
  const api = new rpc.Server(rpcUrl, { timeout: 20000 })
  const network = Networks.TESTNET

  const reserve = Keypair.random(),
    people = roles.map(() => Keypair.random())

  const hash = await digest(contract)
  const account = (k) => k.publicKey()
  const scAddr = (k) => new Address(account(k)).toScVal()
  const u32 = (n) => xdr.ScVal.scvU32(n)
  const asset = Asset.native().contractId(network)
  const book = {
    network,
    rpcUrl,
    asset,
    wasmHash: hex(hash),
    contract: null,
    accounts: people.map(account),
    setup: [],
    rounds: [],
  }
  const timeline = [],
    xdrs = {}

  function clean(err) {
    return String(err.message || err)
      .replace(/S[A-Z2-7]{55}/g, '[redacted]')
      .slice(0, 520)
  }
  async function retry(action, n = 4) {
    for (let i = 0; ; i++) {
      try {
        return await action()
      } catch (err) {
        if (i >= n - 1 || /HostError|Error\(Contract|AssertionError/.test(clean(err))) throw err
        console.error('Retry', i + 1, clean(err))
        await delay(Math.min(15000, (i + 1) * 2200))
      }
    }
  }
  function toB64(x) {
    return x?.toXdr('base64')
  }
  async function tx(signer, op, name, group, labels = {}, classic = false) {
    const prepared = await retry(async () => {
      const a = await api.getAccount(account(signer))
      const b = new TransactionBuilder(a, { fee: '10000', networkPassphrase: network })
      for (const o of [op].flat()) b.addOperation(o)
      const draft = b.setTimeout(180).build()
      return classic ? draft : await api.prepareTransaction(draft)
    })
    prepared.sign(signer)
    const id = hex(prepared.hash())
    const sent = await retry(async () => {
      const s = await api.sendTransaction(prepared)
      if (s.status === 'TRY_AGAIN_LATER') throw Error('RPC busy')
      return s
    })
    if (sent.status === 'ERROR') {
      const status = await retry(() => api.getTransaction(id))
      if (status.status !== 'SUCCESS')
        throw Error('Rejected ' + name + ' ' + id + ' ' + toB64(sent.errorResult))
    }
    const res = await retry(() => api.pollTransaction(id, { attempts: 40, sleepStrategy: () => 1600 }))
    if (res.status !== 'SUCCESS')
      throw Error(name + ' ' + id + ' ' + res.status + ' ' + toB64(res.resultXdr))
    const out = res.returnValue ? scValToNative(res.returnValue) : null
    const row = {
      name,
      hash: id,
      ledger: res.ledger,
      timestamp: Number(res.createdAt),
      ...labels,
      eventCount: res.events.contractEventsXdr.flat().length,
    }
    if (['tick', 'close', 'refund'].includes(name)) row.amounts = out.map(Number)
    group.push(row)
    xdrs[id] = {
      envelope: toB64(res.envelopeXdr),
      result: toB64(res.resultXdr),
      meta: toB64(res.resultMetaXdr),
      events: res.events.contractEventsXdr.flat().map(toB64),
    }
    timeline.push(row)
    onProgress({ ...row, done: timeline.length })
    await save(book, xdrs)
    return { out, row }
  }
  async function main() {
    if (!examples.length || examples.length > 4 || examples.some((t) => !calculate(engine, t).admitted))
      throw Error('Blocked by pre-trade limits')
    const net = await retry(() => api.getNetwork())
    assertEq(net.passphrase, network)
    if (net.protocolVersion < 30) throw Error('This demo requires Protocol 30.')
    onProgress({ name: 'friendbot', done: 0 })
    await retry(async () => {
      try {
        await api.getAccount(account(reserve))
        return
      } catch {}
      const response = await fetch('https://friendbot.stellar.org/?addr=' + account(reserve), {
        signal: AbortSignal.timeout(30000),
      })
      if (!response.ok)
        throw Error('Friendbot ' + response.status + ' ' + (await response.text()).slice(0, 160))
    })
    await retry(() => api.getAccount(account(reserve)))
    const balances = ['1500', '400', '400', '400', '1000']
    await tx(
      reserve,
      people.map((k, i) =>
        Operation.createAccount({ destination: k.publicKey(), startingBalance: balances[i] }),
      ),
      'createAccounts',
      book.setup,
      {},
      true,
    )
    const uploaded = await tx(
      reserve,
      Operation.uploadContractWasm({ wasm: contract }),
      'upload',
      book.setup,
    )
    assertEq(hex(uploaded.out), book.wasmHash)
    const deployed = await tx(
      reserve,
      Operation.createCustomContract({
        address: new Address(account(reserve)),
        wasmHash: hash,
        constructorArgs: [new Address(asset).toScVal(), xdr.ScVal.scvVec(people.map(scAddr))],
      }),
      'deploy',
      book.setup,
    )
    book.contract = deployed.out
    const c = new Contract(book.contract)
    onProgress({ name: 'contract', id: book.contract, done: timeline.length })
    await save(book, xdrs)
    for (const [index, terms] of examples.entries()) {
      const id = index + 1
      const calc = calculate(engine, terms)
      const checked = await seal(terms)
      const commitment = await digest(calc.payload)
      assertEq(checked.commitment, hex(commitment))
      const group = []
      book.rounds.push({ id, terms, commitment: hex(commitment), txs: group })
      const op = (action, ...args) => c.call(action, u32(id), ...args)
      await tx(
        people[1],
        op('open', nativeToScVal(calc.payload), nativeToScVal(commitment)),
        'open',
        group,
      )
      for (const slot of [1, 2, 3, 4, 0]) {
        await tx(people[slot], op('fund', u32(slot)), 'fund', group, { slot, deposit: calc.seed[slot] })
      }
      const start = group.at(-1).timestamp
      for (const r of calc.rows) {
        const due = start + r.day
        onProgress({ name: 'waiting', period: r.period, due, done: timeline.length })
        const deadline = Date.now() + 120000
        while (true) {
          if (Date.now() > deadline) throw Error('Ledger close timeout')
          const { closeTime } = await retry(() => api.getLatestLedger())
          if (Number(closeTime) >= due) break
          if (!Number.isFinite(Number(closeTime))) throw Error('Invalid ledger time')
          await delay(2000)
        }
        const { row } = await tx(reserve, op('tick', u32(r.period - 1)), 'tick', group, {
          period: r.period,
        })
        assertEq(JSON.stringify(row.amounts), JSON.stringify(r.shares))
      }
      const { row } = await tx(reserve, op('close'), 'close', group)
      assertEq(JSON.stringify(row.amounts), JSON.stringify(calc.close.amounts))
      onProgress({ name: 'match', id, done: timeline.length })
    }
    book.finished = true
    await save(book, xdrs)
    onProgress({ name: 'complete', done: timeline.length })
  }

  await main()
  return { book, archive: xdrs }
}
