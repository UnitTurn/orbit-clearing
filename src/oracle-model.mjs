// One recorded, non-traded example for comparing contracts on the same inputs.
// Source: SEP-40 price(Other("BTC"), t) via Testnet simulateTransaction.
// This is a calculation example. The independently funded archive is loaded separately.
import { replayRef, simulateRate } from '../scripts/reflector/replay.mjs'
import { X } from './engine.mjs'

export const sample = {
  t0: 1798181700,
  readLedger: 6431823,
  observations: [
    '4967506000473429890',
    '4971179437071173052',
    '4968202663422914863',
    '4976215245077700014',
  ].map((price, i) => ({ timestamp: 1798181700 + i * 300, price })),
}
export const deposits = [1000, 20, 48, 32, 100].map((x) => x * X)
export const sum = (values) => values.reduce((a, b) => a + b, 0)

export function compareTerms(engine, source) {
  const common = { t0: source.t0, observations: source.observations, status: 'closed' }
  const plans = [0, 1].map((mode) => replayRef(engine, { ...common, mode }))
  // Delaying all payouts changes neither the simulated outcomes nor the stop test.
  const gross = plans[0].steps.at(-1).gross
  plans.push(simulateRate(engine, common, 0))
  return plans.map((p) => {
    if (sum(p.totalReceived) !== sum(deposits) || sum(p.net) !== 0) throw Error('Unbalanced example')
    return { ...p, gross, topUp: Math.max(0, gross - p.paid), backers: p.net[2] + p.net[3] }
  })
}

export function checkedArchive(engine, book) {
  if (!book?.finished || book.version !== 2) return null
  const rounds = [0, 1].map((mode) => book.rounds.find((r) => r.mode === mode && r.status === 'closed'))
  if (
    book.rounds.length !== 2 ||
    !rounds.every((r) => r?.summary) ||
    rounds[0].id === rounds[1].id ||
    !book.setup.some((tx) => tx.name === 'deploy') ||
    !book.feed ||
    book.feed.asset !== 'BTC' ||
    book.feed.base !== 'USD' ||
    book.feed.resolution !== 300 ||
    book.feed.decimals !== 14
  )
    throw Error('Missing completed pair')
  const plans = compareTerms(engine, rounds[0])
  const same = (a, b) => Array.isArray(a) && a.length === b.length && b.every((n, i) => a[i] === n)
  for (const [mode, round] of rounds.entries()) {
    const p = plans[mode]
    const s = round.summary
    const close = round.txs.find((r) => r.name === 'close')
    const funding = round.txs.filter((tx) => tx.name === 'fund_ref')
    const signed = round.txs.find((tx) => tx.name === 'open_ref')
    if (
      !signed ||
      signed.timestamp > book.t0 - 300 ||
      signed.timestamp < book.t0 - 600 ||
      funding.length !== deposits.length ||
      deposits.some(
        (n, i) => !funding.some((tx) => tx.slot === i && tx.deposit === n && tx.timestamp < book.t0 - 30),
      ) ||
      round.txs.length !== 7 + p.steps.length ||
      round.t0 !== book.t0 ||
      round.observations.length !== rounds[0].observations.length ||
      round.observations.some(
        ({ timestamp, price }, i) =>
          timestamp !== book.t0 + 300 * i || price !== rounds[0].observations[i].price,
      ) ||
      p.paid !== s.paid ||
      p.bondUsed !== s.bondUsed ||
      !same(s.net, p.net) ||
      !same(close?.amounts, p.release) ||
      !same(s.release, p.release) ||
      !same(s.totalReceived, p.totalReceived) ||
      p.steps.length !== s.steps?.length ||
      p.steps.some(
        (step, i) =>
          !same(
            round.txs.find((tx) => tx.name === 'tick_ref' && tx.period === step.period)?.amounts,
            step.amounts,
          ) ||
          !same(s.steps[i]?.amounts, step.amounts) ||
          ['period', 'size', 'q', 'delta', 'gross', 'peak', 'paid', 'cut', 'stop'].some(
            (k) => s.steps[i][k] !== step[k],
          ),
      )
    )
      throw Error('Settlement and replay disagree')
  }
  return { rounds, plans }
}

export function priceText(raw, full = false) {
  const scale = 100000000000000n
  const n = BigInt(raw)
  if (n <= 0n) throw Error('Invalid quote')
  const digits = full ? 14 : 4
  const factor = 10n ** BigInt(digits)
  const v = (n * factor + scale / 2n) / scale
  return (v / factor).toLocaleString('en-US') + '.' + (v % factor).toString().padStart(digits, '0')
}

export function parseClaim(text) {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,7})?$/.test(text)) return null
  const [whole, fraction = ''] = text.split('.')
  const value = Number(whole) * X + Number(fraction.padEnd(7, '0'))
  return value <= 100 * X ? value : null
}
