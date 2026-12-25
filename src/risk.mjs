// Deliberately a point-in-time screen, not an executable trading system.
// Fixed notional risk is relative to initial capital. Resolve only after entry.
export function backtest(data, profile = 'balanced', size = 1, slip = 1, fee = 1) {
  const budget = 1000,
    entry = (size * budget) / 100
  let balance = budget,
    peak = budget,
    dd = 0,
    streak = 0,
    longest = 0,
    low = 0,
    won = 0,
    positive = 0
  const trades = []
  for (const market of data.rows) {
    if (balance < entry) break
    const tick = market.points.find(
      ([t, p]) =>
        t >= 60 &&
        t < 840 &&
        t % 60 === 0 &&
        (profile === 'tail' ? p >= 0.01 && p <= 0.05 : p >= 0.45 && p <= 0.6),
    )
    if (!tick) continue
    const [offset, quote] = tick
    const filled = Math.min(1, quote + slip / 100)
    const qty = (entry * (1 - fee / 100)) / filled
    const pnl = market.settlement * qty - entry
    if (quote <= 0.05) low += entry
    if (pnl > 0) {
      won++
      positive += pnl
      streak = 0
    } else if (pnl < 0) {
      streak++
      longest = Math.max(streak, longest)
    }
    balance += pnl
    peak = Math.max(peak, balance)
    dd = Math.max(dd, ((peak - balance) / peak) * 100)
    trades.push({
      id: market.id,
      epoch: market.epoch,
      offset,
      quote,
      filled,
      settled: market.settlement,
      pnl,
      balance,
    })
  }
  const n = trades.length
  const top3 = [...trades]
    .sort((a, b) => b.pnl - a.pnl)
    .slice(0, 3)
    .reduce((sum, t) => sum + Math.max(0, t.pnl), 0)
  const share = positive > 0 ? (top3 / positive) * 100 : null
  const tail = n > 0 ? (low / (entry * n)) * 100 : null
  const flags = { exposure: size > 15, low: tail > 20, dependent: share > 65, drawdown: dd >= 10 }
  const blocked = Object.values(flags).some(Boolean)
  const review = n < 20 || !positive || balance <= budget
  return {
    trades,
    n,
    hit: n ? (won / n) * 100 : 0,
    share,
    tail,
    dd,
    longest,
    pnl: balance - budget,
    flags,
    blocked,
    review,
  }
}
