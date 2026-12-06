// Today with another day picked (legacy vToday below the live day): the day strip, that day's
// note and chips, the tap list, the coach and the area tiles.
import { Link } from 'react-router-dom'
import Header from '../../Header.jsx'
import Icon from '../../Icon.jsx'
import { Ring, Tile } from '../Vis.jsx'
import { InsRow } from '../Shared.jsx'
import { LogCard } from '../LogForms.jsx'
import ReviewCard from '../ReviewCard.jsx'
import { TapList } from './CloseDay.jsx'
import { state, AREA, nice, weekNo, ciFields, vTodayModel } from '../../../peak/core.js'
import { liftGoal } from '../../../peak/vis.js'
import { dayStripModel, actDay } from '../../../peak/log.js'
import { ROUTES } from '../../../lib/nav.js'

const FULL = {weekday: 'long', day: 'numeric', month: 'long'}

function DayStrip({ days }) {
  const move = (e, i) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const to = days[i + (e.key === 'ArrowRight' ? 1 : -1)]
    if (!to) return
    actDay(to.k)
    requestAnimationFrame(() => {
      const el = document.querySelector(`.td-week [data-k="${to.k}"]`)
      if (el) el.focus({preventScroll: true})
    })
  }
  return (
    <div className="week td-week" role="group" aria-label="Pick a day">
      {days.map((d, i) => (
        <button
          key={d.k} type="button" className={'wday' + (d.today ? ' today' : '') + (d.sel ? ' sel' : '')}
          data-k={d.k} aria-pressed={d.sel} tabIndex={d.sel ? 0 : -1} aria-label={d.aria}
          onClick={() => actDay(d.k)} onKeyDown={e => move(e, i)}
        >
          <div className="lbl">{d.wd}</div>
          <div className="num">{d.d}</div>
          <span className="td-daybar"><i style={{width: d.pct + '%'}} /></span>
        </button>
      ))}
    </div>
  )
}

export default function PastDay({ n }) {
  const m = vTodayModel(n)
  const wk = weekNo(), g = liftGoal()
  const sub = (
    <span className="td-sub">
      <span className="tag acc nocap td-wk" title="Habits take about two to five months; ten weeks is a fair first milestone">
        Week {wk}
        <span className="td-wd10" aria-hidden="true">
          {Array.from({length: 10}, (_, i) => <i key={i} className={i < wk ? 'on' : ''} />)}
        </span>
      </span>
      {g && !g.miss && <Link className="tag acc nocap td-wk" to={ROUTES.gym}>{g.ex} goal {Math.round(g.p * 100)}%</Link>}
      {m.sel !== m.today && <span>Editing a past day</span>}
    </span>
  )
  return (
    <>
      <Header
        title={nice(m.sel, FULL)} subtitle={sub}
        onBack={m.sel !== m.today ? () => actDay(m.today) : undefined} backLabel="Back to today"
      />
      {m.welcome && <p className="pk-note">Welcome back. Pick up where you are: a missed day does not slow a habit down.</p>}
      {m.alert && <section className="card td-alert" role="alert"><InsRow x={m.alert} /></section>}
      <DayStrip days={dayStripModel(n, m.sel)} />
      <LogCard n={n} sel={m.sel} today={m.today} />
      <ReviewCard n={n} />
      <TapList fields={ciFields()} k={m.sel} n={n} />

      <section className="sect" aria-labelledby="td-coach-h">
        <h2 className="sect-t" id="td-coach-h">Coach</h2>
        {m.top.length ? (
          <div className="sect-b">
            <InsRow x={m.top[0]} />
            {m.top.length > 1 && (
              <details className="td-moreins">
                <summary>See {m.top.length - 1} more</summary>
                {m.top.slice(1).map((x, i) => <InsRow key={i} x={x} showArea />)}
              </details>
            )}
          </div>
        ) : (
          <div className="card empty">Log a few days and the coach starts reading your patterns.</div>
        )}
      </section>

      <section className="sect" aria-labelledby="td-areas-h">
        <div className="td-secth">
          <h2 className="sect-t" id="td-areas-h">Your areas</h2>
          <Link className="td-link" to={ROUTES.areas}>All areas</Link>
        </div>
        <div className="tiles">
          {state.areas.map(id => <Tile key={id} a={AREA[id]} e={m.today} n={n} />)}
          {state.areas.length < 3 && (
            <Link className="pk-tile dim" to={ROUTES.areas}>
              <Ring p={0} c="s"><Icon name="plus" /></Ring>
              <span className="pk-tn">Add an area</span>
              <span className="pk-ts s">Two or three at a time</span>
            </Link>
          )}
        </div>
      </section>
    </>
  )
}
