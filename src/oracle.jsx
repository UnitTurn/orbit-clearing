import React, { useState, useMemo, useEffect } from 'react'
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Calculator,
  CircleHelp,
  Download,
  Play,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { refBook } from 'orbit-data'
import {
  useT,
  engine,
  money,
  precise,
  colors,
  spotlight,
  who,
  Ext,
  X,
  download,
  Modal,
  short,
} from './view.jsx'
import Globe from './globe.jsx'
import { FEED, readReflector } from '../scripts/reflector/read.mjs'
import { simulateRate } from '../scripts/reflector/replay.mjs'
import {
  sample,
  deposits,
  sum,
  priceText,
  compareTerms,
  checkedArchive,
  parseClaim,
} from './oracle-model.mjs'
import { ProofPicker } from './oracle-proof.jsx'
import { fetchWindow, previewWindow } from './recent-quotes.mjs'

const at = (ts) => new Date(ts * 1000).toISOString().slice(11, 16)
const date = (ts) => new Date(ts * 1000).toISOString().slice(0, 10)
const feedURL = 'https://reflector.network/oracles/testnet/' + FEED
const income = (value) => (value > 0 ? 'op-ok' : value < 0 ? 'op-error' : '')
const names = (t) => [t('持续分成', 'Recurring'), t('新增盈利', 'High-water'), t('到期才分', 'At close')]
const describe = (mode, t) =>
  [
    t('每段分出 50% 可用利润，已付不追回。', 'Pay 50% of available profit after each leg. No clawback.'),
    t(
      '分出超过历史峰值的全部新增利润，已付不追回。',
      'Pay 100% of each gain above the prior peak. No clawback.',
    ),
    t(
      '假设中途不分润，只在结束时结算。此项仅作本地对照。',
      'Hold all profit until the end. This is a local comparison only.',
    ),
  ][mode]

function Feed({ preview }) {
  const t = useT()
  const [reading, set] = useState(null)
  const [pending, busy] = useState(false)
  const [refresh, load] = useState(location.protocol === 'file:' ? 0 : 1)
  const [now, setClock] = useState(() => Date.now() / 1000)
  useEffect(() => {
    if (!refresh) return
    let valid = true
    busy(true)
    readReflector()
      .then((result) => {
        if (valid) set(result)
      })
      .catch(() => {
        if (valid) set({ error: true })
      })
      .finally(() => {
        if (valid) {
          busy(false)
          setClock(Date.now() / 1000)
        }
      })
    return () => {
      valid = false
    }
  }, [refresh])
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now() / 1000), 30000)
    return () => clearInterval(id)
  }, [])
  const stale =
    reading && !reading.error && (now - reading.timestamp > 600 || reading.timestamp > now + 15)
  const hint = pending
    ? t('读取中…', 'Reading…')
    : !reading
      ? t('读取行情', 'Read feed')
      : reading.error
        ? t('暂不可用', 'Unavailable')
        : (stale ? t('已过期 · ', 'Stale · ') : '') +
          '$' +
          priceText(reading.price) +
          ' · ' +
          at(reading.timestamp) +
          ' UTC'
  return (
    <div className={'op-feed ' + (stale || reading?.error ? 'out' : '')}>
      <a
        href={feedURL}
        target="_blank"
        rel="noreferrer"
        title={t('查看 Reflector 测试网报价', 'Open the Reflector Testnet feed')}
      >
        <Radio size={15} /> {t('只读行情', 'Read-only feed')} · BTC/USD
      </a>
      <button
        onClick={() => load((n) => n + 1)}
        disabled={pending}
        title={t('读取最新价格，不影响历史结算', 'Refresh the current price. Settled rounds stay fixed.')}
      >
        {hint}
        <RefreshCw size={13} />
      </button>
      <button className="op-quick" onClick={preview}>
        {t('试算最近 15 分钟', 'Replay 15m')} <ArrowRight size={13} />
      </button>
    </div>
  )
}

function RecentPrices() {
  const t = useT()
  const [nonce, request] = useState(0)
  const [value, set] = useState(null)
  useEffect(() => {
    let active = true
    set(null)
    fetchWindow()
      .then((data) => previewWindow(engine, data))
      .then((result) => {
        if (active) set(result)
      })
      .catch((err) => {
        if (active) set({ error: err.code === 'STALE' ? 'stale' : 'missing' })
      })
    return () => {
      active = false
    }
  }, [nonce])
  return (
    <>
      <p>
        {t(
          '从 Reflector 测试网只读获取四个连续报价。用三段模拟看涨头寸在浏览器复算，无真实下单、签名或转账。',
          'Read four consecutive Reflector Testnet prices and simulate three UP positions in your browser. No orders, signatures or transfers.',
        )}
      </p>
      {!value ? (
        <p role="status">{t('正在读取四个报价…', 'Reading four prices…')}</p>
      ) : value.error ? (
        <p className="op-error" role="status">
          {value.error === 'stale'
            ? t(
                '最新价格已过期或设备时间异常，无法继续。',
                'Latest observation is stale or the device clock is off.',
              )
            : t(
                '当前无法取得连续的四个有效报价，请稍后重试。',
                'A complete window is unavailable. Please retry later.',
              )}
        </p>
      ) : (
        <>
          <div className="op-pair">
            <h3>BTC/USD · {date(value.observations.at(-1).timestamp)} UTC</h3>
            <Ext href={feedURL}>Reflector</Ext>
          </div>
          {value.observations.map((o, i) => {
            const step = value.plans[0].steps[i - 1]
            return (
              <div className="op-pair op-ruled" key={o.timestamp}>
                <span>{at(o.timestamp)}</span>
                <code title={o.price}>{priceText(o.price, true)}</code>
                <code className={income(step?.delta)}>
                  {i === 0
                    ? t('起点', 'Start')
                    : step
                      ? money(step.delta, true) + ' XLM'
                      : t('已停止', 'Skipped')}
                </code>
              </div>
            )
          })}
          <p>
            {t('整轮模拟盈亏', 'Final simulated P&L')}{' '}
            <strong>{money(value.plans[0].gross, true)} XLM</strong>
            {value.skipped && t(' · 触发停止，跳过末段', ' · Drawdown stop. Last leg skipped.')}
          </p>
          <div className="op-matrix">
            <div className="op-matrixrow">
              <span>{t('条款', 'Terms')}</span>
              <span>{t('提前分润', 'Paid early')}</span>
              <span>{t('保证金扣减', 'Bond used')}</span>
              <span>{t('担保人净额', 'A+B net')}</span>
            </div>
            {value.plans.map((p, i) => (
              <div className="op-matrixrow" key={i}>
                <span>{names(t)[i]}</span>
                <span>{money(p.paid)}</span>
                <span>{money(p.bondUsed)}</span>
                <span className={income(p.backers)}>{money(p.backers, true)}</span>
              </div>
            ))}
          </div>
          <small>
            {t(
              '每份成本 0.60，三段依次 100、100、50 份。计价为测试 XLM。仅试算本次读取的时段。',
              '100, 100 and 50 units at 0.60. Amounts in test XLM. This is a snapshot of the stated window.',
            )}
          </small>
        </>
      )}
      <div className="op-tools">
        <button disabled={!value} onClick={() => request((n) => n + 1)}>
          <RefreshCw size={14} />
          {t('重新取价', 'Refresh prices')}
        </button>
        {value?.plans && (
          <button
            onClick={() =>
              download('Orbit-local-' + value.active.t0 + '.json', {
                type: 'Read-only local preview',
                feed: FEED,
                decimals: 14,
                asset: 'BTC',
                base: 'USD',
                units: 'stroops',
                rules: ['recurring-50', 'new-highs-100', 'close-only'],
                ...value,
              })
            }
          >
            <Download size={14} />
            {t('下载本地试算', 'Export preview')}
          </button>
        )}
      </div>
    </>
  )
}

function Plot({ observations, plan, selected, inspect }) {
  const t = useT()
  const raw = observations.map((o) => BigInt(o.price))
  const hi = raw.reduce((a, b) => (a > b ? a : b)),
    lo = raw.reduce((a, b) => (a < b ? a : b))
  const points = raw.map((p, i) => [
    8 + (i * 260) / (raw.length - 1),
    hi === lo ? 46 : 79 - Number(((p - lo) * 6800n) / (hi - lo)) / 100,
  ])
  const line = points.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ')
  return (
    <div className="op-plot">
      <div className="op-pair">
        <small>{date(observations[0].timestamp)} UTC</small>
        <b>BTC/USD · 5m</b>
      </div>
      <svg
        viewBox="0 0 276 94"
        role="img"
        aria-label={t('观察时间与 BTC 美元报价', 'Scheduled BTC/USD observations')}
      >
        <defs>
          <linearGradient id="opgradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#65d9ff" stopOpacity=".24" />
            <stop offset="1" stopColor="#65d9ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[10, 45, 80].map((y) => (
          <path key={y} d={'M8 ' + y + 'H268'} stroke="#294254" strokeDasharray="3 4" />
        ))}
        <path d={line + ' L268 93 L8 93Z'} fill="url(#opgradient)" />
        <path d={line} stroke="#7acfff" strokeWidth="2" fill="none" strokeLinejoin="round" />
        {points.map(([x, y], i) => (
          <g key={x}>
            <title>
              {at(observations[i].timestamp)} · {priceText(observations[i].price, true)}
            </title>
            <circle
              cx={x}
              cy={y}
              r={selected === i ? 7 : 4}
              stroke="#071420"
              strokeWidth={2}
              fill={selected === i ? '#57ebbf' : '#8ed6ff'}
            />
          </g>
        ))}
      </svg>
      {observations.map((o, i) => (
        <button
          key={o.timestamp}
          className="op-leg"
          aria-pressed={i === selected}
          title={priceText(o.price, true)}
          onClick={() => inspect(i)}
        >
          <span>{at(o.timestamp)}</span>
          <b>{priceText(o.price)}</b>
          {i === 0 ? (
            <small>{t('起点', 'Start')}</small>
          ) : (
            <strong className={income(plan.steps[i - 1].delta)}>
              {money(plan.steps[i - 1].delta, true, 0)}
            </strong>
          )}
        </button>
      ))}
    </div>
  )
}

function Review({ plan, mode, source, round, isArchive, stress }) {
  const t = useT()
  const [entry, set] = useState('')
  const claim = parseClaim(entry)
  const diff = claim === null ? null : claim - plan.bondUsed
  const loss = Math.max(-plan.gross, 0)
  const mismatch = Math.max(0, plan.paid - Math.max(plan.gross, 0))
  const gap = loss + mismatch
  function report() {
    download('orbit-check-' + source.t0 + '-' + mode + '.json', {
      type: 'Local reconciliation only',
      source: isArchive ? 'Testnet observations' : 'Historical example',
      feed: FEED,
      base: 'USD',
      asset: 'BTC',
      decimals: 14,
      observations: source.observations,
      units: 'stroops',
      rule: ['recurring-50', 'new-highs-100', 'hypothetical-close-only'][mode],
      terms: {
        deposits,
        sizes: [100, 100, 50],
        costCents: 60,
        priceIntervalSeconds: 300,
        drawdownStopBps: 1000,
        treasuryShareBps: 3000,
        profitWeights: [24, 48, 32],
        lossWeights: [20, 48, 32],
        direction: 'up',
        equal: 'void',
        noClawback: true,
      },
      contract: round ? refBook.contract : null,
      roundId: round?.id,
      commitment: round?.commitment,
      transactions: round?.txs.map((r) => ({ name: r.name, hash: r.hash })),
      plan,
      loss,
      mismatch,
      gap,
      claim,
      difference: diff,
    })
  }
  return (
    <>
      <div className="op-pair">
        <h3>{t('本金缺口怎么来的', 'What created the shortfall?')}</h3>
        <small>
          {names(t)[mode]} · {['50%', '100%', '0%'][mode]}
        </small>
      </div>
      <small>
        {round ? 'Testnet #' + round.id : t('本地复算', 'Local calculation')} · {date(source.t0)}{' '}
        {at(source.t0)} UTC
      </small>
      {[
        [t('交易净亏', 'Net trading loss'), loss],
        [t('未追回的提前分润缺口', 'Uncovered early payouts'), mismatch],
        [t('保证金扣减（最多 100）', 'Collateral used (max 100)'), plan.bondUsed],
        [t('金库自担的超额缺口', 'Uncovered by collateral'), gap - plan.bondUsed],
      ].map(([s, v]) => (
        <div className="op-pair op-ruled" key={s}>
          <span>{s}</span>
          <code>{money(v)}</code>
        </div>
      ))}
      <p>
        {t(
          '此前分润高于最终正利润的差额计入缺口。担保人净额也包含他们在结清前收到的分润。',
          'Early payouts above the final positive profit add to the gap. A backer’s net result also includes payouts already received.',
        )}
      </p>
      <div className="op-gridtable op-details">
        <div>
          <span>{t('角色', 'Role')}</span>
          <span>{t('入金', 'In')}</span>
          <span>{t('早分', 'Early')}</span>
          <span>{t('结清', 'Release')}</span>
          <span>{t('净额', 'Net')}</span>
        </div>
        {deposits.map((amount, i) => (
          <div key={i}>
            <b>{who(t)[i]}</b>
            <span>{money(amount, false, 0)}</span>
            <span>{precise(plan.totalReceived[i] - plan.release[i])}</span>
            <span>{precise(plan.release[i])}</span>
            <strong className={income(plan.net[i])}>{precise(plan.net[i])}</strong>
          </div>
        ))}
      </div>
      <p>
        {t(
          '单位为测试 XLM，结清额含本金、余下保证金、对手余额及补分。网络费用另计。',
          'In test XLM. The release includes returned capital, unused deposits and any remaining profit. Network fees are separate.',
        )}
      </p>
      <div className="op-reconcile">
        <h3>
          <Calculator size={17} />
          {t('核对一笔索赔', 'Check a collateral claim')}
        </h3>
        <p>
          {t(
            '输入有人主张的扣减额，与合约规则复算结果比较。仅在本地核对，不会提交争议或冻结资金。',
            'Compare a proposed deduction with this agreement. This local check cannot file a challenge or freeze funds.',
          )}
        </p>
        <label>
          {t('拟扣减合计（0–100 XLM）', 'Claimed deduction (0–100 XLM)')}
          <input
            value={entry}
            placeholder="0.00"
            inputMode="decimal"
            maxLength={11}
            onChange={(e) => set(e.target.value.trim())}
          />
        </label>
        <p role="status" className={diff === 0 ? 'op-ok' : 'op-error'}>
          {!entry
            ? ''
            : claim === null
              ? t(
                  '请输入 0 到 100 之间的金额，最多七位小数。',
                  'Use 0 to 100 with up to seven decimal places.',
                )
              : diff === 0
                ? t('与规则吻合。', 'Matches the agreement.')
                : (diff > 0 ? t('多扣 ', 'Overstated by ') : t('少扣 ', 'Understated by ')) +
                  precise(Math.abs(diff)) +
                  ' XLM'}
        </p>
        <div className="op-tools">
          <button
            onClick={() =>
              set(String(plan.bondUsed === 100 * X ? 90 : Math.min(100, plan.bondUsed / X + 10)))
            }
          >
            {t('试一笔错误索赔', 'Try a mismatched claim')}
          </button>
          <button onClick={report}>
            <Download size={14} />
            {t('下载复算单', 'Export reconciliation')}
          </button>
          <button onClick={stress}>
            {t('模拟跳空亏损', 'Try a price gap')}
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </>
  )
}
function Terms({ source, plan, mode, round, isArchive }) {
  const t = useT()
  return (
    <>
      <h3>
        {isArchive
          ? t('测试网归档', 'Completed Testnet pair')
          : t('历史取样 · 离线复算', 'Historical sample · local replay')}
      </h3>
      <p>
        {isArchive
          ? t(
              '两轮在观察开始前锁定相同时间，合约按约定时间读取 BTC/USD。已封存的报价不会随右上角的实时读数改变。',
              'Both rounds fixed their observation times before the first quote. Soroban read BTC/USD for those times. Current readings cannot change this record.',
            )
          : t(
              '通过未签名的模拟调用，从 Reflector 测试网读取四个历史整数报价。此演算没有对应的 Orbit 交易，不能视为策略业绩。',
              'Four historical Reflector Testnet prices were read with unsigned RPC simulations. This example has no Orbit transactions and makes no performance claim.',
            )}
      </p>
      <div className="op-pair">
        <Ext href={feedURL}>Reflector Pulse · SEP-40</Ext>
        <code>{short(FEED)}</code>
      </div>
      <small>
        {t(
          '测试网实例为 1-of-1 签名，取样时保留约 21.3 小时。历史记录可能不再可查。',
          'This Testnet feed was 1-of-1 with about 21.3 hours of retention at sampling. Old prices may no longer be available.',
        )}
      </small>
      <h3>{t('价格如何决定盈亏', 'From a price to a payoff')}</h3>
      <p>
        {t(
          '连续做三段模拟看涨头寸，各为 100、100、50 份。每份的模拟成本为 0.60，涨时兑付 1，跌时为 0，持平退回成本。合计成本 150，最大盈利 100，由模拟对手事先存入。没有向交易所发单。',
          'Three simulated UP positions use 100, 100 and 50 units. A unit costs 0.60 and pays 1 on a rise, 0 on a fall and 0.60 on a tie. This fixed cost limits exposure to 150 and caps the gain at the counterparty’s 100 deposit. No exchange orders are placed.',
        )}
      </p>
      <div className="op-gridtable op-prices">
        <div>
          <span>UTC</span>
          <span>BTC/USD · 10⁻¹⁴</span>
          <span>{t('份数', 'Units')}</span>
          <span>{t('盈亏', 'P&L')}</span>
          <span>{t('分润', 'Payout')}</span>
        </div>
        {source.observations.map((o, i) => {
          const s = plan.steps[i - 1]
          return (
            <div key={o.timestamp}>
              <b>{at(o.timestamp)}</b>
              <span>{o.price}</span>
              <span>{s?.size || '—'}</span>
              <span>{s ? money(s.delta, true) : '—'}</span>
              <span>{s ? money(s.cut) : '—'}</span>
            </div>
          )
        })}
      </div>
      <p>
        {t(
          '达到 10% 峰值回撤则停止后续区间。这个规则不能保证在阈值处成交。持平时仍可分配此前留存的利润。',
          'A 10% drawdown at a scheduled observation stops later legs. It cannot guarantee a fill at the threshold. A tie can still pay out prior retained profit.',
        )}
      </p>
      <h3>
        {names(t)[mode]} · {round ? 'Testnet' : t('本地计算', 'Local calculation')}
      </h3>
      <p>
        {describe(mode, t)}{' '}
        {t(
          '金库每次分得 30%。其余 70% 由策略师与两位担保人按 24∶48∶32 分。赔付按实际出资 20∶48∶32 分摊。',
          'The treasury keeps 30% of each payout. The strategist and backers split 70% in the ratio 24∶48∶32. Losses use their actual deposits of 20∶48∶32.',
        )}
      </p>
      <p>
        {t(
          '到期才分仅是本地对照。若没人调用或预言机失效，超过每个终点一小时的窗口后，只结算已完成部分。',
          'At close is a hypothetical benchmark. If a caller or quote is missing for an hour after a scheduled endpoint, only completed legs can be settled via expiry.',
        )}
      </p>
    </>
  )
}

function Sensitivity({ input }) {
  const t = useT()
  const [rate, setRate] = useState(50)
  const local = useMemo(() => simulateRate(engine, input, rate), [input, rate])
  const group = local.net[2] + local.net[3]
  return (
    <section className="op-rate">
      <div>
        <div className="op-kicker">
          <SlidersHorizontal size={15} />
          {t('本地情景 · 无链上交易', 'Local scenario · no transaction')}
        </div>
        <h2>{t('只调整提前分润比例', 'Change only the payout rate')}</h2>
        <p>
          {t(
            '沿用上方报价和持续分成规则。拖动查看分润快慢如何影响两位担保人，不会更改已签协议。',
            'Keep the same prices and recurring rule. Move the slider to see the cost to both backers. Signed terms stay fixed.',
          )}
        </p>
      </div>
      <div className="op-slider">
        <label htmlFor="op-percentage">
          {t('每段分出可用利润的比例', 'Share of available profit')}
          <b>{rate}%</b>
        </label>
        <input
          type="range"
          id="op-percentage"
          min="0"
          max="100"
          step="1"
          value={rate}
          onChange={(e) => setRate(Number(e.target.value))}
        />
        <div className="op-pair">
          {[0, 50, 100].map((v) => (
            <button key={v} onClick={() => setRate(v)} aria-pressed={v === rate}>
              {v}%
            </button>
          ))}
        </div>
      </div>
      <div className="op-sensitivity" aria-live="polite">
        {[
          [t('提前分出', 'Paid early'), local.paid],
          [t('保证金扣减', 'Collateral used'), local.bondUsed],
          [t('担保人 A+B 净额', 'Backers A+B net'), group],
        ].map(([name, amount], i) => (
          <div className="op-pair" key={name}>
            <span>{name}</span>
            <b className={i === 2 ? income(amount) : ''} title={precise(amount)}>
              {money(amount, i === 2)} XLM
            </b>
          </div>
        ))}
        <button
          className="op-link"
          onClick={() =>
            download('orbit-recurring-' + rate + 'pct.json', {
              type: 'Local calculation only',
              observations: input.observations,
              rule: 'recurring',
              simulatedPayoutPercent: rate,
              units: 'stroops',
              result: local,
            })
          }
        >
          <Download size={14} />
          {t('导出此假设', 'Export scenario')} · {rate}%
        </button>
      </div>
    </section>
  )
}

function SummaryTable({ plans, mode, pick, isArchive, account }) {
  const t = useT()
  const metrics = [
    [t('提前分出', 'Paid early'), (p) => p.paid],
    [t('结清时补分', 'Profit at close'), (p) => p.topUp],
    [t('保证金扣减', 'Collateral used'), (p) => p.bondUsed],
    [t('金库净额', 'Treasury net'), (p) => p.net[0]],
    [t('担保人 A+B 净额', 'Backers A+B net'), (p) => p.backers],
  ]
  return (
    <section className="op-compare">
      <div className="op-pair">
        <h2>
          <SlidersHorizontal size={17} />
          {t('同一行情下的三份条款', 'Three agreements on the same prices')}
        </h2>
        <button onClick={account}>
          {t('核对索赔', 'Check a claim')}
          <ArrowRight size={15} />
        </button>
      </div>
      <div className="op-matrix">
        <div className="op-gridlabels">
          <small>{t('单位 · 测试 XLM', 'In test XLM')}</small>
          {names(t).map((s, i) => (
            <button key={i} aria-pressed={i === mode} onClick={() => pick(i)}>
              {s}
              <small>
                {i === 2
                  ? t('假设对照', 'Hypothetical')
                  : isArchive
                    ? 'Testnet #' + refArchive.rounds[i].id
                    : t('离线复算', 'Local replay')}
              </small>
            </button>
          ))}
        </div>
        {metrics.map(([name, metric], i) => (
          <div className="op-matrixrow" key={i}>
            <span>{name}</span>
            {plans.map((p, j) => (
              <span
                key={j}
                className={(i >= 3 ? income(metric(p)) : '') + (j === mode ? ' selected' : '')}
                title={precise(metric(p))}
              >
                {money(metric(p), i >= 3)}
              </span>
            ))}
          </div>
        ))}
      </div>
      <p>
        {t(
          '持续模式每次分出可用利润的 50%，新增模式分出新高增量的 100%。触发条件和比例都在变化。到期才分仅在本地计算。',
          'Recurring pays 50% of available profit. High-water pays 100% of new highs. Both the trigger and the rate change. At close is calculated locally.',
        )}
      </p>
    </section>
  )
}

let refArchive,
  archiveError = false
try {
  refArchive = checkedArchive(engine, refBook)
} catch {
  archiveError = true
}
const examplePlans = compareTerms(engine, sample)

export function Oracle({ source, setSource, watch, focus, expanded, expand, stress }) {
  const t = useT()
  const [mode, choose] = useState(0)
  const [frame, setFrame] = useState(source === 'settled' ? 1 : -1)
  const [panel, open] = useState(null)
  const isArchive = source === 'settled' && !!refArchive
  const input = isArchive ? refArchive.rounds[0] : sample
  const plans = isArchive ? refArchive.plans : examplePlans
  const plan = plans[mode]
  const round = isArchive && mode !== 2 ? refArchive.rounds[mode] : null
  const final = frame === -1 || frame > plan.steps.length
  const funding = frame === 0
  const leg = final || funding ? null : plan.steps[frame - 1]
  const amounts = final ? plan.release : funding ? deposits : leg.amounts
  const tx = round?.txs.find((row) =>
    final
      ? row.name === 'close'
      : funding
        ? row.name === 'open_ref'
        : row.name === 'tick_ref' && row.period === frame,
  )
  const step = useMemo(
    () => ({
      transfers: amounts
        .map((amount, id) => ({
          id,
          start: funding ? id : 5,
          end: funding ? 5 : id,
          amount,
          color: colors[id],
        }))
        .filter((o) => o.amount > 0),
    }),
    [amounts, funding],
  )
  const changed = (next) => {
    setSource(next)
    choose(0)
    setFrame(next === 'settled' ? 1 : -1)
    focus[1](-1)
    expand(false)
  }
  const action = (type, row) => open({ type, row })
  const pick = (i) => {
    choose(i)
    focus[1](-1)
  }
  const account = () => action('account')
  const route = (id) =>
    round ? action('proof', funding && id < 5 ? round.txs.find((r) => r.slot === id) : tx) : account()
  useEffect(() => {
    if (!expanded) return
    const exit = (e) => {
      if (e.key === 'Escape' && !panel) expand(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded, panel])
  const legTitle = final
    ? t('终局释放', 'Final release')
    : funding
      ? t('五方入金', 'Five deposits')
      : t('第 ' + frame + ' 段分润', 'Leg ' + frame + ' payout')
  const capitalGap = Math.max(0, plan.paid - plan.gross)
  const headline = isArchive
    ? t('同一组报价，谁收到多少钱？', 'Same prices. Who gets paid?')
    : t('策略打平了，谁亏了钱？', 'The strategy broke even. Who lost money?')
  const loss = Math.max(0, -plan.gross)
  const timing = capitalGap - loss
  const coveredLoss = Math.min(100, loss / X)
  const coveredTiming = Math.min(100 - coveredLoss, timing / X)
  return (
    <div className="oracle">
      <div className="op-top">
        <div className="segment">
          <button aria-pressed={!isArchive} onClick={() => changed('example')}>
            <Calculator size={15} />
            {t('打平案例', 'Break-even case')}
          </button>
          <button aria-pressed={isArchive} disabled={!refArchive} onClick={() => changed('settled')}>
            <BadgeCheck size={15} />
            {t('测试网实证', 'Testnet rounds')}
          </button>
        </div>
        <Feed preview={() => action('recent')} />
        <button className="watch" onClick={watch} aria-label={t('观看演示视频', 'Watch demo')}>
          <Play size={13} fill="currentColor" />
          <span>{t('演示视频', 'Watch demo')}</span>
          <b>1:36</b>
        </button>
      </div>
      {(archiveError || (source === 'settled' && !isArchive)) && (
        <p className="op-error" role="alert">
          {t(
            '测试网归档未就绪，当前显示本地计算示例。',
            'Testnet archive unavailable. Showing a local example.',
          )}
        </p>
      )}
      <div className="op-head">
        <h1>{headline}</h1>
        <p>
          {isArchive
            ? t(
                '两份协议提前锁定时间，合约按 Reflector 报价结算模拟头寸。',
                'Two agreements locked the same schedule. Soroban settled simulated positions on Reflector prices.',
              )
            : t(
                '担保人签约前，先用同一段 BTC 行情比较提前分润的代价。',
                'Compare what backers pay for an early distribution before they commit collateral.',
              )}
        </p>
        <div className="op-mobile">
          <span>
            {names(t)[mode]} · {t('担保人 A+B 净额', 'Backers A+B net')}
          </span>
          <button className={income(plan.backers)} onClick={account}>
            {money(plan.backers, true)} XLM <ArrowRight size={14} />
          </button>
        </div>
      </div>
      <div className="op-work">
        <div className="op-input">
          <div className="op-kicker">
            <Activity size={15} />
            {isArchive
              ? t('已归档报价', 'On-chain prices')
              : t('历史报价 · 本地复算', 'Historical · local replay')}
          </div>
          <h2>{t('整轮模拟盈亏', 'Final simulated P&L')}</h2>
          <div className={'op-num ' + income(plan.gross)}>
            {money(plan.gross, true)} <small>XLM</small>
          </div>
          <Plot
            observations={input.observations}
            {...{ plan, selected: final ? -1 : frame, inspect: setFrame }}
          />
          <button className="op-link" onClick={() => action('terms')}>
            {t('Reflector 与合约规则', 'Reflector & rules')}
            <CircleHelp size={15} />
          </button>
        </div>
        <div className="op-map" onPointerLeave={() => focus[1](-1)}>
          <spotlight.Provider value={focus}>
            <Globe step={step} expanded={expanded} toggle={() => expand(!expanded)} onPick={route} />
          </spotlight.Provider>
          <div className="op-map-label">
            {legTitle} <b>{money(sum(amounts))} XLM</b>
          </div>
        </div>
        <div className="op-output">
          <div className="op-kicker">
            <ShieldCheck size={15} />
            {t('本轮最终结果', 'Final balances')}
          </div>
          <div className="segment">
            {names(t).map((s, i) => (
              <button key={i} aria-pressed={mode === i} onClick={() => pick(i)}>
                {s}
              </button>
            ))}
          </div>
          <p>{describe(mode, t)}</p>
          <div className="op-used">
            <div className="op-pair">
              <span>{t('保证金扣减', 'Collateral used')}</span>
              <b>
                {money(plan.bondUsed, false, 0)} <small>/ 100</small>
              </b>
            </div>
            <div className="op-bar">
              <i style={{ width: coveredLoss + '%' }} />
              <i style={{ width: coveredTiming + '%' }} />
            </div>
            <div className="op-components">
              <span>
                {t('交易净亏', 'Trading loss')} <b>{money(loss, false, 0)}</b>
              </span>
              <span>
                {t('提前分润缺口', 'Early payout gap')} <b>{money(timing, false, 0)}</b>
              </span>
            </div>
          </div>
          <div className="op-pair op-totals">
            <span>{t('担保人 A+B 净额', 'Backers A+B net')}</span>
            <b className={income(plan.backers)}>{money(plan.backers, true)}</b>
          </div>
          <div className="op-pair op-totals">
            <span>{t('金库净额', 'Treasury net')}</span>
            <b className={income(plan.net[0])}>{money(plan.net[0], true)}</b>
          </div>
          <button className="op-main" onClick={account}>
            {t('查看五方净额', 'Review all five balances')}
            <ArrowRight size={17} />
          </button>
          {round && (
            <button
              className="op-verify"
              onClick={() =>
                action(
                  'proof',
                  round.txs.find((r) => r.name === 'tick_ref'),
                )
              }
            >
              <ScanLine size={16} />
              {t('核对链上报价与分润', 'Inspect on-chain prices & payouts')} <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="op-stage">
        <div className="op-times">
          {[
            t('入金', 'Funding'),
            ...plan.steps.map((s) => t('第 ' + s.period + ' 段', 'Leg ' + s.period)),
            t('结清', 'Close'),
          ].map((name, i) => {
            const end = i === plan.steps.length + 1
            const active = final ? end : frame === i
            return (
              <button key={i} aria-pressed={active} onClick={() => setFrame(end ? -1 : i)}>
                <span>{name}</span>
                <b>{i === 0 ? '1,200' : money(end ? sum(plan.release) : plan.steps[i - 1].cut)}</b>
              </button>
            )
          })}
        </div>
        <div className="op-evidence">
          <small>
            {round
              ? 'Testnet · #' + round.id + ' / ' + (funding ? t('协议', 'Agreement') : tx.name)
              : mode === 2
                ? t('到期才分 · 仅本地', 'At close · local only')
                : t('历史报价 · 本地计算', 'Local math · no transaction')}
          </small>
          {round ? (
            <button onClick={() => action('proof', tx)}>
              <ScanLine size={16} />
              {t('检查交易回执', 'Inspect receipt')} <ArrowRight size={14} />
            </button>
          ) : (
            <button onClick={() => changed('settled')} disabled={!refArchive}>
              {t('查看已结算的测试网轮次', 'See Testnet settlements')} <ArrowRight size={15} />
            </button>
          )}
        </div>
      </div>
      <p className="op-caption">
        {leg
          ? t(
              '本段模拟 ' +
                leg.size +
                ' 份，盈亏 ' +
                money(leg.delta, true) +
                '，分润 ' +
                money(leg.cut) +
                '。',
              'Leg ' +
                leg.period +
                ' · ' +
                leg.size +
                ' simulated units, ' +
                money(leg.delta, true) +
                ' P&L, ' +
                money(leg.cut) +
                ' paid.',
            )
          : final
            ? t(
                '已付分润不追回。结清转账含退还的存款，查看净额才知道谁实际获利。',
                'Payouts are final. The release includes returned deposits. Net balances show who gained or lost.',
              )
            : t(
                '五方合计托管 1,200 测试 XLM，包括 1,000 本金、100 保证金和 100 收益准备金。',
                'Escrow holds 1,000 in principal, 100 in collateral and 100 from the counterparty.',
              )}
        {plan.steps.at(-1).stop && (
          <strong className="op-error">
            {' '}
            {t('已触发 10% 回撤停止。', '10% drawdown stop reached.')}
          </strong>
        )}
      </p>
      <SummaryTable {...{ plans, mode, pick, isArchive, account }} />
      <Sensitivity key={input.t0} input={input} />
      {panel && (
        <Modal
          exit={() => open(null)}
          wide
          title={
            panel.type === 'proof'
              ? t('测试网回执', 'Testnet receipt')
              : panel.type === 'recent'
                ? t('最近 15 分钟 · 本地试算', 'Recent 15 minutes · local replay')
                : panel.type === 'terms'
                  ? t('行情与条款', 'Prices and rules')
                  : t('五方对账单', 'Settlement statement')
          }
        >
          <div className="modal-scroll pad op-inspect">
            {panel.type === 'proof' ? (
              <ProofPicker round={round} initial={panel.row} />
            ) : panel.type === 'recent' ? (
              <RecentPrices />
            ) : panel.type === 'terms' ? (
              <Terms {...{ source: input, plan, mode, round, isArchive }} />
            ) : (
              <Review
                {...{
                  plan,
                  mode,
                  source: input,
                  round,
                  isArchive,
                  stress: () => {
                    open(null)
                    stress()
                  },
                }}
              />
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
