import React, { useRef, useState } from 'react'
import { ArrowUpRight, Download, ArrowRight, Film } from 'lucide-react'
import { useT, Modal } from './view.jsx'

const assets =
  location.protocol === 'file:' && /\/dist\/[^/]*$/i.test(location.pathname) ? '../docs/' : './'

export function Walkthrough({ exit, playOnOpen, jump }) {
  const t = useT()
  const player = useRef(null)
  const [current, select] = useState(0)
  const [missing, fail] = useState(false)
  const chapters = [
    [t('风险筛查', 'Risk screen'), 2, 0, 3],
    [t('出资权重', 'Collateral'), 0, 0, 1],
    [t('定期分成', 'Payouts'), 1, 0, 4],
    [t('跳空赔付', 'Price gap'), 0, 2, 4],
    [t('链上凭证', 'Receipts'), 3, 0, 3],
  ]
  const movie = assets + 'Orbit-demo.mp4'
  function seek(i) {
    const video = player.current
    if (!video) return
    video.currentTime = i * 19.2
    select(i)
    video.play().catch(() => {})
  }
  return (
    <Modal wide title={t('Orbit 演示导览', 'Orbit walkthrough')} exit={exit}>
      <div className="modal-scroll">
        {missing ? (
          <div className="film-missing">
            <Film size={26} />
            <p>
              {t(
                '本地视频不在当前目录，可在公开演示页观看。',
                'This copy is missing the video. Open the hosted walkthrough.',
              )}
            </p>
            <a
              className="ext"
              href="https://unitturn.github.io/orbit-clearing/?watch=1"
              rel="noreferrer"
              target="_blank"
            >
              {t('打开演示页', 'Watch online')} <ArrowUpRight size={16} />
            </a>
          </div>
        ) : (
          <video
            className="walkthrough"
            ref={player}
            controls
            playsInline
            autoPlay={!!playOnOpen}
            preload="metadata"
            poster={assets + 'cover.jpg'}
            src={movie}
            onError={() => fail(true)}
            onTimeUpdate={(e) => select(Math.min(4, Math.floor(e.currentTarget.currentTime / 19.2)))}
          >
            <track
              kind="subtitles"
              src={assets + 'zh.vtt'}
              srcLang="zh"
              label="中文"
              default={t(true, false)}
            />
            <track kind="captions" src={assets + 'en.vtt'} srcLang="en" label="English" />
          </video>
        )}
        <div className="chapters">
          {chapters.map(([name], i) => (
            <button
              key={name}
              aria-current={i === current ? 'step' : undefined}
              onClick={() => (missing ? jump(...chapters[i].slice(1)) : seek(i))}
            >
              <small>{['0:00', '0:19', '0:38', '0:58', '1:17'][i]}</small>
              {name}
            </button>
          ))}
        </div>
      </div>
      <footer>
        {!missing && (
          <a className="ext" href={movie} download="Orbit-demo.mp4">
            <Download size={15} /> MP4
          </a>
        )}
        <button className="primary" onClick={() => jump(...chapters[current].slice(1))}>
          {t('进入互动场景', 'Explore this chapter')} <ArrowRight size={16} />
        </button>
      </footer>
    </Modal>
  )
}
