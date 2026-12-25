// Orthographic globe, sampled using spherical positions. Rasterization only runs
// when the camera moves. Curves and moving heads use a transparent foreground pass.
export const cities = [
  [-6.26, 53.35],
  [103.82, 1.35],
  [-17.45, 14.69],
  [18.42, -33.92],
  [126.98, 37.56],
  [55.27, 25.2],
]
export const colors = ['#49e5c0', '#b099ff', '#65b9ff', '#f7be73', '#99b1cb', '#ecf8ff']
export const danger = '#ff766e'
const pi = Math.PI,
  rad = pi / 180
const dot = (c, x, y, r, fill) => {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * pi)
  c.fillStyle = fill
  c.fill()
}
function line(c, x0, y0, x1, y1, color, weight) {
  c.beginPath()
  c.moveTo(x0, y0)
  c.lineTo(x1, y1)
  c.strokeStyle = color
  c.lineWidth = weight
  c.stroke()
}
function ring(c, x, y, r, stroke, w = 1) {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * pi)
  c.strokeStyle = stroke
  c.lineWidth = w
  c.stroke()
}
function halo(c, x, y, r, col) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col + '90')
  g.addColorStop(0.35, col + '38')
  g.addColorStop(1, col + '00')
  dot(c, x, y, r, g)
}
function random() {
  let seed = 15227
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}
export function camera(W, H, lng = 46, lat = 17) {
  const x = W * 0.5,
    y = H * 0.507,
    R = Math.min(W * 0.414, H * 0.413),
    s = Math.sin(rad * lat),
    c = Math.cos(rad * lat)
  function project(lambda, phi, height = 1) {
    const a = (lambda - lng) * rad,
      b = phi * rad
    const v = Math.sin(b),
      z = Math.cos(a) * Math.cos(b),
      u = Math.sin(a) * Math.cos(b)
    return [x + R * height * u, y - R * height * (v * c - z * s), v * s + z * c]
  }
  return { x, y, R, W, H, project, pins: cities.map((p) => project(...p)) }
}
export function paintPlanet(ctx, cam, raster) {
  const { x, y, R, W, H, project } = cam,
    c = ctx
  c.clearRect(0, 0, W, H)
  const rng = random()
  // Asymmetric atmosphere: the lit upper-left limb glows harder than the night side.
  const haloGrad = c.createRadialGradient(x - R * 0.08, y - R * 0.1, R * 0.8, x, y, R * 1.26)
  haloGrad.addColorStop(0, '#2a95c8a8')
  haloGrad.addColorStop(0.42, '#1a6c9c66')
  haloGrad.addColorStop(0.72, '#0e4e7022')
  haloGrad.addColorStop(1, '#153b5900')
  dot(c, x, y, R * 1.26, haloGrad)
  for (let i = 0; i < (W * H) / 690; i++) {
    const n = rng()
    dot(c, W * rng(), H * rng(), n * n * 0.87 + 0.2, 'rgba(173,208,248,' + (0.1 + 0.5 * n) + ')')
  }
  const outer = R * 1.095
  for (let i = 0; i < 180; i++) {
    const a = (i * pi) / 90
    const low = outer,
      high = outer + (i % 15 === 0 ? 6 : i % 5 === 0 ? 3.5 : 1.7)
    line(
      c,
      x + low * Math.cos(a),
      y + low * Math.sin(a),
      x + high * Math.cos(a),
      y + high * Math.sin(a),
      i % 5 === 0 ? '#7ea4b681' : '#52769660',
      0.75,
    )
  }
  ring(c, x, y, outer - 3, '#6797bb27', 0.7)
  c.save()
  c.translate(x, y)
  c.rotate(-0.42)
  c.beginPath()
  c.ellipse(0, 0, R * 1.23, R * 0.73, 0, 0, pi * 2)
  c.lineWidth = 0.75
  c.strokeStyle = '#568cb352'
  c.stroke()
  c.restore()
  const gradient = c.createRadialGradient(x - R * 0.28, y - R * 0.42, 0, x, y, R * 1.01)
  gradient.addColorStop(0, '#12385a')
  gradient.addColorStop(0.5, '#081a2f')
  gradient.addColorStop(0.82, '#040f1d')
  gradient.addColorStop(0.94, '#082640')
  gradient.addColorStop(0.985, '#145a82')
  gradient.addColorStop(1, '#5cb6d8')
  c.shadowBlur = R * 0.09
  c.shadowColor = '#3ca3e29a'
  dot(c, x, y, R, gradient)
  c.shadowBlur = 0
  c.save()
  c.clip()
  function grid(get, max) {
    c.beginPath()
    let down = false
    for (let k = 0; k <= max; k += 2) {
      const [px, py, z] = get(k)
      if (z < 0) {
        down = false
        continue
      }
      if (down) c.lineTo(px, py)
      else c.moveTo(px, py)
      down = true
    }
    c.strokeStyle = '#609ac733'
    c.lineWidth = 0.58
    c.stroke()
  }
  for (let i = -75; i <= 75; i += 15) grid((k) => project(k - 180, i), 360)
  for (let i = -180; i < 180; i += 15) grid((k) => project(i, k - 90), 180)
  const skip = R < 177 ? 2 : 1
  // Densities are angularly uniform, with a smaller footprint near the limb.
  const buckets = Array.from({ length: 18 }, () => [])
  for (let j = 0; j < raster.length; j += skip) {
    const row = raster[j]
    for (let p = 2; p < row.length; p += 2)
      for (let i = row[p]; i <= row[p + 1]; i += skip) {
        const [px, py, z] = project(((i + 0.5) * 360) / row[1] - 180, row[0])
        if (z <= 0) continue
        const intensity = 0.3 + 0.28 * z + (0.36 * (y - py)) / R + (0.26 * (x - px)) / R + rng() * 0.22
        const b = Math.min(17, Math.max(0, Math.floor(intensity * 14)))
        buckets[b].push([px, py, Math.max(0.42, R * 0.00395 * skip * (0.45 + 0.55 * z))])
      }
  }
  for (const [i, b] of buckets.entries()) {
    c.beginPath()
    for (const [px, py, r] of b) {
      c.moveTo(px + r, py)
      c.arc(px, py, r, 0, pi * 2)
    }
    c.fillStyle =
      'rgba(' + (38 + i * 4) + ',' + (98 + i * 7) + ',' + (150 + i * 5.5) + ',' + Math.min(0.95, 0.26 + 0.042 * i) + ')'
    c.fill()
  }
  // Terminator: soft day side upper-left, deep night lower-right.
  const shade = c.createLinearGradient(x - R * 0.7, y - R * 0.9, x + R * 0.55, y + R * 0.95)
  shade.addColorStop(0, '#4fb3ff1c')
  shade.addColorStop(0.46, '#02091700')
  shade.addColorStop(1, '#010610d8')
  c.fillStyle = shade
  c.fillRect(0, 0, W, H)
  const spec = c.createRadialGradient(x - R * 0.38, y - R * 0.42, 0, x - R * 0.38, y - R * 0.42, R * 0.75)
  spec.addColorStop(0, '#8fdcff1e')
  spec.addColorStop(1, '#8fdcff00')
  c.fillStyle = spec
  c.fillRect(0, 0, W, H)
  c.restore()
  const rim = c.createLinearGradient(x - R, y - R, x + R, y + R)
  rim.addColorStop(0, '#cbfaff')
  rim.addColorStop(0.45, '#6ccff2aa')
  rim.addColorStop(0.8, '#3f79ab80')
  rim.addColorStop(1, '#356097')
  ring(c, x, y, R, rim, 1.15)
  c.save()
  c.shadowBlur = 7
  c.shadowColor = '#c7f4ff'
  c.beginPath()
  c.arc(x, y, R, -2.75, -1.35)
  c.lineWidth = 1.4
  c.strokeStyle = '#cdf4ffb8'
  c.stroke()
  c.restore()
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const TRAVEL = 0.7
// Satellite gliding along the tilted orbit ring; hidden while behind the planet.
function satellite(c, cam, clock) {
  const { x, y, R } = cam,
    tilt = -0.42,
    ct = Math.cos(tilt),
    st = Math.sin(tilt)
  const at = (a) => {
    const ex = R * 1.23 * Math.cos(a),
      ey = R * 0.73 * Math.sin(a)
    return [x + ex * ct - ey * st, y + ex * st + ey * ct, Math.sin(a)]
  }
  const head = clock * 0.22
  for (let i = 18; i >= 0; i--) {
    const [px, py, back] = at(head - i * 0.018)
    if (back < 0 && Math.hypot(px - x, py - y) < R) continue
    c.globalAlpha = i ? (1 - i / 19) ** 2 * 0.7 : 1
    dot(c, px, py, i ? 1.3 : 2, i ? '#83c6ea' : '#e6f7ff')
  }
  c.globalAlpha = 1
}
export function routes(cam, links) {
  const { pins } = cam
  return links.map((link) => {
    const [x0, y0] = pins[link.start],
      [x1, y1] = pins[link.end]
    const id = link.start === 5 ? link.end : link.start
    const bend = [0.42, 0.47, -0.35, 0.32, -0.32][id] * (link.start === 5 ? 1 : -1)
    const mx = (x0 + x1) / 2 + (y1 - y0) * bend,
      my = (y0 + y1) / 2 - (x1 - x0) * bend
    const at = (t) => [
      (1 - t) ** 2 * x0 + 2 * (1 - t) * t * mx + t * t * x1,
      (1 - t) ** 2 * y0 + 2 * (1 - t) * t * my + t * t * y1,
    ]
    const points = Array.from({ length: 45 }, (_, i) => at(i / 44))
    return { ...link, id, x0, y0, mx, my, x1, y1, at, points }
  })
}
export function paintFlow(c, cam, paths, clock, highlight = -1) {
  const { W, H, pins } = cam
  c.clearRect(0, 0, W, H)
  c.save()
  satellite(c, cam, clock)
  for (const p of paths) {
    const { x0, y0, x1, y1, mx, my, at, id, color: col } = p
    const active = highlight === -1 || highlight === id || highlight === 5
    const focused = highlight !== -1 && highlight === id
    // Dim lane underneath, brightening toward the receiver.
    c.globalAlpha = active ? 1 : 0.16
    c.beginPath()
    c.moveTo(x0, y0)
    c.quadraticCurveTo(mx, my, x1, y1)
    c.strokeStyle = col + (focused ? '38' : '1c')
    c.lineWidth = focused ? 7 : 5
    c.stroke()
    const lane = c.createLinearGradient(x0, y0, x1, y1)
    lane.addColorStop(0, col + '30')
    lane.addColorStop(1, col + 'c0')
    if (p.dashed) c.setLineDash([4, 4])
    c.strokeStyle = lane
    c.lineWidth = focused ? 1.6 : 1.1
    c.stroke()
    c.setLineDash([])
    c.globalAlpha = 1
    if (!active || p.dashed) continue
    // One cycle: eased flight, then an impact ripple synced with arrival.
    const phase = (clock * 0.36 + id * 0.217 + 0.13) % 1
    c.globalCompositeOperation = 'lighter'
    if (phase < TRAVEL) {
      const head = ease(phase / TRAVEL),
        len = 0.2,
        n = 26
      for (let i = n; i > 0; i--) {
        const s = head - (i / n) * len
        if (s < 0) continue
        const [px, py] = at(s),
          [nx, ny] = at(Math.min(1, s + len / n + 0.002))
        c.globalAlpha = (1 - i / (n + 1)) ** 2 * 0.95
        line(c, px, py, nx, ny, col, 0.6 + 3 * (1 - i / n))
      }
      c.globalAlpha = 1
      const [hx, hy] = at(head)
      halo(c, hx, hy, focused ? 18 : 14, col)
      dot(c, hx, hy, 2.7, col)
      dot(c, hx, hy, 1.5, '#ffffff')
      if (phase < 0.08) {
        const k = phase / 0.08
        c.globalAlpha = 1 - k
        ring(c, x0, y0, 4 + k * 12, col, 1.3)
      }
    } else {
      const k = (phase - TRAVEL) / (1 - TRAVEL)
      for (const d of [0, 0.22]) {
        const q = (k - d) / (1 - d)
        if (q < 0) continue
        c.globalAlpha = (1 - q) ** 1.6
        ring(c, x1, y1, 5 + q * 28, col, 0.5 + 1.6 * (1 - q))
      }
      const f = Math.max(0, 1 - k * 2.4)
      if (f) {
        c.globalAlpha = f
        halo(c, x1, y1, 26, col)
        dot(c, x1, y1, 3.4, '#ffffff')
      }
    }
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
  }
  pins.forEach(([x, y], i) => {
    const link = paths.find((p) => p.id === i)
    const central = i === 5
    const col = link?.color || (central ? colors[5] : '#758fab')
    if (central) {
      // Escrow vault: breathing core plus a slowly rotating dashed ring.
      const f = (clock * 0.45) % 1
      halo(c, x, y, 28, col)
      c.globalAlpha = (1 - f) * 0.6
      ring(c, x, y, 10 + f * 16, col, 1)
      c.globalAlpha = 1
      c.save()
      c.translate(x, y)
      c.rotate(clock * 0.6)
      c.setLineDash([3, 4])
      ring(c, 0, 0, 13, col + 'aa', 1)
      c.restore()
      ring(c, x, y, 9, col + 'cc', 1.2)
    } else if (link || highlight === i) {
      halo(c, x, y, highlight === i ? 22 : 15, col)
      ring(c, x, y, 6.5, col + 'bb', 1.1)
    }
    dot(c, x, y, central ? 5.5 : 3.6, col)
    dot(c, x, y, central ? 2.8 : 1.7, '#f4fbff')
  })
  c.restore()
}
