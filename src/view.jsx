import React, { createContext, useContext, useState, useEffect, useMemo } from 'react'
import { X, kernel, calculate, hex, digest, defaults } from './engine.mjs'
import { book, binary, receipts } from 'orbit-data'
import { colors, danger } from './planet.mjs'
import {
  Copy,
  Check,
  ChevronRight,
  Landmark,
  CodeXml,
  ShieldCheck,
  Box,
  Scale,
  ExternalLink,
  X as Cross,
} from 'lucide-react'
export const from64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export const engine = kernel(from64(binary))
export { X, book, defaults, calculate, colors, danger }
export const language = createContext(false)
export const spotlight = createContext([-1, () => {}])
export const useT = () => (useContext(language) ? (cn, en) => en : (cn, en) => cn)
export const who = (t) => [
  t('主资金池', 'Treasury'),
  t('策略师', 'Strategist'),
  t('担保人 A', 'Backer A'),
  t('担保人 B', 'Backer B'),
  t('模拟对手', 'Counterparty'),
  t('托管合约', 'Escrow'),
]
export const where = (t) => [
  t('都柏林', 'Dublin'),
  t('新加坡', 'Singapore'),
  t('达喀尔', 'Dakar'),
  t('开普敦', 'Cape Town'),
  t('首尔', 'Seoul'),
  t('迪拜', 'Dubai'),
]
export const roleIcons = [Landmark, CodeXml, ShieldCheck, ShieldCheck, Scale, Box]
export const names = (t) => [
  t('持续分成', 'Recurring'),
  t('新增盈利', 'High-water mark'),
  t('跳空亏损', 'Price gap'),
  t('回撤止损', 'Drawdown stop'),
  t('自定义', 'Custom'),
]
export const modes = (t) => [t('持续分成', 'Recurring'), t('仅分新增盈利', 'New highs only')]
export const num = (v, dec = 2) =>
  Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })
export const money = (v, sign = false, dec = 2) =>
  (v < 0 ? '−' : sign && v > 0 ? '+' : '') + num(v / X, dec)
export const precise = (v) =>
  (v < 0 ? '−' : '') +
  (Math.abs(v) / X).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 7 })
export const pct = (v) =>
  (v < 0 ? '−' : '') + num(v, Math.abs(v - Math.round(v)) < 0.00001 ? 0 : 2) + '%'
export const short = (s, n = 7) => (s ? s.slice(0, n) + '…' + s.slice(-n) : '—')
export const pad = (n) => String(n).padStart(2, '0')
export const txURL = (h) => 'https://stellar.expert/explorer/testnet/tx/' + h
export const contractURL = 'https://stellar.expert/explorer/testnet/contract/' + book.contract
export function createRound(t, cfg, record) {
  const calc = calculate(engine, cfg)
  if (!calc.admitted) return { ...calc, steps: [] }
  const steps = [
    { key: 'open', title: t('策略签约', 'Agreement'), short: t('签约', 'Commit') },
    { key: 'bond', title: t('募集保证金', 'Collateral deposits'), short: t('担保', 'Bond') },
    { key: 'fund', title: t('锁定交易资金', 'Fund escrow'), short: t('入金', 'Fund') },
    ...calc.rows.map((r, i) => ({
      key: 'tick',
      row: r,
      title: t('第 ' + r.period + ' 期结算', 'Period ' + r.period),
      short: t('第 ' + r.period + ' 期', 'P' + pad(i + 1)),
    })),
    {
      key: 'close',
      title: t('最终清算', 'Final settlement'),
      short: t('结清', 'Close'),
      row: calc.rows.at(-1),
    },
  ]
  for (const s of steps) {
    s.txs = (record?.txs || []).filter((x) =>
      s.key === 'fund'
        ? x.name === 'fund' && [0, 4].includes(x.slot)
        : s.key === 'bond'
          ? x.name === 'fund' && [1, 2, 3].includes(x.slot)
          : s.key === 'tick'
            ? x.name === 'tick' && x.period === s.row.period
            : x.name === s.key,
    )
    s.transfers = []
    const add = (i, n, incoming = false, tx = null) => {
      if (n <= 0) return
      s.transfers.push({
        id: i,
        start: incoming ? i : 5,
        end: incoming ? 5 : i,
        amount: n,
        tx,
        color: s.key === 'close' && calc.close.loss && i === 4 ? danger : colors[i],
      })
    }
    if (['fund', 'bond'].includes(s.key)) {
      for (const i of s.key === 'fund' ? [4, 0] : [1, 2, 3]) {
        const tx = s.txs.find((x) => x.slot === i)
        if (record && tx?.deposit !== calc.seed[i]) throw Error('Unexpected funded amount')
        add(i, calc.seed[i], true, tx)
      }
    } else if (s.key !== 'open') {
      const amounts = s.key === 'tick' ? s.row.shares : calc.close.amounts
      if (record && amounts.some((v, i) => v !== s.txs[0]?.amounts?.[i])) throw Error('Receipt mismatch')
      amounts.forEach((v, i) => add(i, v, false, s.txs[0]))
    }
    s.moved = s.transfers.reduce((a, b) => a + b.amount, 0)
    s.holdings =
      s.key === 'open'
        ? 0
        : s.key === 'bond'
          ? 100 * X
          : s.key === 'close'
            ? 0
            : 1200 * X - (s.row?.paid || 0)
  }
  return { ...calc, steps }
}
export function reason(t, cfg, r) {
  if (r.stopped)
    return t('触及 10% 回撤线，停止交易，转入清算。', 'The 10% threshold was breached. Trading halted.')
  if (cfg.mode === 1)
    return r.slice > 0
      ? t('累计净利润突破前高，本期只分新增部分。', 'Only profit above the previous high is split.')
      : t('尚未超过前高，本期不分成。', 'The previous high was not exceeded. No payout.')
  if (r.available <= 0)
    return t('没有可分配余额，暂停分成。', 'No free profit remains. The principal stays untouched.')
  return t(
    '按未分配净利润的 ' + cfg.rate + '% 提取，余额留到下期。',
    'Distribute ' + cfg.rate + '% of free profit. Carry the rest forward.',
  )
}
export function download(name, data, type = 'application/json') {
  const url = URL.createObjectURL(
    new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
let archive
export async function getReceipt(row) {
  if (row.xdr) return row.xdr
  if (!archive) {
    const stream = new Blob([from64(receipts)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'))
    archive = await new Response(stream).json()
  }
  return archive[row.hash]
}
export async function downloadReceipt(row, deployment = book) {
  const { xdr, ...transaction } = row
  download('Orbit-' + row.hash.slice(0, 10) + '.json', {
    network: book.network,
    contract: deployment.contract,
    accounts: deployment.accounts,
    transaction,
    xdr: await getReceipt(row),
  })
}
export function CopyBtn({ value }) {
  const [done, set] = useState(false),
    t = useT()
  return (
    <button
      className="icon copy"
      title={t('复制', 'Copy')}
      aria-label={t('复制', 'Copy')}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1300)
        } catch {
          window.prompt(t('复制以下内容', 'Copy the text'), value)
        }
      }}
    >
      {done ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}
export function Ext({ href, children, className = '' }) {
  return (
    <a href={href} className={'ext ' + className} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink size={14} />
    </a>
  )
}
export function Actor({ id, detail, amount, onClick }) {
  const [over, hover] = useContext(spotlight)
  const t = useT(),
    Icon = roleIcons[id],
    Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      className={'actor' + (over === id ? ' hot' : '')}
      style={{ '--role': colors[id] }}
      onClick={onClick}
      onPointerEnter={() => hover(id)}
      onPointerLeave={() => hover(-1)}
      onFocus={() => hover(id)}
      onBlur={() => hover(-1)}
    >
      <span className="avatar">
        <Icon size={17} />
      </span>
      <span className="actor-data">
        {who(t)[id]}
        <small>{detail}</small>
      </span>
      <b>{amount}</b>
      {onClick && <ChevronRight size={14} className="subtle" />}
    </Tag>
  )
}
export function Modal({ title, children, exit, wide = false }) {
  const t = useT()
  useEffect(() => {
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e) => {
      if (e.key === 'Escape') exit()
    }
    window.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = old
      window.removeEventListener('keydown', key)
    }
  }, [])
  return (
    <div
      className="scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) exit()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={'modal ' + (wide ? 'wide' : '')}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label={t('关闭', 'Close')} onClick={exit}>
            <Cross size={21} />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
export function useDigest(payload) {
  const [value, set] = useState(null)
  useEffect(() => {
    let alive = true
    set(null)
    digest(payload).then((bytes) => {
      if (alive) set(hex(bytes))
    })
    return () => {
      alive = false
    }
  }, [payload])
  return value
}
export function Noted({ children, negative }) {
  return <div className={'note' + (negative ? ' warn' : '')}>{children}</div>
}
