// Exercise tutorial sheet: the animated demo, the muscles it works, the steps, and "add to session".
//
// This module imports the exercise dataset (888 KB), which lives in the lazily loaded Gym
// chunk. Code that can run outside that chunk (Today, System, engine actions) must not
// import it statically; open a tutorial with
//
//   import('../lib/exercise-sheet.jsx').then(m => m.openExercise(id))
//
import { useState } from 'react'
import { useUI } from '../store/useUI.js'
import { usePeak } from '../peak/store.js'
import { gymPrefs, rxForEx, pickOf } from '../peak/gymrec.js'
import { EXIDX } from './exercises.js'
import { musclesOf, MUSCLE_NAME } from './muscles.js'
import Media from '../components/Media.jsx'
import BodyMap from '../components/BodyMap.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import PickButtons from '../components/peak/gym/PickButtons.jsx'
import '../styles/gym.css'

const names = list => list.map(m => MUSCLE_NAME[m]).join(', ')

/**
 * The tutorial for one exercise.
 *   pick   what "Add to session" stores for it ({id, sets, reps, rx}); left out, the prescription
 *          for the current goal and level is used
 *   rest   rest between sets as text ("Rest 90 s"), shown next to the prescription
 */
export function ExerciseDetail({ ex, pick, rest }) {
  const state = usePeak()
  const steps = ex.st || []
  const load = musclesOf(ex)
  const main = Object.keys(load).filter(m => load[m] >= 1)
  const also = Object.keys(load).filter(m => load[m] < 1)
  const p = gymPrefs()
  const rx = rxForEx(ex)
  const mine = pick || pickOf(ex.id, rx)
  const restTxt = pick ? rest : rx.rest ? `Rest ${rx.rest}` : ''
  return <>
    <h3 className="capitalize">{ex.n}</h3>
    <Media ex={ex} />
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
      {ex.bp && <span className="tag acc">{ex.bp}</span>}
      {ex.tg && <span className="tag"><Icon name="target" />{ex.tg}</span>}
      {ex.eq && <span className="tag"><Icon name="dumbbell" />{ex.eq}</span>}
    </div>

    <div className="card gy-xadd">
      <div className="gy-xrx">
        <span className="pk-tiny">{p.set ? `For your goal: ${p.goalT.toLowerCase()}` : 'A place to start'}</span>
        <b>{mine.rx}</b>
        {restTxt && <span className="small muted">{restTxt}</span>}
      </div>
      <PickButtons pick={mine} name={ex.n} />
    </div>

    {(main.length > 0 || also.length > 0) && (
      <div className="card gy-xm">
        <BodyMap load={load} body={(state.prefs || {}).body} className="gy-xbm" />
        <div className="gy-xmt">
          {main.length > 0 && <p><span className="pk-tiny">Works</span><b>{names(main)}</b></p>}
          {also.length > 0 && <p><span className="pk-tiny">Also</span><span>{names(also)}</span></p>}
        </div>
      </div>
    )}

    {steps.length > 0 && <>
      <h4 className="sec">How to</h4>
      <ol className="steps-list">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </>}
  </>
}

// One tutorial, or several to switch between (an accessory such as "Curl, then triceps pushdown").
function Tutorials({ list, pick, rest, close }) {
  const [i, setI] = useState(0)
  const ex = list[i] || list[0]
  return <>
    {list.length > 1 && (
      <div className="chips gy-xsw" role="group" aria-label="Exercises in this step">
        {list.map((e, n) => (
          <button key={e.id} type="button" className={'chip' + (n === i ? ' on' : '')} aria-pressed={n === i} onClick={() => setI(n)}>{e.n}</button>
        ))}
      </div>
    )}
    <ExerciseDetail key={ex.id} ex={ex} pick={pick && pick.id === ex.id ? pick : null} rest={rest} />
    <div style={{ height: 14 }} />
    <Button onClick={close}>Done</Button>
  </>
}

/**
 * Open the tutorial for an exercise id (dataset id such as "0025") or an exercise object.
 *   opts.also  more ids to offer in the same sheet
 *   opts.pick  the prescription a recommendation carries ({id, sets, reps, rx}); opts.rest its rest text
 */
export function openExercise(idOrEx, opts = {}) {
  const get = x => (typeof x === 'string' ? EXIDX[x] : x)
  const list = [idOrEx, ...(opts.also || [])].map(get).filter(Boolean)
  if (!list.length) return null
  return useUI.getState().openSheet(close => <Tutorials list={list} pick={opts.pick} rest={opts.rest} close={close} />)
}
