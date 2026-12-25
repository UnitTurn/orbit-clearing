import React, { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { camera, routes, paintPlanet, paintFlow } from './planet.mjs'
import { useT, colors, where, who, money, spotlight } from './view.jsx'
import { raster } from 'orbit-data'
import { LocateFixed, Pause, Play, Maximize2, Minimize2 } from 'lucide-react'

function surface(el, w, h) {
  const r = Math.max(1, Math.min(2, devicePixelRatio || 1))
  el.width = Math.round(w * r)
  el.height = Math.round(h * r)
  const c = el.getContext('2d')
  c.setTransform(r, 0, 0, r, 0, 0)
  return c
}
export default function Globe({ step, onPick, expanded, toggle }) {
  const t = useT(),
    base = useRef(),
    front = useRef(),
    area = useRef()
  const [size, setSize] = useState([0, 0]),
    [angle, aim] = useState([46, 17]),
    [locked, setLocked] = useState(matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [over, hover] = React.useContext(spotlight),
    [vis, visible] = useState(true)
  const drag = useRef(),
    elapsed = useRef(0)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([r]) => setSize([r.contentRect.width, r.contentRect.height]))
    ro.observe(area.current)
    const io = new IntersectionObserver(([r]) => visible(r.isIntersecting))
    io.observe(area.current)
    return () => {
      ro.disconnect()
      io.disconnect()
    }
  }, [])
  const [w, h] = size
  const cam = useMemo(() => camera(w, h, ...angle), [size, angle])
  const paths = useMemo(() => routes(cam, step.transfers), [cam, step])
  useLayoutEffect(() => {
    if (w && h) paintPlanet(surface(base.current, w, h), cam, raster)
  }, [cam])
  useLayoutEffect(() => {
    if (!w || !h) return
    const ctx = surface(front.current, w, h)
    let id = 0,
      previous = 0
    const frame = (ts) => {
      if (!previous || ts - previous >= 32) {
        if (previous) elapsed.current += Math.min(90, ts - previous) / 1000
        previous = ts
        paintFlow(ctx, cam, paths, elapsed.current, over)
      }
      if (vis && !locked) id = requestAnimationFrame(frame)
    }
    frame(0)
    return () => cancelAnimationFrame(id)
  }, [paths, locked, over, vis])
  function hit(e) {
    const rect = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - rect.left,
      y = e.clientY - rect.top
    let d = 100,
      match = -1
    for (const route of paths)
      for (const [px, py] of route.points) {
        const delta = (px - x) ** 2 + (py - y) ** 2
        if (delta < d) {
          match = route.id
          d = delta
        }
      }
    return match
  }
  function move(e) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) {
      hover(hit(e))
      return
    }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
    d.moved = true
    const clamp = (v, l, r) => Math.max(l, Math.min(v, r))
    aim([
      clamp(d.angle[0] - (e.clientX - d.x) * 0.155, 35, 60),
      clamp(d.angle[1] + (e.clientY - d.y) * 0.135, 6, 27),
    ])
  }
  const controls = [
    [
      locked ? t('开启光点', 'Animate') : t('暂停光点', 'Freeze motion'),
      locked ? Play : Pause,
      () => setLocked(!locked),
    ],
    [t('视角复位', 'Center'), LocateFixed, () => aim([46, 17])],
    [
      expanded ? t('缩小地球', 'Exit globe') : t('放大地球', 'Enlarge globe'),
      expanded ? Minimize2 : Maximize2,
      toggle,
    ],
  ]
  return (
    <div className="space">
      <div className="sky" ref={area}>
        <canvas ref={base} aria-hidden="true" />
        <canvas
          ref={front}
          className="flow"
          aria-label={t(
            '拖动旋转地球，点击城市查看资金流',
            'Drag to rotate. Select a city for details.',
          )}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, angle, id: e.pointerId }
          }}
          style={{ cursor: over >= 0 ? 'pointer' : undefined }}
          onPointerMove={move}
          onPointerUp={(e) => {
            if (!drag.current?.moved && hit(e) !== -1) onPick(hit(e))
            hover(-1)
          }}
          onPointerLeave={() => hover(-1)}
          onLostPointerCapture={() => (drag.current = null)}
        />
        {w > 0 &&
          cam.pins.map(([x, y], i) => {
            const role = who(t)[i],
              a = step.transfers.find((p) => p.id === i)
            const dx = [-66, -15, -66, -4, -40, 12][i],
              dy = [-43, 13, 15, 10, -46, -52][i]
            const active = !!a || i === 5
            const px = Math.max(4, Math.min(w - (w < 445 ? 86 : 99), x + dx)),
              py = Math.max(3, Math.min(h - 43, y + dy))
            return (
              <button
                key={i}
                title={role + ' · ' + where(t)[i]}
                className={
                  'pin ' + (active ? 'lit ' : '') + (i === 5 ? 'vault' : '') + (over === i ? ' hot' : '')
                }
                onClick={() => onPick(i)}
                onMouseEnter={() => hover(i)}
                onMouseLeave={() => hover(-1)}
                onFocus={() => hover(i)}
                onBlur={() => hover(-1)}
                style={{ left: px, top: py, '--pin': a?.color || colors[i] }}
              >
                <span>{where(t)[i]}</span>
                <b>{a ? (a.end === 5 ? '−' : '+') + money(a.amount) : role}</b>
              </button>
            )
          })}
      </div>
      <div className="map-tools">
        {controls.map(([label, Icon, fn], i) => (
          <button key={i} className="icon" aria-label={label} title={label} onClick={fn}>
            <Icon size={15} />
          </button>
        ))}
      </div>
      <small className="mapcredit">Natural Earth · 1:110m</small>
    </div>
  )
}
