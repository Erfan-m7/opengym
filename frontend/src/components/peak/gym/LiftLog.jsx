// The lift log (legacy liftLog): the lifting goal with its progress bar, the selected day's saved
// lifts with what to beat next, the form (one row per slot), sets per muscle for the week and the
// recent sessions. Element ids the engine's links target are kept: lifts, goal, k-<slot>.
import { useEffect, useRef, useState } from 'react'
import { Button, NumberField, TextField } from '../../ui.jsx'
import Rich from '../Rich.jsx'
import { GoalBar } from '../Shared.jsx'
import { usePeak, ui, touch, liftTxt, liftLogModel } from '../../../peak/core.js'
import { actLift, actDellift, actGoal } from '../../../peak/gym.js'
import { confirmSheet } from '../../../store/useUI.js'

const HOW = 'Reps from your best set. Stop 1 to 2 reps short of failure. Full body: all five each session. Upper and lower over four days: push, pull and press on upper days; squat, hinge and one more leg exercise on lower days.'

const num = v => (v === '' || v == null ? null : +v)

/* The lifting goal: progress toward it, and the one-line form that sets it. */
function Goal({ m }) {
  const [text, setText] = useState(m.goalTxt || '')
  const [seen, setSeen] = useState(m.goalTxt)
  const focus = useRef(false)
  if (seen !== m.goalTxt) {
    setSeen(m.goalTxt)
    setText(m.goalTxt || '')
  }
  useEffect(() => {
    if (focus.current && m.goalEdit) {
      focus.current = false
      const el = document.getElementById('goal')
      if (el) el.focus()
    }
  })
  const g = m.goal
  const pct = g && !g.miss ? Math.round(g.p * 100) : 0
  return <>
    {g && (g.miss
      ? <p className="pk-tiny gy-gmiss">{g.miss}</p>
      : (
        <div className="gy-gp">
          <GoalBar m={g} st={{ c: g.p >= 1 ? 'w' : 'l' }} />
          <span className="small">
            {g.p >= 1
              ? `${g.ex} goal reached. Set the next one.`
              : <><b>{g.ex}</b> {pct}% to goal · latest {liftTxt(g.best, 1)}</>}
          </span>
        </div>
      ))}
    {m.goalEdit ? (
      <form className="gy-goalf" onSubmit={e => { e.preventDefault(); actGoal(text) }}>
        <label className="gy-sr" htmlFor="goal">Your lifting goal</label>
        <TextField id="goal" name="goal" maxLength={80} placeholder="Lifting goal, e.g. bench 60 kg for 8" value={text} onChange={e => setText(e.target.value)} />
        <Button variant="tinted" size="sm" type="submit">Save goal</Button>
      </form>
    ) : (
      <p className="small muted gy-goal">
        Goal: {m.goalTxt}
        <button type="button" className="gy-link" aria-expanded="false" onClick={() => { focus.current = true; ui.goalEdit = true; touch() }}>Edit</button>
      </p>
    )}
  </>
}

/* One slot of the form: which lift, kg, reps, sets, and what to beat. */
function SlotRow({ s, v, put }) {
  const bw = /Pull-up|Push-up/.test(v.ex)
  return (
    <div className="gy-lift">
      <div className="gy-lx" role="group" aria-label={`${s.label}: which lift`}>
        <span className="gy-ll">{s.label}</span>
        <div className="gy-chips">
          {s.opts.map(o => (
            <button key={o} type="button" className={'chip nocap' + (v.ex === o ? ' on' : '')} aria-pressed={v.ex === o} onClick={() => put(s.id, 'ex', o)}>{o}</button>
          ))}
        </div>
      </div>
      <div className="gy-f">
        <label htmlFor={'k-' + s.id}>{bw ? 'Added kg' : 'kg'}</label>
        <NumberField id={'k-' + s.id} className="field gy-in" nullable value={v.kg} placeholder={String(s.kgHint)} onChange={x => put(s.id, 'kg', x)} />
      </div>
      <div className="gy-f">
        <label htmlFor={'r-' + s.id}>Reps</label>
        <NumberField id={'r-' + s.id} className="field gy-in" nullable decimal={false} value={v.reps} placeholder={String(s.repsHint)} onChange={x => put(s.id, 'reps', x)} />
      </div>
      <div className="gy-f">
        <label htmlFor={'s-' + s.id}>Sets</label>
        <NumberField id={'s-' + s.id} className="field gy-in" nullable decimal={false} value={v.sets} onChange={x => put(s.id, 'sets', x)} />
      </div>
      <Rich as="p" className="gy-hint" html={s.hint} />
    </div>
  )
}

function Form({ m }) {
  const sig = m.sel + '|' + m.slots.map(s => [s.ex, s.kg, s.reps, s.sets].join(':')).join(',')
  const start = () => Object.fromEntries(m.slots.map(s => [s.id, { ex: s.ex, kg: num(s.kg), reps: num(s.reps), sets: num(s.sets) }]))
  const [seen, setSeen] = useState(sig)
  const [rows, setRows] = useState(start)
  const [err, setErr] = useState('')
  if (seen !== sig) {
    setSeen(sig)
    setRows(start())
    setErr('')
  }
  const put = (id, f, x) => { setErr(''); setRows(r => ({ ...r, [id]: { ...r[id], [f]: x } })) }
  const submit = e => {
    e.preventDefault()
    const res = actLift(m.sel, rows)
    setErr(res && res.error ? res.error : '')
  }
  const del = () => confirmSheet({
    title: 'Delete this session?',
    message: `The lifts saved for ${m.isToday ? 'today' : m.title.replace('Lifts on ', '')} will be removed.`,
    confirmText: 'Delete session', danger: true,
    onConfirm: () => { ui.liftEdit = false; actDellift(m.sel) },
  })
  const shown = m.slots.filter(s => s.shown), more = m.slots.filter(s => !s.shown)
  return (
    <form className="card gy-form" onSubmit={submit} noValidate>
      {shown.map(s => <SlotRow key={s.id} s={s} v={rows[s.id]} put={put} />)}
      {more.length > 0 && (
        <details className="gy-more">
          <summary>Add another lift</summary>
          {more.map(s => <SlotRow key={s.id} s={s} v={rows[s.id]} put={put} />)}
        </details>
      )}
      <div className="gy-fa">
        <Button variant="primary" size="sm" type="submit">{m.saved ? 'Update session' : 'Save session'}</Button>
        {m.saved && <Button variant="plain" size="sm" type="button" onClick={del}>Delete session</Button>}
        <Button variant="plain" size="sm" type="button" onClick={() => { ui.liftEdit = false; touch() }}>Cancel</Button>
      </div>
      {err && <p className="small gy-err" id="lift-err" role="alert">{err}</p>}
      <details className="pk-why gy-how">
        <summary>How to log</summary>
        <p className="small muted">{HOW}</p>
      </details>
    </form>
  )
}

/* Hard sets per slot over the 7 days to the selected day, against the "about 10" line. */
function WeekSets({ sets }) {
  return (
    <div className="card gy-sets">
      <span className="pk-tiny">Sets per muscle, last 7 days (aim for about 10)</span>
      <div className="gy-sbars" role="img" aria-label={'Sets in the last 7 days: ' + sets.map(s => `${s.label} ${s.c}`).join(', ')}>
        {sets.map(s => (
          <div className={'gy-sb ' + s.cls} key={s.id}>
            <span className="gy-sbt"><i style={{ height: s.h + '%' }} /><em /></span>
            <span className="pk-tiny">{s.label}</span>
            <b>{s.c}</b>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function LiftLog() {
  usePeak()
  const m = liftLogModel()
  const focus = useRef(false)
  const first = (m.slots.find(s => s.shown) || m.slots[0]).id
  useEffect(() => {
    if (focus.current && m.editing) {
      focus.current = false
      const el = document.getElementById('k-' + first)
      if (el) el.focus()
    }
  })
  const pickDay = k => {
    ui.day = k
    ui.liftEdit = false
    touch()
    const el = document.getElementById('lifts')
    if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }) }
  }
  return (
    <section className="gy-sec" id="lifts" tabIndex={-1}>
      <header className="gy-h">
        <h2>{m.title}</h2>
        {!m.isToday && <button type="button" className="gy-link" onClick={() => pickDay(m.today)}>Back to today</button>}
      </header>
      <Goal m={m} />
      {m.editing ? <Form m={m} /> : (
        <div className="card gy-sum">
          {m.rows.length ? m.rows.map(r => (
            <div className="gy-lsr" key={r.id}>
              <span className="gy-ln">{r.name}</span>
              <span className="gy-num">{r.txt}</span>
              <span className="gy-nx">Next {r.next}</span>
            </div>
          )) : <div className="gy-none small">No lifts yet today.</div>}
          <div className="gy-fa">
            <Button variant="tinted" size="sm" aria-expanded="false" onClick={() => { focus.current = true; ui.liftEdit = true; touch() }}>
              {m.rows.length ? 'Edit lifts' : 'Add lifts here'}
            </Button>
          </div>
        </div>
      )}
      <WeekSets sets={m.sets} />
      {m.hist.length > 0 && (
        <details className="card gy-hist">
          <summary>Recent sessions</summary>
          <div className="gy-hl">
            {m.hist.map(h => (
              <button type="button" className="gy-hb" key={h.k} aria-current={h.k === m.sel ? 'true' : undefined} onClick={() => pickDay(h.k)}>
                <b>{h.title}</b>
                <span className="small muted">{h.txt}</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
