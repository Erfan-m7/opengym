// The Peak visual layer: rings, fact tiles, area tiles and the small charts.
// The numbers come from peak/vis.js and peak/core.js; this file only draws them.
import { useId } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../Icon.jsx'
import LineChart from '../LineChart.jsx'
import { fromKey, nice, score, fill, tileModel, dots14Model } from '../../peak/core.js'
import { bedChartModel, strengthChartModel, ifThenModel, rangeBarModel, flowMapModel } from '../../peak/vis.js'
import '../../styles/peak.css'

const DAY_MONTH = {day: 'numeric', month: 'short'}
const areaPath = id => '/area/' + encodeURIComponent(id)

// Peak icon ids (area ids plus check, close, plus, arrow, week, scale, people) are names in the shared icon set.
export function PIcon({ id, size, className }) {
  return <Icon name={id} size={size} className={className} />
}

// Progress ring. p is 0..1; c is the status class: w on track, l partly, a act now, s no data, p accent.
export function Ring({ p, c = 's', size = 56, children }) {
  const r = 22, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, p || 0))
  return (
    <span className={'pk-ring ' + c} style={{width: size, height: size}}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={r} className="pk-rt" />
        {v > 0 && <circle cx="26" cy="26" r={r} className="pk-ra" strokeDasharray={`${(C * v).toFixed(1)} ${C.toFixed(1)}`} />}
      </svg>
      <span className="pk-ri">{children}</span>
    </span>
  )
}

// One evidence figure: s = [figure, unit, what it means]. n (from nums()) fills {p} and the clock tokens.
export function Fact({ s, n }) {
  return (
    <div className="pk-fact">
      <b className="pk-fn">{n ? fill(s[0], n) : s[0]}{s[1] && <small>{s[1]}</small>}</b>
      <span className="small muted">{s[2]}</span>
    </div>
  )
}
// A grid of facts; trio lays three short ones on one line.
export function Facts({ items, n, trio }) {
  return <div className={'pk-facts' + (trio ? ' trio' : '')}>{items.map((s, i) => <Fact key={i} s={s} n={n} />)}</div>
}

// An area as a tile: ring, name and its status line. Opens the area page.
export function Tile({ a, e, n, dim }) {
  const t = tileModel(a, e, n)
  return (
    <Link className={'pk-tile' + (dim ? ' dim' : '')} to={areaPath(a.id)}>
      <Ring p={t.p} c={t.c}><Icon name={a.id} /></Ring>
      <span className="pk-tn">{a.t}</span>
      <span className={'pk-ts ' + t.cls}>{t.line}</span>
    </Link>
  )
}
// The same as one list row.
export function ARow({ a, e, n }) {
  const t = tileModel(a, e, n)
  return (
    <Link className="pk-arow" to={areaPath(a.id)}>
      <Ring p={t.p} c={t.c} size={40}><Icon name={a.id} /></Ring>
      <span className="pk-an">{a.t}</span>
      <span className={'pk-ts ' + t.cls}>{t.line}</span>
      <Icon name="chevronRight" className="pk-chev" />
    </Link>
  )
}

// Bedtimes over the last 14 nights as dots around the planned bedtime; the shaded band is "on time".
export function BedChart({ e, n }) {
  const m = bedChartModel(e, n)
  if (m.need) return <p className="pk-note">{m.need} more nights to draw your bedtimes.</p>
  return (
    <div className="card pk-chart">
      <div className="pk-ch-h">
        <span className="pk-tiny">Bedtime, last 14 nights</span>
        <span className="small"><b>{m.on} of {m.got} on time</b></span>
      </div>
      <div className="pk-bedc" role="img" aria-label={`Bedtimes: ${m.on} of ${m.got} within 30 minutes of ${m.bedTxt}`}>
        <span className="pk-win" style={{bottom: m.winBottom + '%', height: m.winHeight + '%'}} />
        <span className="pk-ax t">{m.axis[0]}</span>
        <span className="pk-ax m">{m.axis[1]}</span>
        <span className="pk-ax b">{m.axis[2]}</span>
        {m.pts.map((v, i) => v === null ? null : (
          <i key={i} className={Math.abs(v) <= 30 ? '' : 'late'} style={{left: (i + .5) / 14 * 100 + '%', bottom: 100 - m.y(v) + '%'}} />
        ))}
      </div>
      <div className="pk-ch-x pk-tiny">
        <span>{nice(m.ks[0], DAY_MONTH)}</span><span>Shaded = on time</span><span>Today</span>
      </div>
    </div>
  )
}

// Estimated strength per lift over the last 12 weeks, one small line each with the percent change.
export function StrengthChart({ e }) {
  const m = strengthChartModel(e)
  if (!m) return null
  return (
    <div className="card pk-chart">
      <div className="pk-ch-h"><span className="pk-tiny">Estimated strength since {nice(m.k0, DAY_MONTH)}</span></div>
      <div className="pk-slines">
        {m.rows.map(r => (
          <div className="pk-sl" key={r.id}>
            <span className="pk-sn">{r.name}</span>
            <div className="chart" role="img" aria-label={`${r.label} ${r.d >= 0 ? 'up' : 'down'} ${Math.abs(r.d)}% since ${nice(r.from, DAY_MONTH)}`}>
              <LineChart points={r.h.map(p => ({t: +fromKey(p.k), y: score(p), d: p.k}))} h={96} axes={false} />
            </div>
            <b className={'num ' + (r.d > 0 ? 'up' : r.d < 0 ? 'down' : '')}>{r.d > 0 ? '+' : ''}{r.d}%</b>
          </div>
        ))}
      </div>
    </div>
  )
}

// 14 days of one character line: kept, missed or not answered. A weekly line shows sessions of 3 instead.
export function Dots14({ m, e }) {
  const d = dots14Model(m, e)
  if (!d) return null
  if (d.kind === 'empty') return <span className="pk-tiny">{d.text}</span>
  if (d.kind === 'week') {
    return (
      <span className="pk-d14 wk" title={d.title}>
        {d.cells.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}
        <b>{d.c}/3</b>
      </span>
    )
  }
  return (
    <span className="pk-d14" title={d.title}>
      {d.cells.map((on, i) => <i key={i} className={on === null ? '' : on ? 'on' : 'off'} />)}
      <b>{d.c}/{d.n}</b>
    </span>
  )
}

// "If X, then Y" as a when/then graphic; any other wording is shown as a sentence.
export function IfThen({ plan }) {
  const m = ifThenModel(plan)
  if (!m) return <p>{plan}</p>
  return (
    <div className="pk-ift">
      <span className="pk-ifc"><i>When</i><b>{m.when}</b></span>
      <span className="pk-ifa" aria-hidden="true"><Icon name="arrow" /></span>
      <span className="pk-ifd"><i>Then</i><b>{m.then}</b></span>
    </div>
  )
}

// Where a value sits now (the mark) against its likely range (the band).
export function RangeBar({ now, lo, hi }) {
  const m = rangeBarModel(now, lo, hi)
  if (!m) return null
  return (
    <span className="pk-rgb" aria-hidden="true">
      <i className="band" style={{left: m.left + '%', width: m.width + '%'}} />
      <i className="now" style={{left: m.now + '%'}} />
    </span>
  )
}

// A small directed graph: edges = [{from, to}], drawn as labelled nodes on an ellipse with arrows.
export function FlowMap({ edges }) {
  const head = useId()
  const m = flowMapModel(edges)
  if (!m) return null
  return (
    <svg className="pk-flow" viewBox={`0 0 ${m.W} ${m.H}`} role="img" aria-label={m.label}>
      <defs>
        <marker id={head} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" />
        </marker>
      </defs>
      {m.paths.map((d, i) => <path key={i} className="edge" d={d} markerEnd={`url(#${head})`} />)}
      {m.nodes.map(nd => (
        <g className="node" key={nd.name}>
          <rect x={(nd.x - 46).toFixed(1)} y={(nd.y - 14).toFixed(1)} width="92" height="28" rx="14" />
          <text x={nd.x.toFixed(1)} y={(nd.y + 4.5).toFixed(1)} textAnchor="middle">{nd.label}</text>
        </g>
      ))}
    </svg>
  )
}

// The train area's 14-day strip: lifted, cardio or sport, rest. cells come from AREA.train.chartModel().
export function Days14({ cells, now }) {
  return (
    <div className="card pk-chart">
      <div className="pk-ch-h"><span className="pk-tiny">Last 14 days</span><span className="small"><b>{now}</b></span></div>
      <div className="pk-days14">{cells.map((x, i) => <i key={i} className={x || 'none'} />)}</div>
      <div className="pk-ch-x pk-tiny">
        <span className="pk-lg"><i className="lift" />Lifted <i className="cardio" />Cardio or sport <i className="rest" />Rest</span>
        <span>Today</span>
      </div>
    </div>
  )
}
