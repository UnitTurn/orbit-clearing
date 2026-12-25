// Unsigned reads only. A complete, contiguous window is required for the preview.
import { checkFeed, readReflector, createServer } from '../scripts/reflector/read.mjs'
import { compareTerms } from './oracle-model.mjs'
import { replayRef } from '../scripts/reflector/replay.mjs'
export async function fetchWindow() {
  const server = createServer()
  const [feed, last] = await Promise.all([checkFeed(server), readReflector({ server })])
  const window = await Promise.all(
    [3, 2, 1].map((i) => readReflector({ server, timestamp: last.timestamp - i * feed.resolution })),
  )
  return [...window, last]
}

export function previewWindow(engine, readings, now = Math.floor(Date.now() / 1000)) {
  if (readings.length !== 4) throw Error('Need four prices')
  const last = readings.at(-1).timestamp
  if (last > now + 15 || now - last > 600) throw Object.assign(Error('Stale feed'), { code: 'STALE' })
  const observations = readings.map(({ timestamp, price }, i) => {
    if (
      timestamp !== last - (3 - i) * 300 ||
      !Number.isSafeInteger(timestamp) ||
      timestamp % 300 ||
      !/^[1-9][0-9]{0,38}$/.test(price) ||
      BigInt(price) >= 1n << 127n
    )
      throw Error('Incomplete observations')
    return { timestamp, price }
  })
  const t0 = observations[0].timestamp
  // A stop after two declines deliberately skips the third position. Keep all
  // quotes for disclosure but replay just the active prefix.
  const prefix = replayRef(engine, {
    t0,
    mode: 0,
    status: 'active',
    observations: observations.slice(0, 3),
  })
  const skipped = prefix.steps.at(-1).stop
  const active = { t0, observations: skipped ? observations.slice(0, 3) : observations }
  return { observations, active, plans: compareTerms(engine, active), skipped }
}
