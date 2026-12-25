import React, { useState, useMemo } from 'react'
import {
  useT,
  spotlight,
  who,
  where,
  Actor,
  Modal,
  money,
  precise,
  pct,
  defaults,
  calculate,
  engine,
  X,
  colors,
  short,
  Noted,
  CopyBtn,
  book,
} from './view.jsx'
import { seal } from './seal.mjs'
import {
  ShieldCheck,
  ChevronRight,
  LockKeyhole,
  ArrowRight,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react'

export function Distribution({ calc, amounts, onPick }) {
  const t = useT()
  const [over, hover] = React.useContext(spotlight)
  const data = calc.weights.slice(0, 4)
  return (
    <>
      <div className="stack">
        {data.map((n, i) => (
          <span
            key={i}
            style={{
              width: n / X + '%',
              background: colors[i],
              opacity: over >= 0 && over < 4 && over !== i ? 0.28 : 1,
            }}
            onPointerEnter={() => hover(i)}
            onPointerLeave={() => hover(-1)}
          />
        ))}
      </div>
      {data.map((n, i) => (
        <Actor
          key={i}
          id={i}
          detail={pct(n / X) + (i === 0 ? ' · ' + t('固定', 'fixed') : '')}
          amount={amounts ? money(amounts[i]) : pct(n / X)}
          onClick={onPick ? () => onPick(i) : null}
        />
      ))}
    </>
  )
}
function Slider({ label, v, change, min, max, step = 1, unit = '', display }) {
  return (
    <label className="slider">
      <span>
        {label}
        <strong>{display || v + unit}</strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => change(e.currentTarget.valueAsNumber)}
        style={{ '--ratio': ((v - min) / (max - min)) * 100 + '%' }}
      />
    </label>
  )
}
export function Lab({ initial, exit, accept }) {
  const t = useT()
  const [c, edit] = useState(initial),
    [pending, wait] = useState(false),
    [message, say] = useState(null)
  const [tamper, setTamper] = useState(false)
  const update = (patch) => {
    edit((s) => ({ ...s, ...patch }))
    say(null)
  }
  const calc = useMemo(() => calculate(engine, c), [c])
  const refused = !calc.admitted
  const parts = [c.stake, c.a, 100 - c.stake - c.a]
  async function begin() {
    wait(true)
    say(null)
    try {
      const result = await seal(c, tamper)
      accept(c, result)
    } catch (err) {
      say(
        tamper && err.name === 'OperationError'
          ? t(
              '密文认证失败，已阻止签约。没有资金划转。',
              'Authentication failed. The modified packet was rejected before funding.',
            )
          : String(err.message),
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title={t('约定分成与风控', 'Set up a local agreement')} exit={exit} wide>
      <div className="modal-scroll lab-body">
        <fieldset className="formcols" disabled={pending}>
          <div className="formgroup">
            <h3>{t('分成方式', 'Distribution')}</h3>
            <div className="segment">
              {[t('持续分成', 'Recurring'), t('仅分新增', 'New highs')].map((l, i) => (
                <button
                  key={l}
                  aria-pressed={i === c.mode}
                  onClick={() => update({ mode: i, rate: i ? 100 : 50 })}
                >
                  {l}
                </button>
              ))}
            </div>
            {c.mode === 0 ? (
              <Slider
                label={t('每期提取未分配净利润', 'Share of available profit')}
                v={c.rate}
                change={(rate) => update({ rate })}
                min={5}
                max={100}
                step={5}
                unit="%"
              />
            ) : (
              <p>
                {t(
                  '仅在累计净利润创新高时分配超出前高的部分。回到原高点不重复分成。',
                  'Only gains above the previous high are split. Recovery alone earns no new distribution.',
                )}
              </p>
            )}
            <div className="segments-line">
              <span>{t('结算间隔', 'Interval')}</span>
              <div className="segment">
                {[1, 7, 30].map((d) => (
                  <button key={d} aria-pressed={c.days === d} onClick={() => update({ days: d })}>
                    {d}
                    {t(' 天', 'd')}
                  </button>
                ))}
              </div>
            </div>
            <h3>
              {t('保证金出资', 'Collateral')}
              <span className="tag">100 XLM</span>
            </h3>
            <Slider
              label={t('策略师', 'Strategist')}
              v={c.stake}
              min={1}
              max={98}
              unit=" XLM"
              change={(stake) => update({ stake, a: Math.min(c.a, 99 - stake) })}
            />
            <Slider
              label={t('担保人 A', 'Backer A')}
              v={c.a}
              min={1}
              max={99 - c.stake}
              unit=" XLM"
              change={(a) => update({ a })}
            />
            <div className="kv">
              <span>{t('担保人 B', 'Backer B')}</span>
              <b>{parts[2]} XLM</b>
            </div>
            <Slider
              label={t('策略师出资权重', 'Strategist weight')}
              v={c.boost}
              min={100}
              max={150}
              step={5}
              display={(c.boost / 100).toFixed(2) + '×'}
              change={(boost) => update({ boost })}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={!!c.first}
                onChange={(e) => update({ first: +e.target.checked })}
              />
              {t('亏损时先扣策略师保证金', 'Strategist covers the first loss')}
            </label>
            <p>
              {c.first
                ? t(
                    '先扣至策略师出资额，余额由 A、B 按出资比例承担。',
                    'Use the creator bond first, then charge A and B pro rata.',
                  )
                : t(
                    '亏损按实际出资比例承担，赔付上限为各自保证金。',
                    'Each participant covers losses pro rata, capped at their deposit.',
                  )}
            </p>
            <h3>
              {t('每期模拟成交价', 'Simulated closes')}
              <span className="tag">{t('入场价', 'Entry')} 0.60</span>
            </h3>
            <div className="quotes">
              {c.quotes.map((q, i) => (
                <label key={i}>
                  P{String(i + 1).padStart(2, '0')}
                  <input
                    type="number"
                    aria-label={t('第 ' + (i + 1) + ' 期价格，单位分', 'P' + (i + 1) + ' cents')}
                    min="0"
                    max="100"
                    value={q}
                    onChange={(e) => {
                      const quotes = [...c.quotes]
                      quotes[i] = Math.max(0, Math.min(100, Math.round(Number(e.target.value))))
                      update({ quotes })
                    }}
                  />
                </label>
              ))}
            </div>
            <div className="tiny-actions">
              <span>{t('以分为单位，0 至 100', 'In cents, 0–100')}</span>
              <button
                disabled={c.quotes.length < 2}
                onClick={() => update({ quotes: c.quotes.slice(0, -1) })}
              >
                {t('− 减一期', '− Remove')}
              </button>
              <button
                disabled={c.quotes.length >= 12}
                onClick={() => update({ quotes: [...c.quotes, c.quotes.at(-1)] })}
              >
                {t('+ 加一期', '+ Add')}
              </button>
            </div>
          </div>
          <div className="formgroup preview">
            <h3>{t('每分配 100 XLM', 'Per 100 XLM paid')}</h3>
            <Distribution calc={calc} amounts={calc.weights} />
            <p>
              {t(
                '主池固定 30%。其余 70% 按以下权重分配，权重在资金到齐时锁定。',
                'The pool gets 30%. Split the other 70% by weighted deposits, frozen at activation.',
              )}
            </p>
            <div className="formula">
              {parts[0]} × {(c.boost / 100).toFixed(2)}　∶　{parts[1]}　∶　{parts[2]}
            </div>
            <h3>{t('下单前审核', 'Pre-trade limits')}</h3>
            <div className="kv">
              <span>{t('同向订单', 'Same-side orders')}</span>
              <b>
                {c.order1} + {c.order2} {t('份', 'units')}
              </b>
            </div>
            <div className="kv">
              <span>{t('合计敞口 / 上限', 'Exposure / cap')}</span>
              <b className={refused ? 'loss' : 'gain'}>{pct(calc.exposure)} / 15%</b>
            </div>
            <label className="check">
              <input
                type="checkbox"
                checked={c.order1 === 150}
                onChange={(e) =>
                  update(e.target.checked ? { order1: 150, order2: 150 } : { order1: 125, order2: 125 })
                }
              />
              {t('演示拆单超限拦截', 'Try an oversize split order')}
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={tamper}
                onChange={(e) => {
                  setTamper(e.target.checked)
                  say(null)
                }}
              />
              {t('模拟密文被篡改', 'Tamper with the packet')}
            </label>
            {refused ? (
              <Noted negative>
                {t(
                  '两笔订单各占 9%，合计 18% 超限，整批拒绝，不拨款。',
                  'Two 9% orders exceed the 15% limit together. Both are blocked before funding.',
                )}
              </Noted>
            ) : (
              <div className="projection">
                <div className="kv">
                  <span>{t('预计主池净收益', 'Pool net P&L')}</span>
                  <b className={calc.close.profits[0] < 0 ? 'loss' : 'gain'}>
                    {money(calc.close.profits[0], true)} XLM
                  </b>
                </div>
                <div className="kv">
                  <span>{t('回放结果', 'Outcome')}</span>
                  <b>
                    {calc.rows.at(-1).stopped
                      ? t('第 ' + calc.rows.length + ' 期止损', 'Stop at P' + calc.rows.length)
                      : t('正常到期', 'Maturity')}
                  </b>
                </div>
              </div>
            )}
            <p>
              {t(
                '所有自定义参数仅在本机计算。加密交付使用本地临时密钥，接收方可以解密，未连接钱包。',
                'Custom terms stay on this device. A temporary local recipient decrypts the demo packet. No wallet connection.',
              )}
            </p>
          </div>
        </fieldset>
      </div>
      {(message || refused) && (
        <div className="alert-line" role="alert">
          {message ||
            t('敞口 18% 超过上限，已拦截。', '18% exceeds the exposure limit. Funding blocked.')}
        </div>
      )}
      <footer>
        <button
          className="outline"
          disabled={pending}
          onClick={() => {
            edit({ ...defaults })
            setTamper(false)
            say(null)
          }}
        >
          <RefreshCw size={15} />
          {t('重置', 'Reset')}
        </button>
        <button className="primary" disabled={pending || refused} onClick={begin}>
          <LockKeyhole size={15} />
          {pending
            ? t('校验中', 'Checking')
            : tamper
              ? t('测试拦截', 'Test rejection')
              : t('加密并启动本地演示', 'Seal & run locally')}
          <ArrowRight size={16} />
        </button>
      </footer>
    </Modal>
  )
}
