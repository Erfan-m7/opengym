// The plan as a page for paper (or "Save as PDF"): the day as a timeline for a training day and a
// rest day, the week and its two sessions, the rules, and the goals and if-then plans by area.
//
// Not a route: Settings mounts it over the app. It renders into <body> through a portal so the
// print stylesheet (styles/data.css) can hide everything else and let the page flow over as many
// sheets as it needs; every block is marked so it never splits across a page break. Black on
// white whatever the theme. On screen it is the same page as a preview, with Print and Close.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePeak } from '../peak/store.js'
import { planPrintModel } from '../peak/share.js'
import { loadExerciseNames } from '../lib/plan-share.js'
import { fmtDate } from '../lib/format.js'
import Icon from '../components/Icon.jsx'
import '../styles/data.css'

function Timeline({ day }) {
  return (
    <section className="da-p-block da-p-day">
      <h3>{day.title}{day.sub && <span>{day.sub}</span>}</h3>
      <ol>
        {day.items.map(x => (
          <li key={x.id}>
            <time>{x.time}</time>
            <div><b>{x.label}</b>{x.do && <span>{x.do}</span>}</div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Session({ s }) {
  return (
    <section className="da-p-block da-p-session">
      <h3>{s.title}<span>{s.sub}</span></h3>
      <table>
        <tbody>
          {s.main.map(m => <tr key={m.slot}><th scope="row">{m.ex}</th><td>{m.rx}</td></tr>)}
          {s.acc.map(a => <tr key={a.name} className="acc"><th scope="row">{a.name}</th><td>{a.rx}</td></tr>)}
          {s.picks.map(p => <tr key={p.id} className="acc"><th scope="row" className="cap">{p.name}</th><td>{p.rx}</td></tr>)}
        </tbody>
      </table>
    </section>
  )
}

export default function PlanPrint({ onClose }) {
  const state = usePeak()
  const closeRef = useRef(null)
  const picks = (state.gym && state.gym.picks) || {}
  const hasPicks = ['A', 'B'].some(s => Array.isArray(picks[s]) && picks[s].length > 0)
  const [nameOf, setNameOf] = useState(null)

  // exercise names for the picks come from the library, which is loaded on demand
  useEffect(() => {
    let live = true
    if (hasPicks) loadExerciseNames().then(fn => { if (live) setNameOf(() => fn) }).catch(() => {})
    return () => { live = false }
  }, [hasPicks])

  // the page behind stays put, Escape closes, focus starts on Close and returns where it was
  useEffect(() => {
    const before = document.activeElement
    document.documentElement.classList.add('da-printing')
    if (closeRef.current) closeRef.current.focus()
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.classList.remove('da-printing')
      window.removeEventListener('keydown', onKey)
      if (before && before.focus) before.focus()
    }
  }, [onClose])

  const m = planPrintModel({ nameOf })
  const made = `${fmtDate(m.created)} ${m.created.slice(0, 4)}`
  const focusLines = [
    m.season && ['Season', [m.season.name].concat(m.season.prio).join(' · ')],
    m.priority && ['This week', m.priority],
    m.lifting && ['Lifting goal', m.lifting],
    m.gym && ['Gym', [m.gym.goal, m.gym.equip, m.gym.level].filter(Boolean).join(' · ')],
    m.money && ['Sunday', 'Money check, 10 minutes'],
  ].filter(Boolean)

  return createPortal(
    <div className="da-print" role="dialog" aria-modal="true" aria-label="The plan, ready to print">
      <div className="da-p-bar">
        <button type="button" ref={closeRef} className="da-p-btn" onClick={onClose}><Icon name="chevronLeft" />Close</button>
        <span className="da-p-hint">Print preview</span>
        <button type="button" className="da-p-btn main" onClick={() => window.print()}>Print or save as PDF</button>
      </div>

      <article className="da-paper">
        <header className="da-p-head da-p-block">
          <div className="da-p-kicker">{m.app}</div>
          <h1>{m.title}</h1>
          {m.who && <p className="da-p-who">{m.who}</p>}
          <div className="da-p-date">{made}</div>
        </header>

        {focusLines.length > 0 && (
          <section className="da-p-block da-p-focus">
            <dl>{focusLines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
        )}

        <h2>The day</h2>
        <div className={'da-p-cols' + (m.days.length < 2 ? ' one' : '')}>
          {m.days.map(d => <Timeline key={d.k} day={d} />)}
        </div>

        <h2>The week</h2>
        <section className="da-p-block da-p-week">
          <ol>
            {m.week.days.map(d => (
              <li key={d.d} className={d.train ? 'on' : ''}><b>{d.label}</b><span>{d.train ? 'Train' : 'Rest'}</span></li>
            ))}
          </ol>
          <p>{m.week.sub}</p>
        </section>
        <div className="da-p-cols">
          {m.week.sessions.map(s => <Session key={s.session} s={s} />)}
        </div>
        <section className="da-p-block da-p-list">
          <h3>{m.week.rulesTitle}</h3>
          <ul>{m.week.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </section>

        <h2>The rules</h2>
        <div className="da-p-cols">
          <section className="da-p-block da-p-list">
            <h3>Rules</h3>
            {m.rules.length ? <ul>{m.rules.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="none">None yet.</p>}
          </section>
          <section className="da-p-block da-p-list">
            <h3>Won’t do</h3>
            {m.wont.length ? <ul>{m.wont.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="none">None yet.</p>}
          </section>
        </div>

        <h2>Goals and if-then plans</h2>
        <div className="da-p-areas">
          {m.areas.map(a => (
            <section key={a.id} className="da-p-block da-p-area">
              <h3>{a.title}</h3>
              <p><b>Goal</b>{a.goal}</p>
              {a.plan && <p><b>Plan</b>{a.plan}</p>}
            </section>
          ))}
        </div>

        <footer className="da-p-foot">Made with {m.app} · {made}</footer>
      </article>
    </div>,
    document.body,
  )
}
