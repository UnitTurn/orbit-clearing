import React, { useState } from 'react'
import { Download, ShieldCheck, Network } from 'lucide-react'
import { refZip, refBook } from 'orbit-data'
import { useT, txURL, short, precise, CopyBtn, from64, Ext, who, download } from './view.jsx'
import { confirmRefReceipt, verifyRefReceipt } from './ref-receipt.mjs'
import { priceText } from './oracle-model.mjs'

let decoded
async function archive() {
  if (!decoded) {
    const stream = new Blob([from64(refZip)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    decoded = await new Response(stream).json()
  }
  return decoded
}

export function TxProof({ round, row }) {
  const t = useT()
  const [local, setLocal] = useState(null)
  const [rpc, setRpc] = useState(null)
  const [busy, pending] = useState('')
  const [missing, bad] = useState(false)
  async function inspect(action) {
    if (busy) return
    pending(action)
    bad(false)
    try {
      const raw = (await archive())[row.hash]
      if (!raw) throw Error('Missing metadata')
      if (action === 'download') {
        download('Orbit-V2-' + row.hash.slice(0, 12) + '.json', {
          network: refBook.network,
          contract: refBook.contract,
          feed: refBook.feed,
          asset: refBook.asset,
          accounts: refBook.accounts,
          round,
          transaction: row,
          xdr: raw,
        })
      } else if (action === 'rpc') {
        setRpc(null)
        setRpc(await confirmRefReceipt(refBook, row, raw))
      } else {
        setLocal(null)
        setLocal(await verifyRefReceipt(refBook, round, row, raw))
      }
    } catch (error) {
      if (action === 'download') bad(true)
      else (action === 'rpc' ? setRpc : setLocal)({ ok: false, code: error.code })
    } finally {
      pending('')
    }
  }
  function message(state, online) {
    if (!state) return null
    const error =
      state.code === 'NOT_FOUND'
        ? t(
            'RPC 未找到这笔交易，可能已超出保留期。可独立核查归档。',
            'RPC has no record. History may have expired. You can still check the archive.',
          )
        : state.code === 'RPC_UNAVAILABLE'
          ? t('无法访问 RPC，未能确认上链。', 'RPC unavailable. Ledger inclusion remains unconfirmed.')
          : t(
              '凭证不符或无法解析，未通过核对。',
              'The receipt could not be matched. Check the source data.',
            )
    return (
      <p className={state.ok ? 'op-ok' : 'op-error'}>
        {state.ok
          ? online
            ? t('RPC 返回成功，账本与回执一致。', 'RPC confirmed this receipt at the recorded ledger.')
            : t(
                '归档中的源签名、合约事件及转账金额相符。',
                'Archived signature, events and transfer amounts match.',
              )
          : error}
      </p>
    )
  }
  const sample = row.period ? round.observations[row.period] : null
  return (
    <div className="op-proof">
      <div className="op-pair">
        <b>
          {row.name} · #{row.ledger}
        </b>
        <Ext href={txURL(row.hash)}>{t('浏览器查看', 'Stellar Expert')}</Ext>
      </div>
      <div className="op-hash">
        <code>{row.hash}</code>
        <CopyBtn value={row.hash} />
      </div>
      <small>
        {new Date(row.timestamp * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC ·{' '}
        {row.eventCount} {t('个事件', 'events')}
      </small>
      {sample && (
        <div className="op-code">
          <small>Observed · BTC/USD · {t('原始值', 'Raw value')} / 10¹⁴</small>
          {[round.observations[row.period - 1], sample].map((o) => (
            <code key={o.timestamp}>
              {new Date(o.timestamp * 1000).toISOString().slice(11, 16)} UTC · {o.price} →{' '}
              {priceText(o.price, true)}
            </code>
          ))}
        </div>
      )}
      {row.amounts?.map(
        (amount, i) =>
          amount > 0 && (
            <div className="op-pair" key={i}>
              <span>{who(t)[i]}</span>
              <code>+{precise(amount)} XLM</code>
            </div>
          ),
      )}
      {row.name === 'fund_ref' && (
        <div className="op-pair">
          <span>
            {who(t)[row.slot]} → {who(t)[5]}
          </span>
          <code>{precise(row.deposit)} XLM</code>
        </div>
      )}
      {row.name === 'tick_ref' && !row.amounts?.some(Boolean) && (
        <p>
          {t('已记录报价，本期没有分润转账。', 'Observation recorded. No dividend transfer was due.')}
        </p>
      )}
      <div className="op-tools">
        <button onClick={() => inspect('local')} disabled={!!busy}>
          <ShieldCheck size={15} />
          {busy === 'local' ? '…' : t('本地核对', 'Check archive')}
        </button>
        <button onClick={() => inspect('rpc')} disabled={!!busy}>
          <Network size={15} />
          {busy === 'rpc' ? '…' : t('查询测试网', 'Check RPC')}
        </button>
        <button onClick={() => inspect('download')} disabled={!!busy}>
          <Download size={15} /> XDR + JSON
        </button>
      </div>
      <div aria-live="polite">
        {message(local, false)}
        {message(rpc, true)}
        {missing && <p className="op-error">{t('无法读取归档文件。', 'Archive unavailable.')}</p>}
      </div>
      <small>
        {t(
          '离线核对只检查档案内部一致性。确认上链需要测试网 RPC 仍保留该交易。',
          'The local check establishes internal consistency. Ledger confirmation requires retained Testnet history.',
        )}
      </small>
    </div>
  )
}

export function ProofPicker({ round, initial }) {
  const t = useT()
  const [hash, set] = useState(initial?.hash)
  const row = round.txs.find((x) => x.hash === hash) || round.txs.at(-1)
  const signed = round.txs.find((tx) => tx.name === 'open_ref')
  const at = (sec) => new Date(sec * 1000).toISOString().slice(11, 19)
  function label(tx) {
    if (tx.name === 'open_ref') return t('签约', 'Commit')
    if (tx.name === 'fund_ref') return who(t)[tx.slot]
    if (tx.name === 'tick_ref') return t('第 ' + tx.period + ' 段', 'Leg ' + tx.period)
    return t('结清', 'Close')
  }
  return (
    <>
      <div className="op-pair">
        <span>{t('测试网合约', 'Testnet contract')}</span>
        <Ext href={'https://stellar.expert/explorer/testnet/contract/' + refBook.contract}>
          {short(refBook.contract, 9)}
        </Ext>
      </div>
      <div className="op-pair">
        <span>{t('协议摘要', 'Agreement digest')}</span>
        <code>
          {short(round.commitment, 9)} <CopyBtn value={round.commitment} />
        </code>
      </div>
      <div className="op-pair">
        <small>
          {round.mode ? t('新增盈利 100%', 'High-water 100%') : t('持续分成 50%', 'Recurring 50%')} · #
          {round.id}
        </small>
        <small>
          {t('签约', 'Signed')} {at(signed.timestamp)} → {t('首次观察', 'First quote')} {at(round.t0)} UTC
        </small>
      </div>
      <div className="op-picker">
        {round.txs.map((tx) => (
          <button key={tx.hash} aria-pressed={row.hash === tx.hash} onClick={() => set(tx.hash)}>
            {label(tx)}
          </button>
        ))}
      </div>
      <TxProof key={row.hash} round={round} row={row} />
    </>
  )
}
