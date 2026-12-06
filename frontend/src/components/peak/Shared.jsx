// Pieces every Peak view shares: the insight row, the 14-day charts, the check-in row,
// and the two bridges between engine data and the page (runAct, useArrive).
import { useEffect, useId } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../Icon.jsx'
import LineChart from '../LineChart.jsx'
import {
  state, ui, save, touch, toast, usePeak, key, fromKey, clock, fill, L, FIELDS,
  AREA, TONE, barsModel, sparkModel, ciOn, ciSet, ciStep
} from '../../peak/core.js'
import { splitBody } from '../../peak/vis.js'
import { actProfile } from '../../peak/char.js'
import { go, takeArrive, areaPath } from '../../lib/nav.js'
import { BedChart, Days14 } from './Vis.jsx'
import '../../styles/peak.css'

/* ---------- engine actions ---------- */

// Runs an action object carried by an insight or coach row: [label, {act, ...}].
export function runAct(desc) {
  if (!desc) return
  const {act, v, to, id} = desc
  if (act === 'go') {
    go(v, to)
    touch()   // the target may be on the page already; this re-renders it so useArrive() can act
  } else if (act === 'plan') {
    ui.pedit = id
    go(id, 'plan-' + id)
    touch()
  } else if (act === 'bed') {
    if (!actProfile({bed: v}).error) toast('Bedtime set to ' + clock(v, 0).txt + '. Cut-offs moved with it')
  } else if (act === 'copy') {
    (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject())
      .then(() => toast('Copied ' + v), () => toast('Select the number to copy it'))
  } else if (act === 'tel') {
    location.href = 'tel:' + v
  } else if (act === 'ack') {
    state.ack = key(new Date())
    save()
    toast('Good. The alert stays quiet for a week')
  }
}

// A go(view, to) target whose element was not on the page yet. The view being left can render once
// more before the new one mounts, so the target is kept until an element with that id shows up.
let held = null
const HOLD_MS = 5000

// Call in a view: after go(view, to), opens the <details> around the element with id `to`,
// scrolls it to the centre and focuses it (or the first control inside it).
export function useArrive() {
  usePeak()
  useEffect(() => {
    const asked = takeArrive()
    if (asked) held = {to: asked, at: Date.now()}
    if (!held) return
    if (Date.now() - held.at > HOLD_MS) { held = null; return }
    const el = document.getElementById(held.to)
    if (!el) return
    held = null
    const d = el.closest('details')
    if (d) d.open = true
    el.scrollIntoView({block: 'center'})
    const target = el.matches('input,select,button') ? el : el.querySelector('input,select,button') || el
    target.focus({preventScroll: true})
  })
}

// Marks the check-in as just saved: ui.saved is true for 1.8 s.
let flashTimer = 0
export function flash() {
  ui.saved = true
  touch()
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { ui.saved = false; touch() }, 1800)
}

/* ---------- insight row ---------- */

// One coach insight. showArea adds a link to its area; noPlan drops a "Make a plan" action
// (for pages that already show the plan).
export function InsRow({ x, showArea, noPlan }) {
  if (noPlan && x.act && x.act[1].act === 'plan') x = {...x, act: null}
  const [c, label] = TONE[x.tone]
  const [why, todo] = x.tone === 'alert' ? ['', x.body] : splitBody(x.body)
  const area = x.area && AREA[x.area]
  const pill = x.tone === 'alert' || x.tone === 'pattern'
  const hasTel = !!x.acts && x.acts.some(a => a[1].act === 'tel')
  // with several actions the call comes first; without a phone number, the navigation does
  const primary = a => a[1].act === 'tel' || (a[1].act === 'go' && !hasTel)
  return (
    <div className={'pk-ins ' + x.tone}>
      <span className="pk-ibadge"><Icon name={area ? x.area : 'people'} /></span>
      <div className="pk-ib">
        {(pill || (showArea && area)) && (
          <div className="pk-it">
            {pill && <span className={'pk-pill ' + c}>{label}</span>}
            {showArea && area && <Link className="pk-tiny" to={areaPath(x.area)}>{area.t}</Link>}
          </div>
        )}
        <b>{x.title}</b>
        <p className="pk-do">{todo}</p>
        {why && (
          <details className="pk-why">
            <summary>Why</summary>
            <p className="small muted">{why}</p>
          </details>
        )}
        {x.acts ? (
          <div className="pk-acts">
            {x.acts.map((a, i) => (
              <button key={i} type="button" className={'btn sm ' + (primary(a) ? 'primary' : 'tinted')} onClick={() => runAct(a[1])}>{a[0]}</button>
            ))}
          </div>
        ) : x.act ? (
          <div className="pk-acts">
            <button type="button" className="btn sm tinted" onClick={() => runAct(x.act[1])}>{x.act[0]}</button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/* ---------- charts ---------- */

// Bar chart of the last vals.length days, oldest first (null = nothing logged).
// o: {t title, max, line, lineLab, warn(v), now, empty}
export function Bars({ vals, o }) {
  const m = barsModel(vals, o)
  if (m.need) return <p className="pk-note">{m.need} more {m.empty} to draw this chart.</p>
  return (
    <div className="card pk-chart">
      <div className="pk-ch-h">
        <span className="pk-tiny">{o.t}</span>
        <span className="small"><b>{o.now || ''}</b></span>
      </div>
      <div className="pk-bars" role="img" aria-label={`${o.t}: ${m.got} entries`} style={{'--n': vals.length}}>
        {m.line != null && <span className="ln" style={{bottom: m.line + '%'}}><em>{o.lineLab || ''}</em></span>}
        {m.bars.map((b, i) => <i key={i} className={b.cls} style={{height: b.h + '%'}} />)}
      </div>
      <div className="pk-ch-x pk-tiny"><span>{m.from}</span><span>Today</span></div>
    </div>
  )
}

// Body weight: the 7-day average and every weigh-in of the last 12 weeks.
export function Spark({ e }) {
  const m = sparkModel(e)
  return (
    <div className="card pk-chart">
      <div className="pk-ch-h"><span className="pk-tiny">Weight, 7-day average</span></div>
      <p className="big">{m.big}</p>
      {m.ws.length > 1 ? (
        <div className="chart" role="img" aria-label={m.label}>
          <LineChart points={m.ws.map(w => ({t: +fromKey(w.k), y: w.v, d: w.k}))} h={110} unit="kg" axes={false} />
        </div>
      ) : (
        <p className="pk-note">Weigh in from the check-in on Today. After two weeks this shows your weekly gain against the target.</p>
      )}
    </div>
  )
}

// An area's own chart, whichever kind its chartModel() describes. Nothing when it has none.
export function AreaChart({ a, e, n }) {
  const c = a.chartModel ? a.chartModel(e, n) : null
  if (!c) return null
  if (c.kind === 'bed') return <BedChart e={e} n={n} />
  if (c.kind === 'bars') return <Bars vals={c.vals} o={c.o} />
  if (c.kind === 'days14') return <Days14 cells={c.cells} now={c.now} />
  if (c.kind === 'spark') return <Spark e={e} />
  return null
}

// Progress toward a goal: m is the goal measure ({p: 0..1}) or null, st its status ({c}).
export function GoalBar({ m, st }) {
  return <span className={'pk-bar ' + st.c}><i style={{width: (m ? Math.round(m.p * 100) : 0) + '%'}} /></span>
}

/* ---------- check-in ---------- */

// One check-in question for day k. Every tap saves; a second tap on a chosen answer clears it.
export function CiRow({ f, k, n }) {
  const labelId = useId()
  const F = FIELDS[f], v = L(k)[f]
  const commit = change => { change(); save(); flash() }
  if (F.step) {
    const unit = F.unit || 'drink'
    return (
      <div className="pk-ci">
        <span className="pk-cl" id={labelId}>{F.t}</span>
        <div className="stp pk-step" role="group" aria-labelledby={labelId}>
          <button type="button" aria-label={'One fewer ' + unit} onClick={() => commit(() => ciStep(f, k, -1))}><Icon name="minus" /></button>
          <output className="val" aria-live="polite">{v ?? '–'}</output>
          <button type="button" aria-label={'One more ' + unit} onClick={() => commit(() => ciStep(f, k, 1))}><Icon name="plus" /></button>
        </div>
      </div>
    )
  }
  return (
    <div className="pk-ci">
      <span className="pk-cl" id={labelId}>{fill(F.t, n)}</span>
      <div className="pk-cs" role="group" aria-labelledby={labelId}>
        {F.o.map(([val, text]) => {
          const on = ciOn(f, k, val)
          return (
            <button key={val} type="button" className={'chip nocap' + (on ? ' on' : '')} aria-pressed={on} onClick={() => commit(() => ciSet(f, k, val))}>
              {fill(text, n)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
