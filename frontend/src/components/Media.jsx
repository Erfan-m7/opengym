import { useState } from 'react'
import { imgSrc, gifSrc } from '../lib/media-src.js'
import Icon from './Icon.jsx'

// Big autoplaying animation; tap toggles to the still frame. `compact` shrinks it.
// `minimizable` adds a minimize/expand control so the animation can stop eating the screen;
// the size is local to the mounted component (`defaultMini` picks where it starts).
export default function Media({ ex, id, compact, minimizable, defaultMini = false }) {
  const [playing, setPlaying] = useState(true)
  const [small, setSmall] = useState(defaultMini)
  if (!ex || !ex.gif) return null
  const mini = minimizable && small
  const toggleSize = e => { e.stopPropagation(); setSmall(v => !v) }
  return (
    <div className={'exmedia' + (compact ? ' compact' : '') + (mini ? ' mini' : '')} id={id} onClick={() => setPlaying(p => !p)}>
      <img decoding="async" src={playing ? gifSrc(ex) : imgSrc(ex)} alt={ex.n} />
      {minimizable && (
        <button className="giftoggle" onClick={toggleSize}>
          <Icon name={mini ? 'expand' : 'minimize'} />{mini ? 'Expand' : 'Minimize'}
        </button>
      )}
      {!mini && (
        <span className="gifhint">
          <Icon name={playing ? 'pause' : 'play'} />{playing ? 'tap to pause' : 'tap to play'}
        </span>
      )}
    </div>
  )
}

export function Thumb({ ex }) {
  if (!ex || !ex.img) return <div className="thumb thumb-x"><Icon name="dumbbell" /></div>
  return <img className="thumb" loading="lazy" decoding="async" src={imgSrc(ex)} alt="" />
}
