// Areas: the eighteen life areas in six groups. What is on comes first as tiles (the core eight
// with the ring and status line they have always had), then every area by group with its state.
// The model is peak/engine/areas/page.js areasModel().
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Ring } from '../components/peak/Vis.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import { Sec } from '../components/peak/system/Parts.jsx'
import { usePeak } from '../peak/core.js'
import { actProfile } from '../peak/char.js'
import { areasModel } from '../peak/engine/areas/page.js'
import { ROUTES, areaPath } from '../lib/nav.js'
import '../styles/system.css'
import '../styles/areas.css'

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

// An area that is on, as a tile: a core area with its ring and status, a newer one with its icon.
function OnTile({ r }) {
  return (
    <Link className="pk-tile" to={areaPath(r.id)}>
      {r.tile
        ? <Ring p={r.tile.p} c={r.tile.c}><Icon name={r.id} /></Ring>
        : <span className="ar-tico"><Icon name={r.id} /></span>}
      <span className="pk-tn">{r.t}</span>
      <span className={'pk-ts ' + (r.tile ? r.tile.cls : 's')}>{r.line}</span>
    </Link>
  )
}

// Any area as a row of its group. A stub is listed, not linked into a page it does not have.
function AreaRow({ r }) {
  const body = (
    <>
      <span className={'ar-rico' + (r.on ? ' on' : '')}><Icon name={r.id} /></span>
      <span className="ar-rm">
        <span className="ar-rt">{r.t}</span>
        <span className="ar-rs">{r.sub}</span>
      </span>
      <span className={'ar-state' + (r.on ? ' on' : '')}>{r.state}</span>
      {r.built && <Icon name="chevronRight" className="pk-chev" />}
    </>
  )
  return r.built
    ? <Link className="ar-row" to={areaPath(r.id)}>{body}</Link>
    : <div className="ar-row stub">{body}</div>
}

export default function Areas() {
  const state = usePeak()
  useArrive()
  const m = areasModel()
  return <>
    <Header title="Areas" subtitle="Eighteen areas of a life. Work on a few at a time." />
    <SysNav cur="areas" />

    <Sec title="Working on" note={<Link className="sy-link" to={ROUTES.playbook}>What to do first</Link>}>
      {m.working.length ? (
        <div className="tiles sy-tiles">
          {m.working.map(r => <OnTile key={r.id} r={r} />)}
        </div>
      ) : (
        <div className="card empty">Open an area below and choose Work on this.</div>
      )}
    </Sec>

    <div className="cols sy-cols ar-groups">
      {m.groups.map(g => (
        <Sec title={g.t} key={g.id}>
          <div className="sect-b">
            {g.areas.map(r => <AreaRow key={r.id} r={r} />)}
          </div>
        </Sec>
      ))}
    </div>
    {m.newer && <p className="pk-note">{m.newer} <Link to={ROUTES.mentor}>Open Mentor</Link></p>}

    <Details profile={state.profile} bed={m.n.bed} note={m.note} />
  </>
}
