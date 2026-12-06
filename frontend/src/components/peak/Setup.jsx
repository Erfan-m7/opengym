// First-run setup (legacy vSetup + the "setup" form handler). Today shows it until state.setup is
// true; Week, System and Simulate render it when their model says the profile is not set up yet.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Header from '../Header.jsx'
import Icon from '../Icon.jsx'
import { Button, NumberField } from '../ui.jsx'
import { usePeak, LIFE } from '../../peak/core.js'
import { actSetup, SETUP_MAX_MSG } from '../../peak/char.js'
import { ROUTES } from '../../lib/nav.js'
import '../../styles/today.css'
import '../../styles/mentor.css'

export default function Setup() {
  const state = usePeak()
  const p = state.profile
  const [picks, setPicks] = useState(() => LIFE.map(a => a.id).filter(id => state.areas.includes(id)))
  const [kg, setKg] = useState(null)
  const [cm, setCm] = useState(null)
  const [bed, setBed] = useState(p.bed)
  const [wake, setWake] = useState(p.wake)
  // {msg, at}: the pick limit is said under the list, a refused Start next to the button
  const [err, setErrAt] = useState({msg: '', at: 'start'})
  const setErr = (msg, at = 'start') => setErrAt({msg, at})

  const toggle = id => {
    if (picks.includes(id)) {
      setPicks(picks.filter(x => x !== id))
      setErr('')
    } else if (picks.length >= 3) {
      setErr(SETUP_MAX_MSG, 'picks')
    } else {
      setPicks(LIFE.map(a => a.id).filter(x => x === id || picks.includes(x)))
      setErr('')
    }
  }

  const submit = e => {
    e.preventDefault()
    const r = actSetup({picks, kg: kg ?? '', cm: cm ?? '', bed, wake})
    if (r.error) setErr(r.error)
    else window.scrollTo(0, 0)
  }

  return (
    <>
      <Header title="Set up Peak System" />
      {/* the longer way in: the Mentor's intake. The quick form below works exactly as it always has. */}
      <section className="card mn-setup" aria-labelledby="mn-setup-h">
        <b id="mn-setup-h">Set up with your Mentor</b>
        <p>Tell it who you are and what you want. It builds a plan for your whole week and rehearses it before it starts.</p>
        <Link className="btn tinted" to={ROUTES.profile}><span>Start the set-up</span></Link>
      </section>
      <h2 className="mn-quick">Quick start</h2>
      <p className="muted td-setup-lead">Pick what to work on first. Each area gets a goal, a check-in and a coach.</p>
      <form className="td-setup" onSubmit={submit} noValidate>
        <fieldset className="sect td-fs">
          <legend className="sect-t">Pick two or three areas</legend>
          <div className="sect-b">
            {LIFE.map(a => {
              const on = picks.includes(a.id)
              return (
                <button key={a.id} type="button" className={'lrow tap td-pick' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(a.id)}>
                  <span className="pk-ibadge"><Icon name={a.id} /></span>
                  <span className="lrow-m">
                    <span className="lrow-t">{a.t}</span>
                    <span className="lrow-s">{a.sub}</span>
                  </span>
                  <span className={'chk' + (on ? ' on' : '')} aria-hidden="true"><Icon name="check" /></span>
                </button>
              )
            })}
          </div>
          {err.at === 'picks' && err.msg && <p className="small td-err td-err-picks" id="s-err" role="alert">{err.msg}</p>}
          <p className="sect-f">A few at once works better than everything. Add more later.</p>
        </fieldset>

        <div className="sect">
          <div className="sect-b">
            <div className="lrow">
              <label className="lrow-m" htmlFor="s-kg"><span className="lrow-t">Weight, kg</span></label>
              <NumberField className="td-rowin" id="s-kg" nullable value={kg} onChange={setKg} placeholder="optional" />
            </div>
            <div className="lrow">
              <label className="lrow-m" htmlFor="s-cm"><span className="lrow-t">Height, cm</span></label>
              <NumberField className="td-rowin" id="s-cm" nullable decimal={false} value={cm} onChange={setCm} placeholder="optional" />
            </div>
            <div className="lrow">
              <label className="lrow-m" htmlFor="s-bed"><span className="lrow-t">Usual bedtime</span></label>
              <input className="timef" id="s-bed" type="time" required value={bed} onChange={e => setBed(e.target.value)} />
            </div>
            <div className="lrow">
              <label className="lrow-m" htmlFor="s-wake"><span className="lrow-t">Usual wake time</span></label>
              <input className="timef" id="s-wake" type="time" required value={wake} onChange={e => setWake(e.target.value)} />
            </div>
          </div>
        </div>

        {err.at === 'start' && err.msg && <p className="small td-err" id="s-err" role="alert">{err.msg}</p>}
        <Button variant="primary" type="submit">Start</Button>
        <p className="pk-tiny td-setup-note">General information, not medical advice.</p>
      </form>
    </>
  )
}
