import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Download, ArrowRight, Film } from 'lucide-react'
import { useT, Modal } from './view.jsx'
import { enCaptions, zhCaptions } from 'orbit-data'

const assets =
  location.protocol === 'file:' && /\/dist\/[^/]*$/i.test(location.pathname) ? '../docs/' : './'
const revision = location.protocol === 'file:' ? '' : '?v=reflector-2'

// Every chapter spans 576 frames at 30 fps. The text tracks live in the HTML
// bundle so a local replay need not load a separate VTT from a file: origin.
const chapterLength = 576 / 30
function useCaptions() {
  const [tracks, setTracks] = useState(null)
  useEffect(() => {
    const sources = [zhCaptions, enCaptions].map((vtt) =>
      URL.createObjectURL(new Blob([vtt], { type: 'text/vtt;charset=utf-8' })),
    )
    setTracks(sources)
    return () => sources.forEach((src) => URL.revokeObjectURL(src))
  }, [])
  return tracks
}

export function Walkthrough({ exit, playOnOpen, jump }) {
  const t = useT()
  const player = useRef(null)
  const [current, select] = useState(0)
  const [missing, fail] = useState(false)
  const tracks = useCaptions()
  const chapters = [
    [t('盈亏打平', 'Break-even'), 4, 0, 3, 'example'],
    [t('谁来补足', 'Who pays?'), 4, 0, 3, 'example'],
    [t('预言机结算', 'Oracle'), 4, 0, 3, 'settled'],
    [t('跳空赔付', 'Price gap'), 0, 2, 4],
    [t('链上凭证', 'Receipts'), 3, 0, 3],
  ]
  const movie = assets + 'Orbit-demo.mp4' + revision
  function seek(i) {
    const video = player.current
    if (!video) return
    video.currentTime = i * chapterLength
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
              href={'https://unitturn.github.io/orbit-clearing/?watch=1&lang=' + t('zh', 'en')}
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
            poster={assets + 'cover.jpg' + revision}
            src={movie}
            onError={() => fail(true)}
            onTimeUpdate={(e) =>
              select(Math.min(chapters.length - 1, Math.floor(e.currentTarget.currentTime / chapterLength)))
            }
          >
            {/* No captions are burned in. Enable one selectable track at a time. */}
            {tracks && (
              <>
                <track kind="subtitles" src={tracks[0]} srcLang="zh" label="中文" default={t(true, false)} />
                <track kind="captions" src={tracks[1]} srcLang="en" label="English" default={t(false, true)} />
              </>
            )}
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
