import { useEffect, useRef } from 'react'
import { isoOf, todayISO, MONTHS } from '../lib/format.js'

// GitHub-style activity heatmap over any per-day series.
//
//   values  { 'YYYY-MM-DD': number }  intensity per day. A day that is missing, null or NaN
//           is empty; a day present with 0 still counts as "something happened" (lightest shade).
//   onDay   (iso, value) => void, called for days that have a value
//   weeks   how many past weeks to show before the current one (52 = a year, 1 = 14 days)
//   label   (iso, value) => string for the hover title; defaults to the date and the number
//   less / more   legend captions
//
// Shades are quartiles of the values on screen, so the map reads as "relative to my own
// usual" whatever the unit is.
export default function Heatmap({ values = {}, onDay, weeks = 52, label, less = 'Less', more = 'More' }) {
  const wrapRef = useRef(null)
  useEffect(() => { if (wrapRef.current) wrapRef.current.scrollLeft = wrapRef.current.scrollWidth }, [weeks])

  const has = k => typeof values[k] === 'number' && !Number.isNaN(values[k])

  const today = new Date(); today.setHours(12, 0, 0, 0)
  const end = new Date(today); end.setDate(today.getDate() - ((today.getDay() + 6) % 7))   // Monday of this week
  const start = new Date(end); start.setDate(end.getDate() - weeks * 7)

  const days = []
  for (let wk = 0; wk <= weeks; wk++) for (let d = 0; d < 7; d++) {
    const day = new Date(start); day.setDate(start.getDate() + wk * 7 + d)
    days.push(day)
  }
  const shown = days.map(isoOf).filter(has).map(k => values[k]).filter(v => v > 0).sort((a, b) => a - b)
  const q = p => (shown.length ? shown[Math.min(shown.length - 1, Math.floor(p * shown.length))] : 0)
  const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75)
  const level = k => !has(k) ? 0 : !(values[k] > 0) ? 1 : values[k] >= t3 ? 4 : values[k] >= t2 ? 3 : values[k] >= t1 ? 2 : 1

  const todayKey = todayISO()
  const months = [], cols = []
  let lastMonth = -1
  for (let wk = 0; wk <= weeks; wk++) {
    const colStart = days[wk * 7]
    const mo = colStart.getMonth()
    const showM = mo !== lastMonth && colStart.getDate() <= 7 && wk < weeks - 1
    months.push(<span key={wk}>{showM ? MONTHS[mo] : ''}</span>)
    if (colStart.getDate() <= 7) lastMonth = mo
    const cells = []
    for (let d = 0; d < 7; d++) {
      const day = days[wk * 7 + d]
      const key = isoOf(day)
      const on = has(key)
      const cls = 'hm-c l' + level(key) + (key === todayKey ? ' today' : '') + (day > today ? ' future' : '')
      const title = on ? (label ? label(key, values[key]) : key + ' · ' + values[key]) : key
      cells.push(on && onDay
        ? <button key={d} type="button" className={cls} title={title} aria-label={title} onClick={() => onDay(key, values[key])} />
        : <div key={d} className={cls} title={title} />)
    }
    cols.push(<div key={wk} className="hm-col">{cells}</div>)
  }

  return <>
    <div className="hm-wrap" ref={wrapRef}>
      <div className="hm-months" style={{ marginLeft: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days"><span>Mon</span><span /><span>Wed</span><span /><span>Fri</span><span /><span /></div>
        <div className="hm-grid">{cols}</div>
      </div>
    </div>
    <div className="hm-legend">{less} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {more}</div>
  </>
}
