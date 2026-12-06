import { useState } from 'react'
import { EXDB, BODYPARTS, equipmentOf } from '../lib/exercises.js'
import { openExercise } from '../lib/exercise-sheet.jsx'
import { Thumb } from '../components/Media.jsx'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Button, SearchField } from '../components/ui.jsx'
import { usePeak } from '../peak/store.js'
import { pickedIn } from '../peak/gymrec.js'
import '../styles/gym.css'

const PAGE = 40

// The searchable exercise library: search, body-part and equipment chips, tap for the
// tutorial. Embedded in the Gym view; `header={false}` drops its own page title there.
export default function Library({ header = true }) {
  usePeak()
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')
  const [eq, setEq] = useState('')
  const [shown, setShown] = useState(PAGE)
  const ql = q.toLowerCase().trim()
  const base = EXDB.filter(e => (!bp || e.bp === bp) && (!ql || e.n.toLowerCase().includes(ql) || e.tg.includes(ql) || e.eq.includes(ql)))
  const eqOpts = equipmentOf(base)
  // Drop the equipment filter if the search narrowed it away, so you never hit a dead end.
  const eqOn = eqOpts.includes(eq) ? eq : ''
  const f = eqOn ? base.filter(e => e.eq === eqOn) : base
  const search = v => { setQ(v); setShown(PAGE) }

  return <>
    {header && <Header title="Exercises" subtitle={`${EXDB.length} exercises with animations`} />}
    <div className="gy-lsearch">
      <SearchField value={q} placeholder="Search exercises" aria-label="Search exercises"
        onChange={e => search(e.target.value)} onClear={() => search('')} />
    </div>
    <div className="chips gy-lchips" role="group" aria-label="Body part">
      <button type="button" className={'chip nocap' + (!bp ? ' on' : '')} aria-pressed={!bp} onClick={() => { setBp(''); setEq(''); setShown(PAGE) }}>All</button>
      {BODYPARTS.map(b => <button type="button" key={b} className={'chip' + (bp === b ? ' on' : '')} aria-pressed={bp === b} onClick={() => { setBp(b); setEq(''); setShown(PAGE) }}>{b}</button>)}
    </div>
    {eqOpts.length > 1 && <div className="chips gy-lchips" role="group" aria-label="Equipment">
      <button type="button" className={'chip nocap' + (!eqOn ? ' on' : '')} aria-pressed={!eqOn} onClick={() => { setEq(''); setShown(PAGE) }}>Any equipment</button>
      {eqOpts.map(x => <button type="button" key={x} className={'chip' + (eqOn === x ? ' on' : '')} aria-pressed={eqOn === x} onClick={() => { setEq(x); setShown(PAGE) }}>{x}</button>)}
    </div>}
    <p className="pk-tiny gy-lcount" aria-live="polite">{f.length === 1 ? '1 exercise' : f.length.toLocaleString('en') + ' exercises'}</p>
    <div className="list">
      {f.slice(0, shown).map(e => {
        const inS = pickedIn(e.id)
        return (
          <button type="button" key={e.id} className="item" onClick={() => openExercise(e)}>
            <Thumb ex={e} />
            <div className="grow"><div className="tt capitalize">{e.n}</div><div className="ss capitalize">{e.tg || e.bp} · {e.eq}</div></div>
            {inS.length > 0 && <span className="tag acc nocap">Session {inS.join(' and ')}</span>}
            <Icon name="chevronRight" className="chev" />
          </button>
        )
      })}
      {f.length === 0 && <div className="empty"><div className="ico"><Icon name="magnifier" /></div>No match</div>}
    </div>
    {f.length > shown && <><div style={{ height: 10 }} /><Button onClick={() => setShown(s => s + PAGE)}>Show more</Button></>}
  </>
}
