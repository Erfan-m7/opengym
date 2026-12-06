// History: finished and imported sessions (state.gym.workouts), newest first, under a map of
// training days. Days that are only in the lift log count on the map too.
import { useState } from 'react'
import Heatmap from '../../Heatmap.jsx'
import Icon from '../../Icon.jsx'
import { Button } from '../../ui.jsx'
import { usePeak, nice, plural } from '../../../peak/core.js'
import { gymHistoryModel } from '../../../peak/gym.js'
import { EXIDX } from '../../../lib/exercises.js'
import { openExercise } from '../../../lib/exercise-sheet.jsx'

const PAGE = 12

function Entry({ e }) {
  const ex = e.id ? EXIDX[e.id] : null
  const name = e.name || (ex ? ex.n : 'Unknown exercise')
  const body = <>
    <span className={'gy-tn' + (e.name ? '' : ' capitalize')}>{name}</span>
    <span className="gy-num">{[plural(e.sets, 'set'), e.best && 'best ' + e.best].filter(Boolean).join(' · ')}</span>
  </>
  // an import that could not match the library has a name and nothing to watch
  if (!ex) return <li className="acc"><span className="gy-tg">{body}</span></li>
  return (
    <li>
      <button type="button" className="gy-tg" onClick={() => openExercise(ex)}>
        {body}
        <span className="gy-play" aria-hidden="true"><Icon name="play" /></span>
        <span className="gy-sr">Watch the tutorial</span>
      </button>
    </li>
  )
}

export default function History() {
  usePeak()
  const [shown, setShown] = useState(PAGE)
  const m = gymHistoryModel()
  const dayN = Object.keys(m.days).length
  return <>
    <section className="card gy-hm" aria-labelledby="gy-hm-h">
      <h2 className="gy-ch" id="gy-hm-h">Training days</h2>
      {dayN
        ? <Heatmap values={m.days} weeks={26} label={(k, v) => `${nice(k)}: ${plural(v, 'set')}`} less="Fewer sets" more="More" />
        : <p className="small muted">Days you train show up here.</p>}
    </section>
    {m.sessions.length === 0 ? (
      <div className="empty">
        <div className="ico"><Icon name="history" /></div>
        No finished workouts yet.
        <br />
        {m.logDays
          ? `${plural(m.logDays, 'session')} from the lift log ${m.logDays === 1 ? 'is' : 'are'} on the map. Workouts you finish or import are listed here, set by set.`
          : 'Workouts you finish or import are listed here, set by set.'}
      </div>
    ) : (
      <div className="gy-hs">
        {m.sessions.slice(0, shown).map(s => (
          <article className="card gy-w" key={s.key}>
            <header className="gy-wh">
              <div>
                <h3>{s.name}</h3>
                <span className="small muted">{s.date}</span>
              </div>
              <span className="pk-tiny">{s.sub}</span>
            </header>
            <ul className="gy-tgts">{s.entries.map((e, i) => <Entry key={i} e={e} />)}</ul>
          </article>
        ))}
        {m.sessions.length > shown && <Button onClick={() => setShown(n => n + PAGE)}>Show more</Button>}
      </div>
    )}
  </>
}
