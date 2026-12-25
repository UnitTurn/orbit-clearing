import React, { useState, useEffect } from 'react'
import { runPublic } from './public-run.mjs'
import { vault } from 'orbit-data'
import { Radio, Download, ExternalLink, Play, LoaderCircle, ShieldCheck, ArrowRight } from 'lucide-react'
import {
  useT,
  Modal,
  from64,
  engine,
  calculate,
  book,
  Noted,
  Ext,
  CopyBtn,
  download,
  modes,
  short,
  who,
  txURL,
  money,
} from './view.jsx'

export function liveRecord(session) {
  if (!session) return null
  const { accounts, contract, rounds } = session.book
  const round = rounds[0]
  return {
    ...round,
    accounts,
    contract,
    txs: round.txs.map((tx) => ({ ...tx, xdr: session.archive[tx.hash] })),
  }
}
export function LiveDialog({ current, session, update, exit, playLive }) {
  const t = useT()
  const [ack, set] = useState(false)
  const running = session.busy
  const cfg = session.cfg || current
  const round = calculate(engine, cfg)
  const n = 10 + round.rows.length
  const step = session.step,
    done = session.output
  const title = (row) =>
    ({
      friendbot: t('领取测试币', 'Friendbot'),
      createAccounts: t('创建一次性账户', 'Create accounts'),
      upload: t('上传合约', 'Upload WASM'),
      deploy: t('部署合约', 'Deploy vault'),
      contract: t('合约可用', 'Contract ready'),
      open: t('登记条款', 'Commit terms'),
      fund: t('托管出资', 'Deposit') + ' · ' + who(t)[row.slot],
      waiting: t('等待第 ' + row.period + ' 期', 'Waiting for P' + row.period),
      tick: t('第 ' + row.period + ' 期', 'Period ' + row.period),
      close: t('结清', 'Release'),
      match: t('对账', 'Reconcile'),
      complete: t('已结清，金额与本地一致', 'Settled and reconciled'),
    })[row.name]
  async function launch() {
    if (!ack || running || !navigator.onLine || !window.isSecureContext) return
    update({ busy: true, cfg, log: [], step: { name: 'friendbot', done: 0 } })
    try {
      const output = await runPublic({
        contract: from64(vault),
        engine,
        examples: [cfg],
        onProgress: (row) => {
          update((s) => ({ ...s, step: row, log: row.hash ? [row, ...s.log] : s.log }))
        },
      })
      update((s) => ({ ...s, busy: false, output }))
    } catch (err) {
      update((s) => ({
        ...s,
        busy: false,
        error: String(err.message)
          .replace(/S[A-Z2-7]{55}/g, '[redacted]')
          .slice(0, 220),
      }))
    }
  }
  return (
    <Modal title={t('运行公开测试网演示', 'Run on Stellar Testnet')} exit={exit}>
      <div className="modal-scroll pad">
        <div className="kv">
          <span>{t('结算方式', 'Payout rule')}</span>
          <b>
            {modes(t)[cfg.mode]} · {cfg.rate}%
          </b>
        </div>
        <div className="kv">
          <span>{t('出资 / 策略师权重', 'Deposits / multiplier')}</span>
          <b>
            {cfg.stake} ∶ {cfg.a} ∶ {100 - cfg.stake - cfg.a}　/　{(cfg.boost / 100).toFixed(2)}×
          </b>
        </div>
        <div className="kv">
          <span>{t('主池占比 / 预计净变动', 'Pool share / projected net')}</span>
          <b>30%　/　{money(round.close.profits[0], true)} XLM</b>
        </div>
        <div className="kv">
          <span>{t('周期数 / 预计交易数', 'Periods / transactions')}</span>
          <b>
            {round.rows.length}　/　{n}
          </b>
        </div>
        {!step && (
          <>
            <Noted>
              {t(
                '仅使用 Friendbot 测试币和新生成的一次性账户，无需连接钱包。分成参数、模拟价格、合约及转账会公开。',
                'A fresh set of test identities uses Friendbot test tokens. No wallet connection. Terms, simulated prices, contract and transfers become public.',
              )}
            </Noted>
            <p>
              {t(
                '测试阶段每个模拟日对应 1 秒。根据网络和周期长度，运行可能需要数分钟。请不要关闭或刷新页面。',
                'Each simulated day takes one second. Network confirmation can take several minutes. Keep this page open.',
              )}
            </p>
            <label className="check">
              <input type="checkbox" checked={ack} onChange={(e) => set(e.target.checked)} />
              {t(
                '我同意将上述演示参数广播到 Stellar 测试网。',
                'I agree to broadcast these demo terms to Stellar Testnet.',
              )}
            </label>
            {(!navigator.onLine || !window.isSecureContext) && (
              <Noted negative>
                {t(
                  '需要网络以及安全的浏览器环境。',
                  'Requires an internet connection and secure browser context.',
                )}
              </Noted>
            )}
          </>
        )}
        {step && (
          <>
            <div className="kv live-step">
              <span className="inline">
                {running ? (
                  <LoaderCircle className="spinner" size={15} />
                ) : done ? (
                  <ShieldCheck size={16} />
                ) : null}
                {session.error ? t('已停止', 'Stopped') : title(step)}
              </span>
              <b>
                {step.done} / {n}
              </b>
            </div>
            <progress value={step.done} max={n} />
            {running && (
              <p>
                {t(
                  '正在等待账本确认。可以收起窗口，请保留此页。',
                  'Waiting on the ledger. You can dismiss the dialog, but keep the page open.',
                )}
              </p>
            )}
            {session.error && (
              <Noted negative>
                {t(
                  '本次演示未完成，已确认的测试交易仍然公开。',
                  'The run did not complete. Confirmed test transactions remain public.',
                )}{' '}
                {session.error}
              </Noted>
            )}
            {done && (
              <>
                <p>
                  {t(
                    '新合约与回执仅在当前页面保留，刷新前请导出。',
                    'Export your receipts before refreshing the page.',
                  )}
                </p>
                <div className="hashline">
                  <code>{done.book.contract}</code>
                  <CopyBtn value={done.book.contract} />
                </div>
              </>
            )}
            <div className="live-txs">
              {session.log.map((x) => (
                <div className="kv" key={x.hash}>
                  <span>{title(x)}</span>
                  <Ext href={txURL(x.hash)}>{short(x.hash)}</Ext>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <footer>
        {done ? (
          <button
            className="outline"
            onClick={() => download('Orbit-' + done.book.contract.slice(0, 8) + '.json', done)}
          >
            <Download size={15} />
            {t('导出回执', 'Export')}
          </button>
        ) : (
          <button className="outline" onClick={exit}>
            {running ? t('收起', 'Dismiss') : t('返回', 'Back')}
          </button>
        )}
        {session.error && (
          <button
            className="outline"
            onClick={() => {
              update({})
              set(false)
            }}
          >
            {t('准备新演示', 'Start over')}
          </button>
        )}
        {!step && (
          <button
            className="primary"
            disabled={!ack || !navigator.onLine || !window.isSecureContext}
            onClick={launch}
          >
            <Radio size={16} />
            {t('确认并广播', 'Confirm & send')}
          </button>
        )}
        {done && (
          <button className="primary" onClick={playLive}>
            <Play size={15} />
            {t('查看新回放', 'Replay new run')}
          </button>
        )}
      </footer>
    </Modal>
  )
}
