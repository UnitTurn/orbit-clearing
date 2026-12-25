import React, { useState, useEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Globe2,
  CodeXml,
  SlidersHorizontal,
  Play,
  Pause,
  StepForward,
  StepBack,
  RotateCcw,
  ChevronRight,
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  ShieldCheck,
  LockKeyhole,
  CircleCheck,
  Boxes,
  FlaskConical,
  Wallet,
  ScanLine,
  FileCheck2,
  Layers3,
  Radio,
  ChevronDown,
  Info,
  Activity,
  Timer,
  Workflow,
} from 'lucide-react'
import {
  language,
  spotlight,
  book,
  X,
  colors,
  danger,
  who,
  where,
  Actor,
  Ext,
  txURL,
  money,
  precise,
  pct,
  useT,
  pad,
  short,
  createRound,
  names,
  modes,
  reason,
  useDigest,
  Noted,
  Modal,
} from './view.jsx'
import { Distribution, Lab } from './terms.jsx'
import { Ledger, Details, Evidence } from './ledger.jsx'
import { Screen } from './screen.jsx'
import Globe from './globe.jsx'
import { LiveDialog, liveRecord } from './live.jsx'
import { initialLanguage, rememberLanguage, landing } from './preferences.mjs'
import { Walkthrough } from './walkthrough.jsx'
import { Oracle } from './oracle.jsx'

const entry = landing(location.search)

function Brand() {
  return (
    <div className="brand">
      <svg width="39" height="39" viewBox="0 0 42 42" fill="none" aria-hidden="true">
        <circle cx="21" cy="21" r="14.6" stroke="#e9f6ff" strokeWidth="3.15" />
        <path
          d="M3 33C-1 28 8 20 17 14S37 4 39 9S31 22 24 26S6 37 3 33Z"
          stroke="#50e6bf"
          strokeWidth="2.6"
        />
        <circle cx="33" cy="9" r="3" fill="#5af6c8" />
      </svg>
      <span>ORBIT</span>
    </div>
  )
}
function Chart({ rows, at, go }) {
  const t = useT()
  const points = [0, ...rows.map((r) => r.gross / X)],
    max = Math.max(...points, 1),
    min = Math.min(...points, 0)
  const coords = points.map((n, i) => [
    6 + (238 * i) / (points.length - 1),
    8 + (62 * (max - n)) / (max - min),
  ])
  const path = coords.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ')
  const [x, y] = coords[at]
  const color = points.at(-1) < 0 ? danger : colors[0]
  return (
    <div className="chart">
      <div className="row">
        <small>{t('累计交易净利润', 'Cumulative P&L')}</small>
        <b className={points[at] < 0 ? 'loss' : 'gain'}>{money(points[at] * X, true)}</b>
      </div>
      <svg
        viewBox="0 0 250 86"
        role="img"
        aria-label={t('点击价格节点跳转至结算期', 'Select a point to jump to that period')}
      >
        <defs>
          <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".24" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <clipPath id="active">
            <rect x="0" y="0" width={x + 0.3} height="90" />
          </clipPath>
        </defs>
        {[9, 40, 70].map((v) => (
          <path key={v} d={'M6 ' + v + 'H244'} stroke="#a5bede20" strokeDasharray="3 4" />
        ))}
        <path d={path} stroke="#6884a5" strokeWidth="1.4" strokeDasharray="3 4" fill="none" />
        <g clipPath="url(#active)">
          <path d={path + ' L244 80 L6 80 Z'} fill="url(#fill)" />
          <path d={path} stroke={color} strokeWidth="2" strokeLinejoin="round" fill="none" />
        </g>
        <path d={'M' + x + ' 6V80'} stroke={color} strokeOpacity=".6" strokeDasharray="2 3" />
        {coords.map(([px, py], i) => (
          <g key={i} onClick={() => go(2 + i)} className="tap">
            <title>{i ? 'P' + i + ' · ' + money(points[i] * X, true) : '0'}</title>
            {i === at && <circle cx={px} cy={py} r="8" fill={color} opacity=".2" />}
            <circle
              cx={px}
              cy={py}
              r={i === at ? 4 : 2.5}
              fill={i <= at ? color : '#8498b3'}
              stroke="#081120"
              strokeWidth="1.25"
            />
            <circle cx={px} cy={py} r="10" fill="transparent" />
          </g>
        ))}
      </svg>
      <div className="axis">
        <span>{t('入场', 'Entry')}</span>
        <span>{t('第 ' + rows.length + ' 期', 'P' + pad(rows.length))}</span>
      </div>
    </div>
  )
}
function Metric({ cfg, step, round, go, show, commitment, record }) {
  const t = useT(),
    r = step.row,
    key = step.key,
    close = key === 'close',
    a = round.close,
    stop = !!r?.stopped
  const title = {
    open: t('约定本金', 'Capital requested'),
    bond: t('保证金已到位', 'Collateral locked'),
    fund: t('合约托管总额', 'Escrow funded'),
    tick: stop ? t('平仓后本金缺口', 'Principal shortfall') : t('本期分润', 'Period distribution'),
    close: t('主池最终净收益', 'Final treasury P&L'),
  }[key]
  const value = {
    open: 1000 * X,
    bond: 100 * X,
    fund: 1200 * X,
    tick: stop ? a.loss : r?.slice,
    close: a.profits[0],
  }[key]
  const [integer, decimal] = money(value, close).split('.')
  const info = {
    open: t(
      '参数和价格路径已锁定，回放期间不可改写。',
      'The rules and price path are committed before funding.',
    ),
    bond: t(
      '三方保证金全部锁定，按出资额确定权重。',
      'All three deposits are locked. Funding weights are fixed.',
    ),
    fund: t(
      '本金留在合约。模拟对手预存 100 XLM，覆盖最高盈利。',
      'Capital stays in escrow. The counterparty prefunds the maximum 100 XLM gain.',
    ),
    tick: r && reason(t, cfg, r),
    close: a.uncovered
      ? t(
          '保证金不足，剩余亏损由主资金池承担。',
          'The treasury absorbs the shortfall beyond the collateral.',
        )
      : a.cover
        ? t(
            '只赔付实际缺口，剩余保证金原路退还。',
            'Only the actual shortfall is covered. The remaining collateral is returned.',
          )
        : t(
            '返还本金与保证金，分完剩余净利润。',
            'Principal and collateral released. Residual profit distributed.',
          ),
  }[key]
  return (
    <div className="metric">
      <div className="overline">
        <i /> {step.title}
        {r && !close ? '　/　D' + pad(r.day) : ''}
      </div>
      <div className="metric-label">{title}</div>
      <div className={'big-num ' + (stop || value < 0 ? 'loss' : '')} title={precise(value) + ' XLM'}>
        <b>
          {integer}
          <em>.{decimal}</em>
        </b>
        <small>XLM</small>
      </div>
      <p className="explain">{info}</p>
      <Chart rows={round.rows} at={r?.period || 0} go={go} />
      <div className="stats">
        {(close
          ? [
              [t('偿付本金缺口', 'Bond applied'), money(a.cover)],
              [t('主池承担亏损', 'Uncovered loss'), money(a.uncovered), a.uncovered ? 'loss' : ''],
              [t('最终补分利润', 'Residual split'), money(a.sweep)],
            ]
          : r
            ? [
                [t('本次之前已分', 'Prior payouts'), money(r.paid - r.slice)],
                [t('期末未分配净额', 'Retained profit'), money(r.retained), r.retained < 0 ? 'loss' : ''],
                [t('峰值回撤', 'Drawdown'), pct(r.dd) + ' / 10%', r.stopped ? 'loss' : ''],
              ]
            : [
                [t('策略本金', 'Capital'), '1,000 XLM'],
                [t('担保额度', 'Collateral'), '100 XLM'],
                [t('敞口 / 上限', 'Risk / cap'), pct(round.exposure) + ' / 15%'],
              ]
        ).map(([k, v, cls]) => (
          <div key={k} className="kv">
            <span>{k}</span>
            <b className={cls}>{v}</b>
          </div>
        ))}
      </div>
      <button className="inline detail-link" onClick={show}>
        {t('查看计算与凭证', 'Inspect calculation')} <ArrowUpRight size={15} />
      </button>
    </div>
  )
}
function Breakdown({ step, round, cfg, open, inspect, showLab }) {
  const t = useT(),
    k = step.key,
    close = k === 'close',
    s = step.row
  const amounts = k === 'tick' ? s.shares : close ? round.close.amounts : null
  const bonus = cfg.boost / 100
  return (
    <aside className="panel payout">
      <div className="row">
        <h2>
          {close
            ? t('资金返还', 'Final transfers')
            : k === 'tick'
              ? t('利润分配', 'Profit split')
              : k === 'bond'
                ? t('保证金出资', 'Bond deposits')
                : k === 'fund'
                  ? t('本金与备付金', 'Escrow funding')
                  : t('每 100 XLM 分配', 'Per 100 XLM')}
        </h2>
        <button
          className="icon"
          title={t('计算方法', 'Calculation rules')}
          aria-label={t('计算方法', 'Calculation rules')}
          onClick={inspect}
        >
          <Info size={16} />
        </button>
      </div>
      {close ? (
        <div className="release-list">
          {amounts.map((n, i) => (
            <Actor key={i} id={i} detail={where(t)[i]} amount={money(n)} onClick={() => open(i)} />
          ))}
        </div>
      ) : ['fund', 'bond'].includes(k) ? (
        <div className="release-list">
          {step.transfers.map((f) => (
            <Actor
              key={f.id}
              id={f.id}
              detail={where(t)[f.id]}
              amount={money(f.amount)}
              onClick={() => open(f.id)}
            />
          ))}
          <div className="kv">
            <span>{t('本步入金', 'Step deposits')}</span>
            <b>{money(step.moved)} XLM</b>
          </div>
          <Noted>
            {k === 'bond'
              ? t('保证金按实际到账金额锁定。', 'Collateral is locked at the amounts received.')
              : t('托管已满额，策略开始运行。', 'Escrow funded. Trading window open.')}
          </Noted>
        </div>
      ) : (
        <Distribution calc={round} amounts={amounts || round.weights} onPick={open} />
      )}
      <div className="weight-box">
        <div className="row">
          <span>{t('策略师权重', 'Strategist weight')}</span>
          <b>{bonus.toFixed(2)}×</b>
        </div>
        <small>
          {cfg.stake} × {Number(bonus.toFixed(2))}　∶　{cfg.a}　∶　{100 - cfg.a - cfg.stake}
        </small>
      </div>
      <button className="outline full" onClick={showLab}>
        <SlidersHorizontal size={15} />
        {t('调整分成约定', 'Customize terms')}
      </button>
    </aside>
  )
}
function Timing({ idx, round, step, go, playing, toggle, pace, speed, show, record }) {
  const t = useT(),
    scroll = useRef()
  useEffect(() => {
    const sel = scroll.current?.children[idx]
    if (sel)
      scroll.current.scrollLeft = sel.offsetLeft - (scroll.current.clientWidth - sel.offsetWidth) / 2
  }, [idx])
  const tx = step.txs.at(-1),
    end = idx === round.steps.length - 1
  return (
    <div className="transport">
      <div className="deck">
        <div className="players">
          <button
            className="icon"
            title={t('从头播放', 'Replay from start')}
            aria-label={t('从头播放', 'Replay from start')}
            onClick={() => go(0, true)}
          >
            <RotateCcw size={16} />
          </button>
          <button
            className="icon"
            aria-label={t('上一步', 'Previous')}
            disabled={!idx}
            onClick={() => go(idx - 1)}
          >
            <StepBack size={15} fill="currentColor" />
          </button>
          <button
            className="play"
            aria-label={playing ? t('暂停回放', 'Pause') : t('播放', 'Play')}
            onClick={toggle}
          >
            {playing ? <Pause size={15} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </button>
          <button
            className="icon"
            aria-label={t('下一步', 'Next')}
            disabled={end}
            onClick={() => go(idx + 1)}
          >
            <StepForward size={15} fill="currentColor" />
          </button>
        </div>
        <div className="rail" ref={scroll}>
          {round.steps.map((s, i) => (
            <button
              onClick={() => go(i)}
              key={i}
              aria-current={idx === i ? 'step' : undefined}
              className={i < idx ? 'passed' : i === idx ? 'active' : ''}
            >
              <span />
              <b>{s.short}</b>
            </button>
          ))}
        </div>
        <button
          className="speed"
          aria-label={t('回放速度', 'Replay speed')}
          onClick={() => speed(pace === 1 ? 2 : pace === 2 ? 0.5 : 1)}
        >
          {pace}×
        </button>
      </div>
      <div className="ticker">
        <span className="inline">
          {tx ? (
            <>
              <CircleCheck size={14} className="gain" />
              {t('已确认', 'Confirmed')} <span className="mono">#{tx.ledger}</span>
            </>
          ) : (
            <>
              <FlaskConical size={15} />
              {t('本地计算 · 未上链', 'Local only · No transaction')}
            </>
          )}
        </span>
        {tx && (
          <button className="tx-short mono" onClick={() => show()}>
            {short(tx.hash, 10)}
            {step.txs.length > 1 ? '　+' + (step.txs.length - 1) : ''}
            <ArrowUpRight size={14} />
          </button>
        )}
        <button onClick={() => show()} className="spacer">
          {t('转账', 'Transfers')} {step.transfers.length}　·　{t('合约余额', 'Escrow')}{' '}
          {money(step.holdings)} XLM <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}
function Explain({ cfg, exit, record, commitment }) {
  const t = useT()
  return (
    <Modal title={t('分成规则与风险', 'Rules & risk')} exit={exit}>
      <div className="modal-scroll pad prose">
        <h3>{t('谁分到多少钱', 'Weighted profit shares')}</h3>
        <p>
          {t(
            '主资金池固定分 30%。余下 70% 按实际锁定的出资加权。策略师每出资 1 XLM 计 ' +
              cfg.boost / 100 +
              ' 份，担保人每出资 1 XLM 计 1 份。没有额外策略费。',
            'The pool takes 30%. The remaining 70% is weighted by locked deposits. Every XLM from the strategist counts as ' +
              cfg.boost / 100 +
              ' units and every backer XLM as one. No additional management fee.',
          )}
        </p>
        <h3>{t('定期分配', 'Payout timing')}</h3>
        <p>
          {t(
            '持续模式在每期取出未分配正净利润的约定比例。新增模式仅在累计交易净利润突破旧高时分配差额。两者都受未分配正净利润上限约束。到期时另行结清留存利润。',
            'Recurring mode draws a fixed fraction of available positive profits. High-water mode only distributes gains above the prior peak. Both are capped by undistributed profit. Closing releases any remaining upside.',
          )}
        </p>
        <h3>{t('跳空谁来承担', 'Loss allocation')}</h3>
        <p>
          {t(
            '回撤按分成前策略净值相对其历史高点计算。10% 是停机条件，成交价可能跳过该线。结清缺口取决于已分利润和累计净损益。总保证金为 100 XLM，超过部分减少主池收回的本金。',
            'A 10% drawdown in pre-distribution equity stops trading. A gap may exceed the threshold. Settled payouts are not reversed. A 100 XLM bond protects the treasury only up to the collateral limit.',
          )}
        </p>
        <p>
          {cfg.first
            ? t(
                '本轮策略师先承担损失，剩余部分才由 A、B 按比例承担。',
                'The strategist covers the first loss, then A and B contribute pro rata.',
              )
            : t(
                '本轮按实际出资比例承担亏损，收益权重不参与亏损计算。',
                'This round charges losses by actual contribution with no profit weighting.',
              )}
        </p>
        <h3>{t('验证边界', 'Scope')}</h3>
        <p>
          {t(
            '主屏按锁定的示例价格计算，节点城市为示意。测试网一秒代表一个模拟日。真实市场历史只用于独立的风险筛查。签约数据公开，不能证明实盘执行。',
            'The globe uses example prices and illustrative cities. One virtual day is one Testnet second. Market history is only used for a separate risk screen. Public terms do not prove live trading.',
          )}
        </p>
        <div className="kv">
          <span>SHA-256</span>
          <b>{short(commitment, 10)}</b>
        </div>
        {record && (
          <Noted>
            {record.commitment === commitment
              ? t('本地协议指纹与登记记录一致。', 'Local digest matches the registration.')
              : t('正在核对协议指纹', 'Checking agreement…')}
          </Noted>
        )}
      </div>
    </Modal>
  )
}
function App({ en, change }) {
  const t = useT()
  const [page, tab] = useState(entry.view),
    [which, choose] = useState(entry.scenario),
    [custom, local] = useState(null)
  const [pos, setPos] = useState(entry.step),
    [playing, play] = useState(false),
    [pace, speed] = useState(1),
    [dialog, popup] = useState(entry.watch ? { name: 'film' } : null),
    [expanded, expand] = useState(false)
  const [session, update] = useState({})
  const [source, setSource] = useState(
    new URLSearchParams(location.search).get('source') === 'settled' ? 'settled' : 'example',
  )
  const focus = useState(-1)
  const live = useMemo(() => liveRecord(session.output), [session.output])
  const record = which === 5 ? live : which === 4 ? null : book.rounds[which],
    cfg = record?.terms || custom?.cfg || book.rounds[0].terms
  const round = useMemo(() => createRound(t, cfg, record), [cfg, en, record])
  const idx = Math.min(pos, round.steps.length - 1),
    step = round.steps[idx],
    end = idx === round.steps.length - 1
  const commitment = useDigest(round.payload)
  function go(n, auto = false) {
    setPos(n)
    play(auto)
    tab(0)
    popup(null)
  }
  function open(d) {
    focus[1](-1)
    play(false)
    popup(d)
  }
  function exit() {
    popup(null)
    if (new URLSearchParams(location.search).has('watch')) {
      const url = new URL(location.href)
      url.searchParams.delete('watch')
      try {
        window.history.replaceState(null, '', url)
      } catch {
        /* File URL. */
      }
    }
  }
  function start(i) {
    choose(i)
    go(0, true)
    window.scrollTo(0, 0)
  }
  function switchTo(i) {
    choose(i)
    play(false)
    const same = [0, 1].includes(i) && [0, 1].includes(which)
    setPos(same ? idx : i === 2 ? 4 : i === 3 ? 4 : 3)
  }
  function detail(index, pick) {
    open({ name: 'receipt', index, pick })
  }
  function showPage(i) {
    tab(i)
    play(false)
    expand(false)
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    // Keep shared links read-only, even after changing the scenario or opening a video.
    const url = new URL(location.href)
    url.searchParams.set('view', ['orbit', 'ledger', 'risk', 'evidence', 'oracle'][page])
    if (page === 4) url.searchParams.set('source', source)
    else url.searchParams.delete('source')
    const scenario = ['recurring', 'high-water', 'gap', 'drawdown'][which]
    if (page <= 1 && scenario) url.searchParams.set('case', scenario)
    else url.searchParams.delete('case')
    if (page <= 1 && scenario && step.key === 'tick')
      url.searchParams.set('period', String(step.row.period))
    else url.searchParams.delete('period')
    try {
      window.history.replaceState(null, '', url)
    } catch {
      /* Disallowed in some local-file viewers. */
    }
  }, [page, which, idx, source])
  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => (end ? play(false) : setPos((n) => n + 1)), 3400 / pace)
    return () => clearTimeout(timer)
  }, [playing, idx, end, pace])
  useEffect(() => {
    const key = (e) => {
      if (dialog || page !== 0) return
      if (e.key === 'Escape') expand(false)
      if (e.key === 'ArrowLeft' && idx) go(idx - 1)
      if (e.key === 'ArrowRight' && !end) go(idx + 1)
      if (e.key === ' ' && e.target === document.body) {
        e.preventDefault()
        if (end) go(0, true)
        else play(!playing)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const labels = [
    t('压力测试', 'Stress tests'),
    t('分润账本', 'Ledger'),
    t('风险筛查', 'Risk lab'),
    t('链上凭证', 'Evidence'),
    t('预言机', 'Oracle'),
  ]
  const pages = [Globe2, BookOpen, ShieldCheck, Boxes, Activity]
  const lab = () => open({ name: 'lab' })
  const accept = (cfg, seal) => {
    local({ cfg, seal })
    choose(4)
    go(0, true)
    expand(false)
  }
  useEffect(() => {
    if (!session.busy) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [session.busy])
  return (
    <div className={'site ' + (en ? 'en ' : '') + (expanded ? 'expanded' : '')}>
      <header className="top">
        <div className="boundary">
          <Brand />
          <nav>
            {[4, 0, 1, 2, 3].map((i) => {
              const label = labels[i]
              const Icon = pages[i]
              return (
                <button
                  key={label}
                  aria-current={page === i ? 'page' : undefined}
                  onClick={() => showPage(i)}
                >
                  <Icon size={16} />
                  {label}
                </button>
              )
            })}
          </nav>
          <div className="utilities">
            <button className={'net ' + (!record && page < 2 ? 'local' : '')} onClick={() => showPage(3)}>
              <i className="dot" />
              {record || page >= 2 ? 'Stellar Testnet' : t('离线实验', 'Local demo')}
            </button>
            <button
              className="lang"
              onClick={change}
              aria-label={en ? '切换到中文' : 'Switch to English'}
            >
              {en ? '中文' : 'EN'}
            </button>
          </div>
        </div>
      </header>
      <div className="boundary content">
        {(page === 0 || page === 1) && (
          <div className="strip">
            <div className="segment presets">
              {[...names(t), t('新回放', 'New run')].map(
                (label, i) =>
                  (i < 4 || (i === 4 ? custom : live)) && (
                    <button key={label} aria-pressed={which === i} onClick={() => switchTo(i)}>
                      {label}
                    </button>
                  ),
              )}
            </div>
            <div className="actions">
              <span className="mode">
                <HistoryIcon />
                {record ? t('链上回放', 'On-chain replay') : t('本地样例', 'Local run')} · {cfg.days}
                {t(' 天一期', 'd periods')}
              </span>
              <button
                className="watch"
                onClick={() => open({ name: 'film', play: true })}
                aria-label={t('观看演示视频', 'Watch demo')}
              >
                <Play size={13} fill="currentColor" />
                <span>{t('演示视频', 'Watch demo')}</span>
                <b>1:36</b>
              </button>
              <button className="tune" aria-label={t('自定义实验', 'New simulation')} onClick={lab}>
                <FlaskConical size={16} />
                {t('自定义实验', 'New simulation')}
              </button>
            </div>
          </div>
        )}
        {page === 0 && (
          <>
            <spotlight.Provider value={focus}>
              <div className="workspace" onPointerLeave={() => focus[1](-1)}>
                <Metric {...{ step, round, cfg, go, commitment, record }} show={() => detail(idx)} />
                <Globe
                  step={step}
                  onPick={(i) => detail(idx, i)}
                  expanded={expanded}
                  toggle={() => expand(!expanded)}
                />
                <Breakdown
                  {...{ step, round, cfg }}
                  open={(i) => detail(idx, i)}
                  inspect={() => open({ name: 'rules' })}
                  showLab={lab}
                />
              </div>
            </spotlight.Provider>
            <Timing
              {...{ step, idx, round, go, playing, pace, speed, record }}
              toggle={() => (end ? go(0, true) : play(!playing))}
              show={() => detail(idx)}
            />
          </>
        )}
        {page === 1 && <Ledger {...{ round, cfg, record, go, commitment }} show={(i) => detail(i)} />}
        {page === 2 && <Screen lab={lab} />}
        {page === 3 && (
          <Evidence
            start={start}
            initial={which < 4 ? which : 0}
            openOracle={() => {
              setSource('settled')
              showPage(4)
            }}
          />
        )}
        {page === 4 && (
          <Oracle
            key={source}
            {...{ source, setSource, expanded, expand, focus }}
            watch={() => open({ name: 'film', play: true })}
            stress={() => {
              switchTo(2)
              showPage(0)
            }}
          />
        )}
        <footer className="fineprint">
          <span>
            {page === 4
              ? t('模拟头寸与示意城市 · 仅用测试币', 'Simulated positions and locations · Test XLM only')
              : t(
                  '压力测试使用模拟行情 · 仅用测试币',
                  'Stress tests use simulated prices · Test tokens only',
                )}
          </span>
          {page !== 4 && (
            <button className="broadcast" onClick={() => open({ name: 'live' })}>
              <Radio size={14} />
              {session.busy
                ? t('测试网运行中', 'Testnet in progress') + ' · ' + session.step.done
                : live
                  ? t('本次测试网回执', 'New Testnet receipts')
                  : t('运行测试网压力测试', 'Run stress test on Testnet')}
            </button>
          )}
          <a
            className="source-link"
            href="https://github.com/UnitTurn/orbit-clearing"
            target="_blank"
            rel="noreferrer"
          >
            <CodeXml size={14} /> GitHub
          </a>
          {page === 4 ? (
            <button onClick={() => showPage(0)}>
              {t('进入压力测试', 'Open stress tests')} <ArrowRight size={14} />
            </button>
          ) : (
            <button onClick={() => open({ name: 'rules' })}>
              {t('规则与风险', 'Rules & risk')}
              <Info size={13} />
            </button>
          )}
        </footer>
      </div>
      {dialog?.name === 'lab' && <Lab initial={cfg} exit={exit} accept={accept} />}
      {dialog?.name === 'film' && (
        <Walkthrough
          exit={exit}
          playOnOpen={dialog.play}
          jump={(view, scenario, step, oracleTab) => {
            exit()
            if (view === 4) setSource(oracleTab === 'settled' ? 'settled' : 'example')
            choose(scenario)
            setPos(step)
            showPage(view)
          }}
        />
      )}
      {dialog?.name === 'live' && (
        <LiveDialog
          session={session}
          update={update}
          current={cfg}
          exit={exit}
          playLive={() => start(5)}
        />
      )}
      {dialog?.name === 'receipt' && (
        <Details
          step={round.steps[dialog.index]}
          pick={dialog.pick}
          {...{ exit, round, cfg, commitment, custom: record ? null : custom, record }}
        />
      )}
      {dialog?.name === 'rules' && <Explain {...{ cfg, record, exit, commitment }} />}
    </div>
  )
}
function HistoryIcon() {
  return <Timer size={14} />
}
function Root() {
  const [en, set] = useState(() => initialLanguage() === 'en')
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = en ? 'Orbit · Strategy clearing' : 'Orbit · 策略清算台'
  }, [en])
  return (
    <language.Provider value={en}>
      <App
        en={en}
        change={() => {
          rememberLanguage(en ? 'zh' : 'en')
          set(!en)
        }}
      />
    </language.Provider>
  )
}
createRoot(document.getElementById('root')).render(<Root />)
