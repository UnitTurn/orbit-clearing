// Independent reconstruction with the existing browser math WASM.
// Observations are exact integer strings. Never round before comparing them.
export const sizes = Object.freeze([100, 100, 50])
const weights = [120, 20, 48, 0]
const slots = [0, 1, 2, 3, 4]
const total = (a) => a.reduce((x, y) => x + y, 0n)

export function replayRef(engine, round) {
  return reconstruct(engine, round, round.mode === 0 ? 50 : 100)
}

// Local sensitivities only. Archived modes and contract terms cannot be overridden.
export function simulateRate(engine, { t0, observations }, rate) {
  if (!Number.isInteger(rate) || rate < 0 || rate > 100) throw RangeError('Choose 0 to 100 percent')
  return reconstruct(engine, { t0, observations, mode: 0, status: 'closed' }, rate)
}

function reconstruct(engine, round, rate) {
  const { observations, mode, t0 } = round
  if (
    ![0, 1].includes(mode) ||
    !Number.isSafeInteger(t0) ||
    t0 <= 0 ||
    t0 % 300 !== 0 ||
    !Array.isArray(observations) ||
    observations.length > 4 ||
    observations.length === 1
  )
    throw Error('Invalid reference agreement or observation count')
  if (round.status === 'refunded') throw Error('Refunded before activation')
  const feed = observations.map(({ timestamp, price }, i) => {
    if (
      timestamp !== t0 + 300 * i ||
      typeof price !== 'string' ||
      !/^[1-9][0-9]{0,38}$/.test(price) ||
      BigInt(price) >= 1n << 127n
    )
      throw Error('Invalid timestamp or nonpositive i128 price')
    return BigInt(price)
  })
  let paid = 0n,
    gross = 0n,
    peak = 0n,
    halted = false
  const deposits = slots.map((i) => engine.deposit(20, 48, i))
  const received = slots.map(() => 0n)
  const add = (payments) =>
    payments.forEach((x, i) => {
      if (x < 0n) throw Error('Negative transfer')
      received[i] += x
    })
  const steps = []
  for (let i = 0; i + 1 < feed.length; i++) {
    if (halted) throw Error('Observation past drawdown stop')
    const size = sizes[i]
    const q = feed[i + 1] > feed[i] ? 100 : feed[i + 1] < feed[i] ? 0 : 60
    const delta = engine.mark(size, q)
    gross += delta
    halted = Boolean(engine.breach(peak, gross))
    const cut = halted ? 0n : engine.amount(mode, rate, gross, peak, paid)
    const amounts = slots.map((slot) => engine.pay(cut, ...weights, slot))
    if (total(amounts) !== cut) throw Error('Dividend mismatch')
    add(amounts)
    paid += cut
    if (gross > peak) peak = gross
    steps.push({
      period: i + 1,
      size,
      q,
      delta: Number(delta),
      gross: Number(gross),
      peak: Number(peak),
      paid: Number(paid),
      cut: Number(cut),
      stop: halted,
      amounts: amounts.map(Number),
    })
  }
  if (round.status === 'closed' && !halted && steps.length !== 3)
    throw Error('Incomplete reference settlement')
  const release = slots.map((slot) => engine.release(gross, paid, ...weights, slot))
  add(release)
  if (total(received) !== total(deposits)) throw Error('Unbalanced round')
  const gap = paid > gross ? paid - gross : 0n
  return {
    steps,
    paid: Number(paid),
    bondUsed: Number(gap > 1000000000n ? 1000000000n : gap),
    release: release.map(Number),
    totalReceived: received.map(Number),
    net: received.map((n, i) => Number(n - deposits[i])),
  }
}
