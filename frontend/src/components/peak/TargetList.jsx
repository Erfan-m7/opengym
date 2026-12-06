// A day's session as a list of targets (legacy tgtList). Every lift opens its tutorial; the model
// (tgtListModel) carries the library ids behind each row, whatever program is in force.
//   k     the day
//   fold  tucks the accessories, notes and warm-up behind "Warm-up, accessories and notes"
//         (the opened-up Train step on Today)
//
// Used on Today as well as in Gym, so it stays outside the lazily loaded Gym chunk: the tutorial
// sheet (and the exercise dataset behind it) is imported only when a row is tapped.
import Icon from '../Icon.jsx'
import { usePeak } from '../../peak/store.js'
import { tgtListModel } from '../../peak/gym.js'
import '../../styles/gym.css'

const watch = ids => import('../../lib/exercise-sheet.jsx').then(m => m.openExercise(ids[0], { also: ids.slice(1) }))

/** The body of a session row. With library ids it is a button that opens the tutorial. */
export function LiftBtn({ ids, children }) {
  const list = (ids || []).filter(Boolean)
  if (!list.length) return <span className="gy-tg">{children}</span>
  return (
    <button type="button" className="gy-tg" onClick={() => watch(list)}>
      {children}
      <span className="gy-play" aria-hidden="true"><Icon name="play" /></span>
      <span className="gy-sr">Watch the tutorial</span>
    </button>
  )
}

/** One row of a session list. */
export function LiftRow({ ids, className = '', children }) {
  return <li className={className}><LiftBtn ids={ids}>{children}</LiftBtn></li>
}

export function AccRows({ acc }) {
  return acc.map(a => (
    <LiftRow key={a.name} ids={a.ids} className="acc">
      <span className="gy-tn">{a.name}</span>
      <span className="gy-num">{a.sr}</span>
    </LiftRow>
  ))
}

export default function TargetList({ k, fold }) {
  usePeak()
  const m = tgtListModel(k, fold)
  const extra = <>
    {m.fold && <ul className="gy-tgts"><AccRows acc={m.acc} /></ul>}
    {m.notes.map(n => (
      <p className="gy-adjl nt" key={n.ex}><span className="gy-adjd" aria-hidden="true" />{n.ex}: {n.text}</p>
    ))}
    <p className="pk-tiny gy-warm">{m.warm}</p>
  </>
  return (
    <div className="gy-tl">
      <p className="small gy-sess"><b>{m.title}</b> · {m.sub} · {m.about}</p>
      <ul className="gy-tgts">
        {m.targets.map(y => (
          <LiftRow key={y.id} ids={y.ids} className={y.start ? 'new' : ''}>
            <span className="gy-tn">
              {y.ex}
              {y.up && <><span className="gy-up" aria-hidden="true"> ↑</span><span className="gy-sr"> (more weight than last time)</span></>}
              {y.adj && <span className="gy-adjd" title={y.adj} aria-hidden="true" />}
              <span className="pk-tiny gy-rr">{y.range}</span>
            </span>
            <b className="gy-num">{y.txt}</b>
          </LiftRow>
        ))}
        {!m.fold && <AccRows acc={m.acc} />}
      </ul>
      {m.adj.map(a => (
        <p className="gy-adjl" key={a.ex}><span className="gy-adjd" aria-hidden="true" />{a.ex}: {a.text}</p>
      ))}
      {m.fold
        ? <details className="pk-why gy-gx"><summary>{m.foldLabel}</summary>{extra}</details>
        : extra}
    </div>
  )
}
