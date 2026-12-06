// Small pieces the workout screen and its sheets share.
import { useEffect, useState } from 'react'
import { exOr } from '../../../lib/exercises.js'
import { Thumb } from '../../Media.jsx'
import Icon from '../../Icon.jsx'
import '../../../styles/workout.css'

const KIND = { acc: 'Accessory', pick: 'Your pick', extra: 'Added today' }

/** The library record for an entry (a placeholder when the id is unknown or missing). */
export const exOf = entry => exOr(entry.id)

/** What to call an entry: Peak's lift name, the accessory's name, else the library's. */
export function entryName(entry, ex = exOf(entry)) {
  return entry.ex || entry.label || (!ex.missing && ex.n) || entry.name || 'Exercise'
}

/** The line under the name: the library exercise behind a Peak name, or what kind of entry it is. */
export function entrySub(entry, ex = exOf(entry)) {
  const named = entry.ex || entry.label
  // "split squats" under "Split squat" says nothing; "barbell full squat" under "Back squat" does
  const same = (a, b) => a.toLowerCase().replace(/s$/, '') === b.toLowerCase().replace(/s$/, '')
  const lib = named && !ex.missing && !same(ex.n, String(named)) ? ex.n : ''
  if (entry.kind === 'main') return lib
  return [KIND[entry.kind], lib].filter(Boolean).join(' · ')
}

export const mmss = sec => Math.floor(sec / 60) + ':' + String(Math.round(sec) % 60).padStart(2, '0')

/** Time since `start`, ticking on its own so the workout tree does not re-render every second. */
export function Elapsed({ start }) {
  const [t, setT] = useState(() => mmss(Math.max(0, (Date.now() - start) / 1000)))
  useEffect(() => {
    const tick = () => setT(mmss(Math.max(0, Math.floor((Date.now() - start) / 1000))))
    tick()
    const iv = setInterval(tick, 1000)
    return () => clearInterval(iv)
  }, [start])
  return <span>{t}</span>
}

/**
 * One exercise of a session as a row: thumbnail, name, target. Used for the session preview and
 * for the jump list. `done`/`of` add the set count; `onClick` makes it a button.
 */
export function EntryRow({ entry, onClick, cur, done, of }) {
  const ex = exOf(entry), t = entry.target || {}
  const finished = of > 0 && done === of
  const sub = of ? [`${done}/${of} sets`, entrySub(entry, ex)].filter(Boolean).join(' · ') : entrySub(entry, ex)
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag type={onClick ? 'button' : undefined} className={'wo-prow' + (cur ? ' cur' : '')} aria-current={cur ? 'true' : undefined} onClick={onClick}>
      <Thumb ex={ex} />
      <span className="grow">
        <span className="wo-pn" style={{ display: 'block' }}>{entryName(entry, ex)}</span>
        {sub && <span className="wo-ps" style={{ display: 'block' }}>{sub}</span>}
      </span>
      {finished
        ? <><Icon name="checkCircle" className="wo-ok" /><span className="wo-sr">Done</span></>
        : <span className="wo-pt">
          <span className={t.up ? 'up' : t.adj ? 'dl' : ''}>{t.txt}</span>
          {t.range && <small>{t.range}{t.start ? ' · start' : ''}</small>}
        </span>}
    </Tag>
  )
}
