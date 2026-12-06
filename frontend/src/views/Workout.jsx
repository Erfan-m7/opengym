// Guided workout (/gym/workout): Peak's session for the day, walked through exercise by exercise
// with the demo on screen, set rows to tick, a rest timer between sets and the screen kept awake
// (App.jsx holds the wake lock for as long as state.gym.active exists, on any tab).
// The lifecycle and the bridge to the lift log are in peak/workout.js.
import { usePeak, nice, plural } from '../peak/core.js'
import {
  workoutStartModel, workoutProgress, beginWorkout, toggleSet, logHold, setCur, restSec, activeWorkout,
} from '../peak/workout.js'
import { useUI } from '../store/useUI.js'
import { beep, vibrate } from '../lib/sound.js'
import { openExercise } from '../lib/exercise-sheet.jsx'
import { ROUTES } from '../lib/nav.js'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import ExerciseBlock from '../components/peak/workout/ExerciseBlock.jsx'
import { Elapsed, EntryRow, exOf, entryName } from '../components/peak/workout/parts.jsx'
import { openList, openPicker, askFinish, askDiscard } from '../components/peak/workout/Sheets.jsx'
import '../styles/peak.css'
import '../styles/workout.css'

/* ---------- no workout in progress: today's session, ready to start ---------- */

function StartScreen() {
  const m = workoutStartModel()
  const start = () => {
    useUI.getState().stopRest()
    beginWorkout(m.k)
    window.scrollTo(0, 0)
  }
  const day = nice(m.k, { weekday: 'long' })
  const sub = m.logged ? `${day} · ${m.todayName} is logged` : m.rest ? `${day} · ${m.restLine}` : `${day} · ${m.name}`
  return <div className="wo">
    <Header title="Workout" subtitle={sub} back={ROUTES.gym} backLabel="Gym" />

    {m.logged && (
      <div className="card">
        <div className="wo-eyebrow">Today</div>
        <div className="big">{m.todayName} is logged</div>
        <ul className="wo-next" style={{ margin: '12px 0 4px' }}>
          {m.today.map(r => <li key={r.slot}><div className="ex">{r.ex}</div><div className="was">{r.txt}</div></li>)}
        </ul>
        <p className="muted small" style={{ margin: '0 0 12px' }}>You can still do it as a guided workout. What you tick then replaces these numbers.</p>
        <Button variant="tinted" icon="play" onClick={start}>Do {m.todayName} again</Button>
      </div>
    )}

    {m.rest && (
      <div className="wo-cap">
        <Icon name="moon" />
        <div><b>{m.restLine}</b><span>Nothing is planned for today. If you want to train anyway, the next session is ready.</span></div>
      </div>
    )}

    <div className="card">
      <div className="wo-eyebrow">{m.logged || m.rest ? 'Next session' : 'Today’s session'}</div>
      <div className="big">{m.name}</div>
      <div className="muted" style={{ marginTop: 4 }}>{m.sub}</div>
      <div className="wo-meta">
        <span className="tag nocap"><Icon name="clock" />{m.about}</span>
        <span className="tag nocap"><Icon name="list" />{plural(m.entries.length, 'exercise')}</span>
        <span className="tag nocap"><Icon name="check" />{plural(m.sets, 'set')}</span>
        <span className="tag nocap"><Icon name="timer" />{m.restSec} s rest</span>
      </div>
      {m.cap && (
        <div className={'wo-cap ' + m.cap.c} style={{ background: 'var(--surface-2)' }}>
          <Icon name={m.cap.mode === 'push' ? 'bolt' : 'moon'} />
          <div><b>{m.cap.title}</b>{m.cap.text}<span style={{ display: 'block', marginTop: 2 }}>{m.cap.why}</span></div>
        </div>
      )}
      {!m.logged && <Button variant="primary" icon="play" onClick={start}>{m.rest ? `Start ${m.name} today` : 'Start workout'}</Button>}
    </div>

    <h4 className="sec">{m.logged ? 'What it will ask for' : 'What you will do'}</h4>
    <div className="wo-plan">
      {m.entries.map((e, i) => <EntryRow key={i} entry={e} onClick={e.id ? () => openExercise(e.id) : undefined} />)}
    </div>
    <p className="wo-note">Tap an exercise for its demo and steps. {m.warm}</p>
  </div>
}

/* ---------- a workout in progress ---------- */

function ActiveWorkout({ A }) {
  const state = usePeak()
  const { startRest, stopRest, startWork } = useUI.getState()
  const snd = (state.prefs || {}).sound !== false
  const p = workoutProgress(A)
  const n = A.entries.length
  const cur = Math.min(Math.max(0, A.cur || 0), Math.max(0, n - 1))
  const entry = A.entries[cur]

  // what a ticked set leads to: the rest timer, the next exercise, or the finish sheet
  const ticked = res => {
    if (!res || !res.done) return
    beep(snd, 1040, 0.12)
    vibrate(30)
    if (res.allDone) { stopRest(); askFinish() }
    else if (res.entryDone) stopRest()
    else startRest(restSec())
  }
  // A timed set is held, not typed: the work timer logs what was actually held (stopping at
  // 0:38 of 0:45 records 38 s), then the set is ticked like any other.
  const startTimed = si => {
    const id = A.id, e = entry, sec = e.sets[si].sec || 30
    startWork(sec, entryName(e), held => {
      const now = activeWorkout()
      if (!now || now.id !== id || !now.entries[cur] || now.entries[cur].id !== e.id) return
      ticked(logHold(cur, si, held))
    })
  }

  const entryDone = !!entry && entry.sets.every(s => s.done)
  // after the last set of an exercise, the next one that still has sets open
  const open = i => A.entries[i].sets.some(s => !s.done)
  let nextOpen = -1
  for (let i = 1; i <= n && nextOpen < 0; i++) if (open((cur + i) % n)) nextOpen = (cur + i) % n
  const go = i => { setCur(i); window.scrollTo(0, 0) }

  return <div className="wo">
    <Header title={A.name} subtitle={<><Elapsed start={A.start} /> · {p.done} of {plural(p.sets, 'set')}</>} back={ROUTES.gym} backLabel="Gym" gear={false}>
      <Button size="sm" variant="tinted" icon="flag" onClick={askFinish}>Finish</Button>
    </Header>
    <div className="wprog" role="progressbar" aria-label="Sets done" aria-valuemin={0} aria-valuemax={p.sets} aria-valuenow={p.done}>
      <i style={{ width: (p.sets ? p.done / p.sets * 100 : 0) + '%' }} />
    </div>

    {entry ? <>
      <div className="wo-bar">
        <span className="muted">Exercise {cur + 1} of {n}</span>
        <button type="button" className="wo-linkbtn" onClick={openList}><Icon name="list" />All exercises</button>
      </div>
      <ExerciseBlock entry={entry} ei={cur} onToggle={si => ticked(toggleSet(cur, si))} onStartTimed={startTimed} />
      <div className="wo-nav">
        <Button icon="chevronLeft" disabled={cur <= 0} onClick={() => go(cur - 1)}>Previous</Button>
        {entryDone && nextOpen >= 0 && nextOpen !== cur
          ? <Button variant="primary" trailingIcon="chevronRight" onClick={() => go(nextOpen)}>Next: {entryName(A.entries[nextOpen], exOf(A.entries[nextOpen]))}</Button>
          : <Button trailingIcon="chevronRight" disabled={cur >= n - 1} onClick={() => go(cur + 1)}>Next</Button>}
      </div>
    </> : (
      <div className="empty"><div className="ico"><Icon name="dumbbell" /></div>Nothing in this workout yet. Add an exercise to start.</div>
    )}

    <div className="wo-end">
      <Button icon="plus" onClick={openPicker}>Add exercise</Button>
      <Button variant={p.all ? 'primary' : 'tinted'} icon="flag" onClick={askFinish}>
        {p.all ? 'Finish workout' : `Finish early · ${p.entriesDone} of ${n} done`}
      </Button>
      <Button variant="ghost" className="wo-discard" onClick={() => askDiscard()}>Discard workout</Button>
    </div>
  </div>
}

export default function Workout() {
  const state = usePeak()
  const A = (state.gym && state.gym.active) || null
  return A ? <ActiveWorkout A={A} /> : <StartScreen />
}
