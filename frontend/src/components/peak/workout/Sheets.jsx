// The sheets of the guided workout: the jump list, the exercise picker, the lift swap and the
// finish summary. Each one reads the live workout, so it stays right while sets are ticked under it.
import { useEffect, useState } from 'react'
import { usePeak, toast } from '../../../peak/store.js'
import { useUI, confirmSheet } from '../../../store/useUI.js'
import { EXDB, BODYPARTS } from '../../../lib/exercises.js'
import { fmtDur } from '../../../lib/format.js'
import { nav } from '../../../lib/nav.js'
import { beep } from '../../../lib/sound.js'
import { plural } from '../../../peak/util.js'
import {
  activeWorkout, workoutProgress, setCur, addExercise, isHold, swapOptions, swapExercise,
  finishPreview, finishWorkout, discardWorkout,
} from '../../../peak/workout.js'
import { Thumb } from '../../Media.jsx'
import Icon from '../../Icon.jsx'
import { Button, SearchField } from '../../ui.jsx'
import { EntryRow } from './parts.jsx'

const ui = () => useUI.getState()
const PAGE = 40
// Cardio is logged on Today as a training answer, not set by set.
const LIFTS = EXDB.filter(e => e.bp !== 'cardio')
const PARTS = BODYPARTS.filter(b => b !== 'cardio')

// A sheet about the workout closes itself when the workout ends underneath it.
function useActive(close) {
  usePeak()
  const A = activeWorkout()
  useEffect(() => { if (!A) close() }, [A, close])
  return A
}

/* ---------- all exercises: jump around ---------- */

function ListSheet({ close }) {
  const A = useActive(close)
  if (!A) return null
  const p = workoutProgress(A)
  return <>
    <h3>{A.name}</h3>
    <div className="muted small" style={{ marginTop: -8, marginBottom: 12 }}>{p.done} of {plural(p.sets, 'set')} done. Tap an exercise to go to it.</div>
    <div className="wo-plan">
      {A.entries.map((e, i) => (
        <EntryRow key={i} entry={e} cur={i === A.cur} done={e.sets.filter(s => s.done).length} of={e.sets.length}
          onClick={() => { setCur(i); close() }} />
      ))}
    </div>
    <Button icon="plus" onClick={() => { close(); openPicker() }}>Add exercise</Button>
    <div style={{ height: 8 }} />
  </>
}
export const openList = () => ui().openSheet(close => <ListSheet close={close} />)

/* ---------- add an exercise from the library ---------- */

function PickerSheet({ close }) {
  const A = useActive(close)
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')
  const [shown, setShown] = useState(PAGE)
  if (!A) return null
  const ql = q.toLowerCase().trim()
  const have = new Set(A.entries.map(e => e.id))
  const f = LIFTS.filter(e => (!bp || e.bp === bp) && (!ql || e.n.toLowerCase().includes(ql) || e.tg.includes(ql) || e.eq.includes(ql)))
  const search = v => { setQ(v); setShown(PAGE) }
  const pick = e => {
    const was = have.has(e.id)
    addExercise(e.id, { timed: isHold(e.n) })
    close()
    // a new exercise is on screen at once; only the surprising case needs words
    if (was) toast('Already in this workout')
  }
  return <>
    <h3>Add exercise</h3>
    <SearchField value={q} placeholder={`Search ${LIFTS.length} exercises`} aria-label="Search exercises"
      onChange={e => search(e.target.value)} onClear={() => search('')} />
    <div className="chips" style={{ margin: '10px 0' }}>
      <button type="button" className={'chip nocap' + (!bp ? ' on' : '')} aria-pressed={!bp} onClick={() => { setBp(''); setShown(PAGE) }}>All</button>
      {PARTS.map(b => <button type="button" key={b} className={'chip' + (bp === b ? ' on' : '')} aria-pressed={bp === b} onClick={() => { setBp(b); setShown(PAGE) }}>{b}</button>)}
    </div>
    <div className="wo-sheet-list">
      {f.slice(0, shown).map(e => (
        <button type="button" key={e.id} className="item" onClick={() => pick(e)}>
          <Thumb ex={e} />
          <div className="grow"><div className="tt capitalize">{e.n}</div><div className="ss capitalize">{e.tg || e.bp} · {e.eq}</div></div>
          {have.has(e.id) ? <span className="tag acc nocap">In this workout</span> : <Icon name="plus" className="chev" />}
        </button>
      ))}
      {f.length === 0 && <div className="empty"><div className="ico"><Icon name="magnifier" /></div>No match</div>}
    </div>
    {f.length > shown && <><div style={{ height: 10 }} /><Button onClick={() => setShown(n => n + PAGE)}>Show more</Button></>}
    <div style={{ height: 8 }} />
  </>
}
export const openPicker = () => ui().openSheet(close => <PickerSheet close={close} />)

/* ---------- swap a main lift for another option of its slot ---------- */

function SwapSheet({ ei, close }) {
  const A = useActive(close)
  const e = A && A.entries[ei]
  if (!e || !e.slot) return null
  const started = e.sets.some(s => s.done)
  return <>
    <h3>Swap {e.ex}</h3>
    <div className="muted small" style={{ marginTop: -8, marginBottom: 12 }}>
      Same slot, another lift. Each lift keeps its own history, so the target is that lift’s own.
      {started ? ' The sets you ticked for this one start over.' : ''}
    </div>
    <div className="sect-b">
      {swapOptions(ei).map(o => (
        <button type="button" key={o.name} className="lrow tap" aria-pressed={o.on} onClick={() => { swapExercise(ei, o.name); close() }}>
          <span className="lrow-m">
            <span className="lrow-t">{o.name}</span>
            <span className="lrow-s">{o.txt}{o.start ? ' · starting estimate' : ''}</span>
          </span>
          {o.on && <Icon name="check" className="lrow-k" />}
        </button>
      ))}
    </div>
    <div style={{ height: 8 }} />
  </>
}
export const openSwap = ei => ui().openSheet(close => <SwapSheet ei={ei} close={close} />)

/* ---------- finish ---------- */

const soundOn = state => (state.prefs || {}).sound !== false

function stopTimers() {
  ui().stopRest()
  ui().stopWork()
}

/** Throw the workout away, after asking. */
export function askDiscard({ title = 'Discard workout?', message = 'The sets you logged in this session will be lost.' } = {}) {
  confirmSheet({
    title, message, confirmText: 'Discard workout', cancelText: 'Keep going', danger: true,
    onConfirm: () => {
      discardWorkout()
      stopTimers()
      nav('/gym')
      toast('Workout discarded')
    },
  })
}

function FinishSheet({ close }) {
  const state = usePeak()
  const p = finishPreview()
  useEffect(() => { if (!p) close() }, [p, close])
  if (!p) return null
  const finish = () => {
    const snd = soundOn(state)
    close()
    stopTimers()
    finishWorkout()
    beep(snd, 880, 0.15); beep(snd, 1100, 0.15, 0.18); beep(snd, 1320, 0.3, 0.36)
    nav('/gym')
    toast('Session saved')
  }
  return (
    <div className="wo-fin" role="dialog" aria-labelledby="wo-fin-t">
      <div className="wo-fin-ico"><Icon name={p.all ? 'checkCircle' : 'flag'} /></div>
      <h3 id="wo-fin-t">{p.all ? 'That’s the whole workout' : 'Finish here?'}</h3>
      <div className="muted small">
        {p.all ? 'Every set done.' : `${plural(p.left, 'set')} still unticked. What you ticked is what gets saved.`}
      </div>
      {/* the summary scrolls; the two buttons stay in reach */}
      <div className="wo-fin-body" tabIndex={0} role="group" aria-label="Summary">
        <div className="tiles">
          <div className="tile"><div className="l">Time</div><div className="v">{fmtDur(p.stats.ms)}</div></div>
          <div className="tile"><div className="l">Sets done</div><div className="v">{p.stats.sets}</div></div>
        </div>
        {p.next.length > 0
          ? <div className="wo-next">
            <h4>Goes into your lift log, and what comes next</h4>
            <ul>
              {p.next.map(n => (
                <li key={n.slot}>
                  <div className="ex">{n.ex}</div>
                  <div className="was">Today: {n.logged}</div>
                  <div className="nx"><Icon name="arrowRight" /><span>Next time: <b>{n.txt}</b></span></div>
                  {n.why.text && <div className="why">{n.why.text}</div>}
                </li>
              ))}
            </ul>
          </div>
          : <p className="muted small" style={{ textAlign: 'left' }}>No program lift was ticked, so the lift log stays as it is. The day still counts as trained.</p>}
      </div>
      <Button variant="primary" icon="flag" onClick={finish}>Finish</Button>
      <div style={{ height: 6 }} />
      <Button variant="ghost" onClick={close}>Keep going</Button>
    </div>
  )
}

/** Ask to finish: the summary sheet, or (with nothing ticked) the offer to discard. */
export function askFinish() {
  const p = finishPreview()
  if (!p) return
  if (p.empty) return askDiscard({ title: 'Nothing logged yet', message: 'You have not ticked a set. Discard this workout?' })
  ui().openSheet(close => <FinishSheet close={close} />, { kind: 'center' })
}
