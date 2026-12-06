// Areas (legacy vAreas): what he is working on, then every other life area by group.
import { useState } from 'react'
import Header from '../components/Header.jsx'
import { Tile, ARow } from '../components/peak/Vis.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import { Sec } from '../components/peak/system/Parts.jsx'
import { usePeak, vAreasModel } from '../peak/core.js'
import { actProfile } from '../peak/char.js'
import '../styles/system.css'

// "Your details": saves on every change, each field only once it holds a valid value (actProfile).
// The inputs keep their own text while typing, so "7" on the way to "72" is not thrown away.
function Details({ profile, bed, note }) {
  const [v, setV] = useState({ kg: String(profile.kg ?? ''), cm: String(profile.cm ?? ''), bed })
  const set = (k, val) => {
    const next = { ...v, [k]: val }
    setV(next)
    actProfile(next)
  }
  return (
    <details className="card sy-more-d">
      <summary>Your details</summary>
      <div className="sy-fields">
        <label className="sy-field" htmlFor="kg">
          <span>Weight, kg</span>
          <input className="timef" id="kg" name="kg" type="number" inputMode="decimal" min="40" max="200" step="0.1"
            value={v.kg} onChange={e => set('kg', e.target.value)} />
        </label>
        <label className="sy-field" htmlFor="cm">
          <span>Height, cm</span>
          <input className="timef" id="cm" name="cm" type="number" inputMode="numeric" min="140" max="220"
            value={v.cm} onChange={e => set('cm', e.target.value)} />
        </label>
        <label className="sy-field" htmlFor="bed">
          <span>Bedtime</span>
          <input className="timef" id="bed" name="bed" type="time" value={v.bed} onChange={e => set('bed', e.target.value)} />
        </label>
      </div>
      <p className="pk-tiny">{note}</p>
    </details>
  )
}

export default function Areas() {
  const state = usePeak()
  useArrive()
  const m = vAreasModel()
  return <>
    <Header title="Areas" subtitle="Work on two or three at a time." />
    <SysNav cur="areas" />

    <Sec title="Working on">
      {m.on.length ? (
        <div className="tiles sy-tiles">
          {m.on.map(a => <Tile key={a.id} a={a} e={m.e} n={m.n} />)}
        </div>
      ) : (
        <div className="card empty">Open an area below and choose Work on this.</div>
      )}
    </Sec>

    {m.grp.map(([g, list]) => (
      <Sec title={g} key={g}>
        <div className="sect-b">
          {list.map(a => <ARow key={a.id} a={a} e={m.e} n={m.n} />)}
        </div>
      </Sec>
    ))}

    <Details profile={state.profile} bed={m.n.bed} note={m.note} />
  </>
}
