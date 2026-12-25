// One fixed, consecutive UTC day. Read-only public market data. No wallets.
import { writeFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
const start = Date.parse('2026-12-21T00:00:00Z') / 1000
const get = async (url) => {
  for (let i = 0; i < 4; i++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(16000) })
      if (!response.ok) throw Error('HTTP ' + response.status)
      return await response.json()
    } catch (e) {
      if (i === 3) throw e
      await pause(1500 * 2 ** i)
    }
  }
}
const market = 'https://gamma-api.polymarket.com/markets'
const data = 'https://data-api.polymarket.com/v2/prices-history'
const slugs = Array.from({ length: 96 }, (_, i) => 'btc-updown-15m-' + (start + 900 * i))
const markets = new Map()
for (let i = 0; i < 96; i += 12) {
  const out = await get(market + '?closed=true&limit=20&slug=' + slugs.slice(i, i + 12).join('&slug='))
  for (const m of out) markets.set(m.slug, m)
}
console.log('Public market metadata', markets.size)
const rows = []
let next = 0
async function load() {
  while (next < slugs.length) {
    const slug = slugs[next++]
    const m = markets.get(slug) || (await get(market + '/slug/' + slug))
    const index = JSON.parse(m.outcomes).indexOf('Up')
    const settlement = Number(JSON.parse(m.outcomePrices)[index])
    if (index < 0 || !m.closed || ![0, 1].includes(settlement)) throw Error('Not resolved: ' + slug)
    const token = (m.version === 'v2' ? m.positionIds : JSON.parse(m.clobTokenIds))[index]
    const epoch = Number(slug.split('-').at(-1))
    const { data: prices } = await get(
      data + '?token_id=' + token + '&start=' + epoch + '&end=' + (epoch + 900) + '&bucket_seconds=60',
    )
    const points = prices
      .filter((p) => p.timestamp >= epoch && p.timestamp < epoch + 900)
      .map((p) => [p.timestamp - epoch, p.price])
    rows.push({ epoch, id: m.id, token, settlement, points })
    await pause(220)
  }
}
await Promise.all([load(), load(), load()])
rows.sort((a, b) => a.epoch - b.epoch)
console.log(
  'Markets, observations, missing',
  rows.length,
  rows.reduce((s, r) => s + r.points.length, 0),
  rows.filter((r) => r.points.length < 1).length,
)
await writeFile(
  new URL('../assets/sample.json', import.meta.url),
  JSON.stringify({ market, data, start, end: start + 86400, rows }),
)
