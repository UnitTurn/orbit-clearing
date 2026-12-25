import React, { useState, useEffect } from 'react'
import { inspectReceipt } from './receipt.mjs'
import { refBook } from 'orbit-data'
import { ProofPicker } from './oracle-proof.jsx'
import {
  Download,
  Box,
  ShieldCheck,
  ArrowUpRight,
  History,
  ExternalLink,
  RefreshCw,
  Check,
  ArrowRight,
  Play,
  ScanLine,
} from 'lucide-react'
import {
  useT,
  book,
  engine,
  calculate,
  defaults,
  X,
  colors,
  short,
  CopyBtn,
  Ext,
  contractURL,
  txURL,
  money,
  pct,
  precise,
  names,
  who,
  where,
  modes,
  Actor,
  Modal,
  Noted,
  reason,
  download,
  downloadReceipt,
  getReceipt,
  from64,
} from './view.jsx'

const stamp = (tx) => new Date(tx.timestamp * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
function label(t, tx) {
  return {
    createAccounts: t('创建演示账户', 'Create accounts'),
    upload: t('上传合约', 'Upload WASM'),
    deploy: t('部署合约', 'Deploy vault'),
    open: t('登记协议', 'Register terms'),
    fund: t('出资', 'Deposit') + ' · ' + who(t)[tx.slot],
    tick: t('第 ' + tx.period + ' 期', 'Period ' + tx.period),
    close: t('最终清算', 'Final release'),
  }[tx.name]
}
export function Receipt({ tx, deployment = book }) {
  const t = useT()
  const [loading, set] = useState(false),
    [feedback, msg] = useState(null)
  function compare(raw, online) {
    try {
      const { transfers } = inspectReceipt(tx, raw, deployment)
      const detail =
        transfers == null
          ? ''
          : t('，已匹配 ' + transfers + ' 笔转账', ' · ' + transfers + ' transfers matched')
      msg(
        online
          ? t(
              'RPC 已确认该账本中的交易，签名和结果一致',
              'RPC confirmed this ledger. Signature and result match',
            ) + detail
          : t('归档签名、交易哈希和结果一致', 'Archive signature, transaction hash and result match') +
              detail +
              t(
                '。离线核对不证明交易已被网络收录。',
                '. Offline checks do not establish ledger inclusion.',
              ),
      )
    } catch {
      msg(
        t(
          '回执不匹配或无法解析，请在区块浏览器中检查。',
          'Receipt mismatch or decode error. Check the explorer.',
        ),
      )
    }
  }
  async function localCheck() {
    try {
      compare(await getReceipt(tx), false)
    } catch {
      msg(
        t(
          '无法读取内嵌回执，请在源码包中查看。',
          'Could not read this archive. See the receipts in the source package.',
        ),
      )
    }
  }
  async function check() {
    set(true)
    msg(null)
    try {
      const res = await fetch(book.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTransaction',
          params: { hash: tx.hash },
        }),
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) throw Error('RPC ' + res.status)
      const { result } = await res.json()
      if (result?.status === 'SUCCESS' && result.ledger === tx.ledger) {
        compare(
          { envelope: result.envelopeXdr, result: result.resultXdr, meta: result.resultMetaXdr },
          true,
        )
      } else if (result?.status === 'NOT_FOUND')
        msg(
          t(
            '当前 RPC 已查不到此交易，请看随附的历史回执。',
            'Not in the RPC retention window. See the archived receipt.',
          ),
        )
      else
        msg(t('尚未得到匹配的确认，请查区块浏览器。', 'No matching confirmation. Inspect the explorer.'))
    } catch {
      msg(t('暂时无法连接 RPC，可下载原始回执。', 'RPC unavailable. The receipt is stored locally.'))
    } finally {
      set(false)
    }
  }
  async function save() {
    try {
      await downloadReceipt(tx, deployment)
    } catch {
      msg(
        t(
          '浏览器不支持本地解压，请从源码包 evidence 目录查看回执。',
          'Local decompression unavailable. See evidence in the source package.',
        ),
      )
    }
  }
  return (
    <div className="receipt">
      <div className="row">
        <strong>{label(t, tx)}</strong>
        <small className="gain">
          <Check size={14} /> {t('已确认', 'Confirmed')}
        </small>
      </div>
      <span className="dim mono">
        {stamp(tx)} · #{tx.ledger}
      </span>
      <div className="hashline">
        <code>{tx.hash}</code>
        <CopyBtn value={tx.hash} />
      </div>
      <div className="row links">
        <Ext href={txURL(tx.hash)}>{t('浏览器', 'Explorer')}</Ext>
        <button onClick={localCheck} disabled={loading}>
          <ShieldCheck size={14} />
          {t('核对归档', 'Check archive')}
        </button>
        <button onClick={check} disabled={loading}>
          <ScanLine size={14} />
          {loading ? t('查询中…', 'Checking…') : t('在线核验', 'Check RPC')}
        </button>
        <button onClick={save}>
          <Download size={14} />
          XDR
        </button>
      </div>
      {feedback && <p role="status">{feedback}</p>}
    </div>
  )
}
export function Details({ step, round, cfg, commitment, custom, record, pick, exit }) {
  const t = useT(),
    r = step.row,
    close = step.key === 'close'
  const selected = step.transfers.find((p) => p.id === pick)
  const txs = selected && selected.tx ? [selected.tx] : step.txs
  const address =
    pick === 5 ? record?.contract || book.contract : (record?.accounts || book.accounts)[pick]
  return (
    <Modal title={(pick != null ? who(t)[pick] + ' · ' : '') + step.title} exit={exit}>
      <div className="modal-scroll pad">
        {pick != null && (
          <div className="kv">
            <span>
              {where(t)[pick]} · {t('示意地点', 'illustrative location')}
            </span>
            {record && (
              <div className="inline mono">
                {short(address)}
                <CopyBtn value={address} />
              </div>
            )}
          </div>
        )}
        {selected && (
          <div className="receiptSum" style={{ color: selected.color }}>
            {precise(selected.amount)} <small>XLM</small>
          </div>
        )}
        {pick != null && pick !== 5 && !selected && (
          <Noted>
            {t('该角色在此步没有转账。', 'No funds moved for this participant at this step.')}
          </Noted>
        )}
        {step.key === 'tick' && (
          <>
            <div className="kv">
              <span>{t('毛净值高点', 'Peak before payouts')}</span>
              <b>{money(1000 * X + r.peak)} XLM</b>
            </div>
            <div className="kv">
              <span>{t('累计交易净利润', 'Trading P&L to date')}</span>
              <b>{precise(r.gross)}</b>
            </div>
            <div className="kv">
              <span>{t('上期末已分', 'Previously distributed')}</span>
              <b>{precise(r.paid - r.slice)}</b>
            </div>
            <div className="kv">
              <span>
                {cfg.mode
                  ? t('上期盈利高点', 'Prior profit high')
                  : t('分成前未分配净额', 'Net before payout')}
              </span>
              <b>{precise(cfg.mode ? r.oldPeak : r.available)}</b>
            </div>
            <div className="kv">
              <span>{t('本期分润', 'Period payout')}</span>
              <b className="gain">{precise(r.slice)}</b>
            </div>
            <Noted negative={r.stopped}>{reason(t, cfg, r)}</Noted>
          </>
        )}
        {close && (
          <>
            <div className="kv">
              <span>{t('累计交易净利润', 'Cumulative trading P&L')}</span>
              <b>{money(r.gross, true)} XLM</b>
            </div>
            <div className="kv">
              <span>{t('前期已分 / 其中主池', 'Prior distributions / pool')}</span>
              <b>
                {precise(r.paid)} / {precise(r.paid * 0.3)}
              </b>
            </div>
            <div className="kv">
              <span>{t('到期补分留存利润', 'Residual profit paid')}</span>
              <b>{precise(round.close.sweep)} XLM</b>
            </div>
            <div className="kv">
              <span>{t('本金缺口 / 实付赔偿', 'Shortfall / covered')}</span>
              <b>
                {precise(round.close.loss)} / {precise(round.close.cover)}
              </b>
            </div>
            <div className="kv">
              <span>{t('未覆盖亏损', 'Uncovered loss')}</span>
              <b>{precise(round.close.uncovered)}</b>
            </div>
            {round.close.loss > 0 && r.paid > 0 && (
              <Noted negative>
                {t(
                  '已发放的分成不追回。担保人承担的是分成后的本金缺口，所以即使策略最终亏损，主池也可能保留前期分润。',
                  'Earlier distributions are final. Backers cover the post-payout principal shortfall. The treasury may retain earlier profit even when the strategy ends at a loss.',
                )}
              </Noted>
            )}
          </>
        )}
        {step.key === 'open' && (
          <>
            <h3>{t('策略参数承诺', 'Terms commitment')}</h3>
            <div className="hashline">
              <code>{commitment}</code>
              <CopyBtn value={commitment} />
            </div>
            <p>
              {t(
                '公开模板按 0.60 买入，按约定的报价序列结算。交易和地理位置均为模拟。',
                'The public template enters at 0.60 and settles against precommitted quotes. Quotes and locations are illustrative.',
              )}
            </p>
            {custom && (
              <>
                <div className="kv">
                  <span>AES-GCM · {custom.seal.bytes} B</span>
                  <span>RSA-OAEP · {custom.seal.wrapped} B</span>
                </div>
                <code className="long">{custom.seal.cipher}</code>
              </>
            )}
          </>
        )}
        {step.transfers.length > 0 && (
          <>
            <h3>
              {t('转账明细', 'Transfers')} <small>XLM</small>
            </h3>
            {step.transfers.map((f) => (
              <div className="kv" key={f.id}>
                <span className="inline">
                  <i className="dot" style={{ background: f.color }} />
                  {who(t)[f.start]} <ArrowRight size={13} /> {who(t)[f.end]}
                </span>
                <b>{precise(f.amount)}</b>
              </div>
            ))}
          </>
        )}
        {txs.map((tx) => (
          <Receipt key={tx.hash} tx={tx} deployment={record?.contract ? record : book} />
        ))}
        {!record && (
          <Noted>{t('离线实验，未广播任何交易。', 'Local simulation. No transaction was sent.')}</Noted>
        )}
      </div>
    </Modal>
  )
}

export function Ledger({ round, cfg, record, show, go, commitment }) {
  const t = useT()
  const alt = calculate(engine, { ...cfg, mode: 1 - cfg.mode, rate: cfg.mode ? 50 : 100 })
  const c = round.close
  const exportRun = () =>
    download('orbit-' + (record?.id || 'local') + '.json', {
      source: record ? 'Stellar Testnet' : 'Offline simulation',
      units: 'stroops',
      terms: cfg,
      commitment,
      deposits: round.seed,
      periods: round.rows,
      close: c,
      transactions: record?.txs || [],
    })
  const column = [
    t('周期', 'Period'),
    t('价格', 'Price'),
    t('交易净利润', 'Trade P&L'),
    t('回撤', 'Drawdown'),
    t('本期分成', 'Payout'),
    t('未分配净额', 'Retained'),
    cfg.mode ? t('对照 · 持续 50%', 'Alt · 50% recurring') : t('对照 · 仅新增', 'Alt · new highs'),
  ]
  return (
    <section className="document">
      <div className="doc-heading">
        <div>
          <h1>{t('压力测试分润账本', 'Stress test ledger')}</h1>
          <p>
            {t(
              '下表覆盖整轮交易，金额单位为 XLM。点击任一期查看详细资金去向。',
              'Full agreement in XLM. Select a period to inspect its cash flows.',
            )}
          </p>
        </div>
        <button className="outline" onClick={exportRun}>
          <Download size={16} />
          {t('导出账本', 'Export JSON')}
        </button>
      </div>
      <section className="panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {column.map((l) => (
                  <th key={l}>{l}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {round.rows.map((r, i) => (
                <tr key={i} onClick={() => show(i + 3)}>
                  <td>
                    <button className="link">
                      P{String(i + 1).padStart(2, '0')} · D{r.day}
                    </button>
                  </td>
                  <td>{(r.q / 100).toFixed(2)}</td>
                  <td className={r.gross < 0 ? 'loss' : ''}>{money(r.gross, true)}</td>
                  <td className={r.stopped ? 'loss' : ''}>{pct(r.dd)}</td>
                  <td className="gain">{precise(r.slice)}</td>
                  <td className={r.retained < 0 ? 'loss' : ''}>{precise(r.retained)}</td>
                  <td className="dim">{precise(alt.rows[i].slice)}</td>
                  <td>
                    <ArrowUpRight size={15} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr onClick={() => show(round.steps.length - 1)}>
                <td>
                  <button>{t('结清补分', 'Sweep')}</button>
                </td>
                <td colSpan={3} />
                <td>{precise(c.sweep)}</td>
                <td>0.00</td>
                <td>{precise(alt.close.sweep)}</td>
                <td>
                  <ArrowUpRight size={15} />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="footnote">
          {t(
            '对照列用相同价格路径在本地重算。净额低于零表示尚未弥补的本金缺口。最后一期之后，结清时分完剩余正利润。',
            'The comparison column uses local calculations on the same quotes. Negative retained amounts are principal shortfalls. The final release pays out outstanding positive profit.',
          )}
        </p>
      </section>
      <div className="twocol">
        <section className="panel spaced">
          <h2>{t('各方对账', 'Account reconciliation')}</h2>
          <div className="table-scroll">
            <table className="compact">
              <thead>
                <tr>
                  {[t('角色', 'Party'), t('出资', 'In'), t('累计收回', 'Out'), t('净变动', 'Net')].map(
                    (x) => (
                      <th key={x}>{x}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {c.profits.map((p, i) => (
                  <tr key={i}>
                    <td>
                      <span className="inline">
                        <i className="dot" style={{ background: colors[i] }} />
                        {who(t)[i]}
                      </span>
                    </td>
                    <td>{money(round.seed[i])}</td>
                    <td title={precise(c.totals[i])}>{money(c.totals[i])}</td>
                    <td className={p < 0 ? 'loss' : 'gain'} title={precise(p)}>
                      {money(p, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t('合计', 'Total')}</td>
                  <td>1,200.00</td>
                  <td>{money(c.totals.reduce((a, b) => a + b, 0))}</td>
                  <td>{money(c.profits.reduce((a, b) => a + b, 0))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p>
            {t(
              '以最小单位记账，显示值四舍五入。网络手续费未计入本金与利润。',
              'Exact stroop accounting, with rounded display values. Network fees excluded.',
            )}
          </p>
        </section>
        <section className="panel spaced">
          <h2>{t('清算条款', 'Clearing terms')}</h2>
          <div className="kv">
            <span>{t('结算间隔', 'Interval')}</span>
            <b>
              {cfg.days}
              {t(' 天', ' days')} · {cfg.mode ? t('仅新增', 'New highs') : cfg.rate + '%'}
            </b>
          </div>
          <div className="kv">
            <span>{t('出资权重', 'Contribution weights')}</span>
            <b>
              {cfg.stake} × {(cfg.boost / 100).toFixed(2)} ∶ {cfg.a} ∶ {100 - cfg.a - cfg.stake}
            </b>
          </div>
          <div className="kv">
            <span>{t('保证金赔付', 'Bond drawn')}</span>
            <b>{money(c.cover)} XLM</b>
          </div>
          <div className="kv">
            <span>{t('未覆盖亏损', 'Uncovered loss')}</span>
            <b className={c.uncovered ? 'loss' : ''}>{money(c.uncovered)} XLM</b>
          </div>
          <p>
            {t(
              '资金池固定获得分成的 30%，另 70% 按加权出资分配。触及 10% 峰值回撤时停止交易。已分出的盈利不追回，净缺口由保证金有限赔付。',
              'The pool takes 30%. The remaining 70% follows weighted contributions. A 10% drawdown halts the strategy. Past distributions are not clawed back. Collateral covers a limited shortfall.',
            )}
          </p>
          <button className="outline" onClick={() => go(round.steps.length - 1)}>
            <Play size={15} />
            {t('查看最终清算', 'Go to release')}
          </button>
        </section>
      </div>
    </section>
  )
}

export function Evidence({ start, initial = 0, openOracle }) {
  const t = useT(),
    [choice, pick] = useState(initial)
  const [selected, select] = useState(null)
  const group = book.rounds[choice]
  const txs = group?.txs || book.setup
  const total = book.setup.length + book.rounds.reduce((n, r) => n + r.txs.length, 0)
  return (
    <section className="document">
      <div className="doc-heading">
        <div>
          <h1>{t('链上凭证', 'Testnet evidence')}</h1>
          <p>
            {t(
              '下方记录使用临时测试账户。离线算例及实时只读报价不计入交易。',
              'These receipts use temporary accounts. Local examples and read-only prices are excluded.',
            )}
          </p>
        </div>
        {refBook && (
          <button className="outline" onClick={() => download('Orbit-reflector.json', refBook)}>
            <Download size={16} />
            {t('导出 V2 记录', 'Export V2 log')}
          </button>
        )}
      </div>
      {refBook && (
        <section className="panel spaced op-evidence-panel">
          <div className="op-pair">
            <h2>
              <ShieldCheck size={18} /> V2 · Reflector BTC/USD
              <span className="tag">
                {refBook.setup.length + refBook.rounds.reduce((a, r) => a + r.txs.length, 0)} TX
              </span>
            </h2>
            <button className="op-link" onClick={openOracle}>
              {t('对照两轮', 'Compare rounds')} <ArrowRight size={14} />
            </button>
          </div>
          <div className="hashline">
            <code>{refBook.contract}</code>
            <CopyBtn value={refBook.contract} />
          </div>
          <p>
            {t(
              '两份协议在行情形成前签署。合约逐段读取指定时间的报价，仓位为模拟。测试网预言机取样时为 1-of-1 签名，保留约 21.3 小时。点击任一轮查看交易。',
              'Both agreements predate the observations. Soroban read scheduled prices for simulated positions. This Testnet feed was 1-of-1 with about 21.3 hours of price history at sampling. Choose a round to inspect a transaction.',
            )}
          </p>
          <div className="op-tools">
            {refBook.rounds.map((r) => (
              <button key={r.id} onClick={() => select(r)}>
                <ScanLine size={15} /> #{r.id} ·{' '}
                {r.mode ? t('新增盈利', 'High-water') : t('持续分成', 'Recurring')} · {r.txs.length} TX
              </button>
            ))}
            <Ext href={txURL(refBook.setup.find((tx) => tx.name === 'deploy').hash)}>
              {t('部署交易', 'Deployment')}
            </Ext>
          </div>
        </section>
      )}
      {selected && (
        <Modal
          title={'V2 · #' + selected.id + ' · ' + t('交易回执', 'Testnet receipt')}
          exit={() => select(null)}
          wide
        >
          <div className="modal-scroll pad op-inspect">
            <ProofPicker round={selected} initial={selected.txs.find((row) => row.name === 'tick_ref')} />
          </div>
        </Modal>
      )}
      <div className="panel contract-card">
        <div>
          <h3>
            <Box size={17} /> V1 · {t('压力测试', 'Stress tests')} <span className="tag">{total} TX</span>
          </h3>
          <div className="hashline">
            <code>{book.contract}</code>
            <CopyBtn value={book.contract} />
          </div>
        </div>
        <div className="op-tools">
          <button onClick={() => download('Orbit-testnet.json', book)}>
            <Download size={15} />
            {t('导出 V1 记录', 'Export V1 log')}
          </button>
          <Ext href={contractURL}>{t('合约浏览器', 'Contract explorer')}</Ext>
        </div>
      </div>
      <div className="chain-grid">
        <aside className="panel spaced groups">
          <h3>{t('公开样例', 'Recorded runs')}</h3>
          {[...names(t).slice(0, 4), t('合约部署', 'Deployment')].map((n, i) => (
            <button key={i} aria-pressed={i === choice} onClick={() => pick(i)}>
              {n}
              <small>{(book.rounds[i]?.txs || book.setup).length} TX</small>
            </button>
          ))}
          {group && (
            <button className="primary" onClick={() => start(choice)}>
              <Play size={14} />
              {t('从头回放', 'Replay')}
            </button>
          )}
          <p>
            {t(
              '测试网可能定期重置。在线核验依赖 RPC 的保留时间。已保存原始交易、事件与结果，重置后仍可在本地查看。',
              'Testnet resets and RPC retention can limit online checks. Archived transactions, events and results are available locally.',
            )}
          </p>
        </aside>
        <div className="tx-list">
          {group && (
            <div className="panel spaced commitment">
              <span className="dim">SHA-256 · {t('协议指纹', 'Agreement')}</span>
              <div className="hashline">
                <code>{group.commitment}</code>
                <CopyBtn value={group.commitment} />
              </div>
            </div>
          )}
          {txs.map((tx) => (
            <Receipt key={tx.hash} tx={tx} />
          ))}
        </div>
      </div>
    </section>
  )
}
