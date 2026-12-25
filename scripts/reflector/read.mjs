// Read-only adapter. No signing key, account funding, or submission is needed.
import {
  Account,
  Contract,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk'

export const RPC_URL = 'https://soroban-testnet.stellar.org'
export const FEED = 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63'
export const XLM = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'
export const feedInfo = Object.freeze({
  contract: FEED,
  asset: 'BTC',
  base: 'USD',
  decimals: 14,
  resolution: 300,
})
const source = StrKey.encodeEd25519PublicKey(new Uint8Array(32))
export const u32 = (n) => xdr.ScVal.scvU32(n)
export const u64 = (n) => nativeToScVal(BigInt(n), { type: 'u64' })
export const createServer = () => new rpc.Server(RPC_URL, { timeout: 16000 })
const symbol = (s) => nativeToScVal(s, { type: 'symbol' })
const btc = () => xdr.ScVal.scvVec([symbol('Other'), symbol('BTC')])

export async function simulateRead(server, contract, name, ...args) {
  const tx = new TransactionBuilder(new Account(source, '0'), {
    networkPassphrase: Networks.TESTNET,
    fee: '10000',
  })
    .addOperation(new Contract(contract).call(name, ...args))
    .setTimeout(45)
    .build()
  const result = await server.simulateTransaction(tx)
  if (rpc.Api.isSimulationError(result) || !result.result?.retval) {
    throw Error(String(result.error || 'Missing result for ' + name).slice(0, 400))
  }
  return { value: scValToNative(result.result.retval), ledger: result.latestLedger }
}

export async function checkFeed(server = createServer()) {
  const [base, decimals, resolution] = await Promise.all(
    ['base', 'decimals', 'resolution'].map((name) => simulateRead(server, FEED, name)),
  )
  if (
    base.value?.[0] !== 'Other' ||
    base.value?.[1] !== 'USD' ||
    decimals.value !== 14 ||
    resolution.value !== 300
  )
    throw Error('Unexpected Reflector base, decimals or resolution')
  return feedInfo
}

export async function readReflector({ timestamp, server = createServer() } = {}) {
  if (
    timestamp !== undefined &&
    (!Number.isSafeInteger(timestamp) || timestamp <= 0 || timestamp % 300 !== 0)
  )
    throw RangeError('Expected an aligned UTC timestamp in seconds')
  const quote =
    timestamp === undefined
      ? await simulateRead(server, FEED, 'lastprice', btc())
      : await simulateRead(server, FEED, 'price', btc(), u64(timestamp))
  const price = quote.value?.price,
    at = Number(quote.value?.timestamp)
  if (
    typeof price !== 'bigint' ||
    price <= 0n ||
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at % 300 !== 0 ||
    (timestamp !== undefined && at !== timestamp)
  )
    throw Error('No valid exact BTC/USD observation')
  return {
    feed: FEED,
    asset: 'BTC',
    base: 'USD',
    decimals: 14,
    resolution: 300,
    timestamp: at,
    price: price.toString(),
    ledger: quote.ledger,
  }
}

export async function readRefState(contract, id, { server = createServer() } = {}) {
  const { value: v, ledger } = await simulateRead(server, contract, 'ref_state', u32(id))
  if (v.feed !== FEED) throw Error('Unexpected oracle address')
  return {
    feed: v.feed,
    t0: Number(v.t0),
    prev_time: Number(v.prev_time),
    prev_price: String(v.prev_price),
    ledger,
  }
}
