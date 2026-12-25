// Shared adapter. Money crossing the WASM boundary is in stroops, never floats.
export const X = 10_000_000
export const roles = ['treasury', 'strategist', 'a', 'b', 'maker']
export const defaults = Object.freeze({
  mode: 0,
  rate: 50,
  boost: 120,
  days: 7,
  order1: 125,
  order2: 125,
  stake: 20,
  a: 48,
  first: 0,
  quotes: [92, 92, 68, 92, 100, 100],
})
export const examples = [
  { ...defaults },
  { ...defaults, mode: 1, rate: 100 },
  { ...defaults, quotes: [4] },
  { ...defaults, quotes: [88, 44] },
]
export function pack(t) {
  const bytes = [
    1,
    t.mode,
    t.rate,
    t.boost,
    t.days,
    t.order1,
    t.order2,
    t.stake,
    t.a,
    t.first,
    ...t.quotes,
  ]
  if (
    !bytes.every((x) => Number.isInteger(x) && x >= 0 && x <= 255) ||
    t.mode > 1 ||
    t.rate < 1 ||
    t.rate > 100 ||
    t.boost < 100 ||
    t.boost > 150 ||
    ![1, 7, 30].includes(t.days) ||
    t.stake < 1 ||
    t.a < 1 ||
    t.a + t.stake >= 100 ||
    t.first > 1 ||
    t.quotes.length === 0 ||
    t.quotes.length > 24 ||
    t.quotes.some((q) => q > 100)
  ) {
    throw new RangeError('Invalid agreement')
  }
  return Uint8Array.from(bytes)
}
export const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
export const digest = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
export function kernel(bytes) {
  return new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
}
export function calculate(e, t) {
  const payload = pack(t)
  const size = t.order1 + t.order2
  const args = [t.boost, t.stake, t.a, t.first]
  const vector = (f, ...values) => roles.map((_, i) => Number(f(...values, i)))
  const seed = vector(e.deposit, t.stake, t.a)
  const split = (n) => vector(e.pay, BigInt(n), ...args)
  const admitted = !!e.approve(t.order1, t.order2)
  const common = { payload, admitted, seed, weights: split(100 * X), exposure: size * 0.06 }
  if (!admitted) return { ...common, rows: [], close: null }
  const rows = []
  let gross = 0n,
    peak = 0n,
    paid = 0n
  for (const [i, q] of t.quotes.entries()) {
    const previous = gross,
      oldPeak = peak
    gross = e.mark(size, q)
    const stopped = !!e.breach(peak, gross)
    const available = gross - paid
    const slice = stopped ? 0n : e.amount(t.mode, t.rate, gross, peak, paid)
    const shares = split(slice)
    paid += slice
    if (gross > peak) peak = gross
    rows.push({
      period: i + 1,
      day: (i + 1) * t.days,
      q,
      stopped,
      gross: Number(gross),
      delta: Number(gross - previous),
      peak: Number(peak),
      oldPeak: Number(oldPeak),
      dd: (Number(peak - gross) / Number(1000n * BigInt(X) + peak)) * 100,
      available: Number(available),
      paid: Number(paid),
      slice: Number(slice),
      shares,
      retained: Number(gross - paid),
    })
    if (stopped) break
  }
  const amounts = vector(e.release, gross, paid, ...args)
  const loss = Math.max(0, Number(paid - gross))
  const cover = Math.min(loss, 100 * X)
  const sweep = Math.max(0, Number(gross - paid))
  const finalShares = split(sweep)
  const totals = amounts.map((n, i) => n + rows.reduce((s, r) => s + r.shares[i], 0))
  const profits = totals.map((n, i) => n - seed[i])
  if (totals.reduce((a, b) => a + b, 0) !== 1200 * X || amounts.some((n) => n < 0))
    throw Error('Escrow imbalance')
  return {
    ...common,
    rows,
    close: { amounts, loss, cover, uncovered: loss - cover, sweep, finalShares, totals, profits },
  }
}
