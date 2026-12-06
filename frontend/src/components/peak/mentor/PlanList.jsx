// "Your plan": the definition by section, each row "label · value · why", tappable to change it.
// The rows come from mentorHomeModel().plan (peak/mentor/home.js), which says how each value is
// edited; every edit is edit(path, value) through actPlanEdit, so it is checked by the schema and
// recorded as the person's own change. Values with no editor here open the page that owns them.
import { useState } from 'react'
import Icon from '../../Icon.jsx'
import { Button, NumberField, Switch } from '../../ui.jsx'
import { EditSheet, PickSheet } from '../system/AreaParts.jsx'
import { openArrange } from './Arrange.jsx'
import { useUI, confirmSheet } from '../../../store/useUI.js'
import { actPlanEdit, actEndTrade, actFloor } from '../../../peak/mentor/home.js'
import { go } from '../../../lib/nav.js'
import '../../../styles/areas.css'
import '../../../styles/mentor.css'

const sheet = render => useUI.getState().openSheet(render)
const DAYS = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday']]

// one of a set: the option list, with the reason the value has now
function ChoiceSheet({ r, close }) {
  return (
    <div className="ar-sheet">
      <h3>{r.label}</h3>
      {r.why && <p className="small muted ar-hint">{r.why}</p>}
      <div className="sect-b">
        {r.options.map(o => (
          <button key={String(o.id)} type="button" className="lrow tap" aria-pressed={o.id === r.value} onClick={() => { if (!actPlanEdit(r.path, o.id).error) close() }}>
            <span className="lrow-m"><span className="lrow-t">{o.t}</span></span>
            {o.id === r.value && <Icon name="check" className="lrow-k" />}
          </button>
        ))}
      </div>
      <div className="ar-sheetf"><Button type="button" onClick={close}>Cancel</Button></div>
    </div>
  )
}

// days of the week
function DaysSheet({ r, close }) {
  const [v, setV] = useState(Array.isArray(r.value) ? r.value : [])
  return (
    <div className="ar-sheet">
      <h3>{r.label}</h3>
      {r.hint && <p className="small muted ar-hint">{r.hint}</p>}
      <div className="mn-days" role="group" aria-label={r.label}>
        {DAYS.map(([d, t, long]) => {
          const on = v.includes(d)
          return <button key={d} type="button" className="mn-day" aria-pressed={on} aria-label={long} onClick={() => setV(on ? v.filter(x => x !== d) : v.concat(d))}>{t}</button>
        })}
      </div>
      <div className="ar-sheetf">
        <Button type="button" onClick={close}>Cancel</Button>
        <Button variant="primary" type="button" onClick={() => { if (!actPlanEdit(r.path, v).error) close() }}>Save</Button>
      </div>
    </div>
  )
}

// the sleep floor: two numbers that are one value
function FloorSheet({ r, close }) {
  const f = r.floor
  const [week, setWeek] = useState(f.week)
  const [night, setNight] = useState(f.night)
  const submit = e => {
    e.preventDefault()
    if (!actFloor(week, night).error) close()
  }
  return (
    <form className="ar-sheet" onSubmit={submit}>
      <h3>{r.label}</h3>
      <p className="small muted ar-hint">{r.explain} Hours, to the nearest quarter: {f.weekMin} to {f.weekMax} on average, and from {f.nightMin} up to that on any one night.</p>
      <label className="ar-numrow">
        <span className="mn-floorl">A night, averaged over a week</span>
        <NumberField className="field" value={week} nullable onChange={setWeek} />
        <span className="muted">h</span>
      </label>
      <label className="ar-numrow">
        <span className="mn-floorl">On any single night</span>
        <NumberField className="field" value={night} nullable onChange={setNight} />
        <span className="muted">h</span>
      </label>
      <p className="pk-tiny">No driving tired, whatever the floor.</p>
      <div className="ar-sheetf">
        <Button type="button" onClick={close}>Cancel</Button>
        <Button variant="primary" type="submit">Save</Button>
      </div>
    </form>
  )
}

// what tapping a row does, or null when there is nothing to do
function opener(r) {
  if (r.kind === 'link' && r.link) return () => go(r.link.v, r.link.to)
  if (r.kind === 'arrange' && r.arrange) return () => openArrange(r.arrange)
  if (!r.can) return null
  if (r.kind === 'choice') return () => sheet(close => <ChoiceSheet r={r} close={close} />)
  if (r.kind === 'days') return () => sheet(close => <DaysSheet r={r} close={close} />)
  if (r.kind === 'floor') return () => sheet(close => <FloorSheet r={r} close={close} />)
  if (r.kind === 'list' && r.options) return () => sheet(close => <PickSheet title={r.label} options={r.options} value={r.value} save={v => actPlanEdit(r.path, v)} close={close} />)
  if (r.kind === 'trade') {
    return () => confirmSheet({ title: 'End the sleep trade?', message: r.tradeNote, confirmText: 'End the trade', onConfirm: () => { actEndTrade() } })
  }
  if (['number', 'time', 'text', 'long', 'list'].includes(r.kind)) {
    return () => sheet(close => <EditSheet title={r.label} hint={[r.why, r.hint && `Allowed: ${r.hint}.`].filter(Boolean).join(' ')} kind={r.kind} value={r.value} maxLen={r.maxLen} save={v => actPlanEdit(r.path, v)} close={close} />)
  }
  return null
}

function PlanRow({ r }) {
  const sub = r.explain || r.why
  const note = r.kind === 'trade' ? r.tradeNote : r.link && r.link.label ? r.link.label : r.kind === 'arrange' && r.arrange ? 'Arrange the cards' : ''
  const main = (
    <span className="lrow-m">
      <span className="lrow-t">{r.label}</span>
      {r.wide && <span className="mn-wide">{r.valueTxt}</span>}
      {sub && <span className="lrow-s">{sub}</span>}
      {note && <span className="lrow-s mn-rownote">{note}</span>}
    </span>
  )
  if (r.kind === 'bool' && r.can) {
    return (
      <div className="lrow mn-prow">
        {main}
        <label className="mn-sw"><span className="mn-sr">{r.label}</span><Switch checked={!!r.value} onChange={v => actPlanEdit(r.path, v)} /></label>
      </div>
    )
  }
  const open = opener(r)
  const value = !r.wide && <span className="lrow-v">{r.valueTxt}</span>
  if (!open) return <div className="lrow mn-prow">{main}{value}</div>
  return (
    <button type="button" className="lrow tap mn-prow" onClick={open}>
      {main}{value}<Icon name="chevronRight" className="lrow-c" />
    </button>
  )
}

function Section({ s }) {
  return (
    <section className="sect mn-plans" aria-label={s.t}>
      <h3 className="sect-t">{s.t}</h3>
      {s.groups ? s.groups.map(g => (
        <details className="mn-grp" key={g.id}>
          <summary>
            <Icon name={g.id} />
            <b>{g.t}</b>
            <span className="pk-tiny">{g.line}</span>
          </summary>
          <div className="sect-b">
            {g.onRow && <PlanRow r={g.onRow} />}
            {g.rows.map(r => <PlanRow key={r.path} r={r} />)}
          </div>
        </details>
      )) : (
        <div className="sect-b">
          {s.rows.map(r => <PlanRow key={r.path} r={r} />)}
        </div>
      )}
      {s.note && <p className="sect-f">{s.note}</p>}
    </section>
  )
}

const LEFT = ['food', 'sleep', 'train', 'day', 'identity']

/** plan = mentorHomeModel().plan */
export default function PlanList({ plan }) {
  return (
    <>
      <p className="pk-note">{plan.note}</p>
      <div className="cols mn-cols">
        <div>{plan.sections.filter(s => LEFT.includes(s.id)).map(s => <Section key={s.id} s={s} />)}</div>
        <div>{plan.sections.filter(s => !LEFT.includes(s.id)).map(s => <Section key={s.id} s={s} />)}</div>
      </div>
    </>
  )
}
