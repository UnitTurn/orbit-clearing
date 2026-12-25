// Project a grid of constant-distance samples onto Natural Earth, omitting ocean spans.
export function texture(step, land) {
  const coast = land.features.flatMap((f) => f.geometry.coordinates)
  const rows = []
  for (let lat = -90 + step / 2; lat < 90; lat += step) {
    const xs = []
    for (const ring of coast)
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1],
          [c, d] = ring[i]
        if (b > lat != d > lat) xs.push(a + ((lat - b) * (c - a)) / (d - b))
      }
    xs.sort((a, b) => a - b)
    const n = Math.round((360 * Math.cos((lat * Math.PI) / 180)) / step)
    const spans = []
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const lo = Math.ceil(((xs[j] + 180) * n) / 360 - 0.5),
        hi = Math.floor(((xs[j + 1] + 180) * n) / 360 - 0.5)
      if (hi >= lo) spans.push(lo, hi)
    }
    if (spans.length) rows.push([+lat.toFixed(3), n, ...spans])
  }
  return rows
}
