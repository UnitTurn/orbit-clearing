import React, { useMemo, useState } from 'react'
import { ShieldAlert, Download, BadgeCheck, ArrowUpRight, ChevronDown, Info } from 'lucide-react'
import sample from '../assets/sample.json'
import { backtest } from './risk.mjs'
import { useT, num, pct, Ext, download, colors, danger, pad } from './view.jsx'

function Equity({ out }) {
  const t = useT(),
    [point, pick] = useState(null)
  const seq = [1000, ...out.trades.map((r) => r.balance)]
  const hi = Math.max(...seq) + 10,
    lo = Math.min(...seq) - 10
  const points = seq.map((n, i) => [
    6 + (i / Math.max(1, seq.length - 1)) * 634,
    10 + ((hi - n) / (hi - lo)) * 160,
  ])
  const d = points.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ')
  const color = out.pnl >= 0 ? colors[0] : danger
  const idx = point === null ? seq.length - 1 : Math.min(seq.length - 1, point)
  const [x, y] = points[idx]
  return (
    <div className="equity">
      <div className="row">
        <span>{t('模拟资金曲线', 'Paper balance')}</span>
        <span className="mono">
          {t('成交', 'Trade')} {idx}　{num(seq[idx], 2)}
        </span>
      </div>
      <svg
        viewBox="0 0 646 192"
        onMouseMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          pick(Math.max(0, Math.round(((e.clientX - b.left) / b.width) * (seq.length - 1))))
        }}
        onMouseLeave={() => pick(null)}
      >
        <defs>
          <linearGradient id="eqbg" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".25" />
            <stop offset="1" stopColor={color} stopOpacity=".01" />
          </linearGradient>
        </defs>
        {[10, 50, 90, 130, 170].map((v) => (
          <path key={v} d={'M6 ' + v + ' H640'} stroke="#91abcd20" />
        ))}
        <path d={'M6 ' + points[0][1] + 'H640'} stroke="#7c92a9" strokeDasharray="4 5" />
        <path d={d + ' L640 184 L6 184 Z'} fill="url(#eqbg)" />
        <path d={d} stroke={color} strokeWidth="2.3" strokeLinejoin="round" fill="none" />
        <path d={'M' + x + ' 4V182'} stroke={color} opacity=".4" strokeDasharray="4 4" />
        <circle cx={x} cy={y} r="5" fill={color} />
      </svg>
      <div className="row dim">
        <span>{t('初始 1,000', 'Start 1,000')}</span>
        <span>
          {t('终值', 'End')} {num(seq.at(-1))}
        </span>
      </div>
    </div>
  )
}
export function Screen() {
  const t = useT()
  const [p, profile] = useState('tail'),
    [size, setSize] = useState(1),
    [slip, setSlip] = useState(1),
    [fee, setFee] = useState(1)
  const both = useMemo(
    () => ['balanced', 'tail'].map((k) => backtest(sample, k, size, slip, fee)),
    [size, slip, fee],
  )
  const tail = p === 'tail',
    out = both[+tail]
  const fmt = (n) => (n < 0 ? '−' : '+') + num(n)
  const title = out.blocked
    ? t('拦截', 'Blocked')
    : out.review
      ? t('需复审', 'Review')
      : t('通过初筛', 'Pass')
  const checks = [
    [
      t('入场价 ≤ 0.05 的资金占比', 'Exposure to ≤5¢ entries'),
      out.tail == null ? '—' : pct(out.tail),
      '≤ 20%',
      out.flags.low,
    ],
    [
      t('最赚钱三笔占总正收益', 'Share of gains from top 3'),
      out.share == null ? '—' : pct(out.share),
      '≤ 65%',
      out.flags.dependent,
    ],
    [t('最大回撤', 'Max drawdown'), pct(out.dd), '< 10%', out.flags.drawdown],
    [t('单市场投入', 'Exposure per market'), pct(size), '≤ 15%', out.flags.exposure],
  ]
  return (
    <div className="document risk">
      <div className="doc-heading">
        <div>
          <h1>{t('链下风险筛查', 'Off-chain risk screen')}</h1>
          <p>
            Polymarket · BTC 15m · 2026-12-21 UTC ·{' '}
            {t('连续 96 个市场，独立历史回测', '96 consecutive markets, standalone paper backtest')}
          </p>
        </div>
        <button
          className="outline"
          onClick={() =>
            download('Orbit-risk-' + p + '.json', {
              p,
              size,
              slip,
              fee,
              source: sample.data,
              results: out,
            })
          }
        >
          <Download size={16} />
          {t('导出报告', 'Export report')}
        </button>
      </div>
      <div className="risk-grid">
        <div className="panel spaced">
          <div className="segment">
            <button aria-pressed={!tail} onClick={() => profile('balanced')}>
              {t('中间价区间', 'Mid-range')} · 45–60¢
            </button>
            <button aria-pressed={tail} onClick={() => profile('tail')}>
              {t('低价博冷', 'Long shot')} · 1–5¢
            </button>
          </div>
          <div className="risk-numbers">
            <div>
              <span>{t('模拟净盈亏', 'Paper P&L')}</span>
              <b className={out.pnl > 0 ? 'gain' : 'loss'}>{fmt(out.pnl)}</b>
            </div>
            <div>
              <span>{t('胜率', 'Hit rate')}</span>
              <b>{pct(out.hit)}</b>
            </div>
            <div>
              <span>{t('最长连亏', 'Loss streak')}</span>
              <b>{out.longest}</b>
            </div>
          </div>
          <Equity out={out} />
          <div className="risk-controls">
            {[
              [t('单次投入', 'Stake'), size, setSize, 0.25, 16, 0.25, '%'],
              [t('滑点', 'Slippage'), slip, setSlip, 0, 4, 0.5, '¢'],
              [t('成本假设', 'Costs'), fee, setFee, 0, 3, 0.25, '%'],
            ].map(([name, v, fn, min, max, step, u]) => (
              <label className="slider" key={name}>
                <span>
                  {name}
                  <strong>
                    {v}
                    {u}
                  </strong>
                </span>
                <input
                  aria-label={name}
                  type="range"
                  value={v}
                  onChange={(e) => fn(+e.target.value)}
                  min={min}
                  max={max}
                  step={step}
                  style={{ '--ratio': ((v - min) / (max - min)) * 100 + '%' }}
                />
              </label>
            ))}
          </div>
        </div>
        <div className="panel spaced">
          <h2 className={out.blocked ? 'loss' : out.review ? 'gold' : 'gain'}>
            {out.blocked ? <ShieldAlert size={20} /> : <BadgeCheck size={20} />} {title}{' '}
            <small>
              {out.n} {t('笔模拟交易', 'sample trades')}
            </small>
          </h2>
          <p>
            {out.flags.low
              ? t(
                  '低价敞口超过限额。即使账面盈利，也可能只靠少数冷门结果。',
                  'Low-price exposure breaches the limit. A positive balance may depend on a few rare wins.',
                )
              : out.flags.drawdown
                ? t('最大回撤超限，暂停准入。', 'Drawdown breaches the limit. No automatic admission.')
                : out.review
                  ? t(
                      '交易不足 20 笔、没有盈利交易或净收益非正，需要人工复审。',
                      'Fewer than 20 observations or nonpositive performance requires review.',
                    )
                  : t('初筛只能排除部分风险。', 'Passing does not guarantee safety.')}
          </p>
          {checks.map(([label, v, limit, flag]) => (
            <div className="risk-check" key={label}>
              <div>
                <strong>{label}</strong>
                <small>
                  {t('要求', 'Rule')} {limit}
                </small>
              </div>
              <b className={flag ? 'loss' : v === '—' ? 'dim' : 'gain'}>{v}</b>
            </div>
          ))}
          <p>
            {t(
              '这些是演示筛查阈值。结果不改变已确认的测试网案例，也不会触发交易。',
              'Illustrative thresholds. Screening never changes the recorded contracts or submits trades.',
            )}
          </p>
        </div>
      </div>
      <section className="panel spaced methodology">
        <h3>{t('样本与假设', 'Methodology')}</h3>
        <p>
          {t(
            '逐个市场查看 Up 分钟价，在第 1 至 13 分钟内首次落入选定区间时，按样本价加滑点买入并持有到结算。每笔投入按初始 1,000 的固定比例，先扣假设成本，资金不足则停止。回撤按已结算余额计算。忽略盘口深度、排队和市场冲击，低价结果可能被严重高估。单日样本无法推断未来收益。',
            'Use the first Up quote in the selected range at minutes 1 through 13. Buy at the sample plus slippage and hold to resolution. Each position costs a fixed fraction of the initial 1,000, net of assumed expenses. Stop on insufficient balance. Drawdown uses settled equity. No depth, queue or impact model. Cheap outcomes may be greatly overstated. One day is not predictive.',
          )}
        </p>
        <p>
          {t('同一设置下，两组净盈亏分别为', 'Same settings, simulated results')}　45–60¢　
          {fmt(both[0].pnl)}　 /　1–5¢　{fmt(both[1].pnl)}
        </p>
        <details>
          <summary>
            {t('查看模拟成交和原始市场', 'View trades & public markets')} · {out.n}
          </summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'UTC',
                    t('行情价', 'Quote'),
                    t('模拟买入', 'Modeled fill'),
                    t('结算', 'Outcome'),
                    t('盈亏', 'P&L'),
                    t('余额', 'Balance'),
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {out.trades.map((q) => (
                  <tr key={q.epoch}>
                    <td>
                      <Ext href={'https://polymarket.com/event/btc-updown-15m-' + q.epoch}>
                        {new Date((q.epoch + q.offset) * 1000).toISOString().slice(11, 16)}
                      </Ext>
                    </td>
                    <td>{q.quote.toFixed(3)}</td>
                    <td>{q.filled.toFixed(3)}</td>
                    <td>{q.settled}</td>
                    <td className={q.pnl < 0 ? 'loss' : 'gain'}>{fmt(q.pnl)}</td>
                    <td>{num(q.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  )
}
