// Exercise tutorial sheet: the animated demo, the muscles it trains and the steps.
//
// This module imports the exercise dataset (888 KB), which lives in the lazily loaded Gym
// chunk. Code that can run outside that chunk (Today, System, engine actions) must not
// import it statically; open a tutorial with
//
//   import('../lib/exercise-sheet.jsx').then(m => m.openExercise(id))
//
import { useUI } from '../store/useUI.js'
import { EXIDX } from './exercises.js'
import { MUSCLE_NAME, musclesOf, rankOf } from './muscle-map.js'
import Media from '../components/Media.jsx'
import BodyMap from '../components/BodyMap.jsx'
import Icon from '../components/Icon.jsx'
import { state } from '../peak/store.js'

export function ExerciseDetail({ ex }) {
  const load = musclesOf(ex)
  const { worked } = rankOf(load)
  const primary = worked.filter(m => load[m] >= 1)
  const support = worked.filter(m => load[m] < 1)
  const steps = ex.st || []
  return <>
    <h3 className="capitalize">{ex.n}</h3>
    <Media ex={ex} />
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
      {ex.bp && <span className="tag acc">{ex.bp}</span>}
      {ex.tg && <span className="tag"><Icon name="target" />{ex.tg}</span>}
      {ex.eq && <span className="tag"><Icon name="dumbbell" />{ex.eq}</span>}
      {(ex.sm || []).slice(0, 3).map((s, i) => <span key={i} className="tag">{s}</span>)}
    </div>
    {worked.length > 0 && <>
      <h4 className="sec">Muscles worked</h4>
      <BodyMap load={load} body={(state.prefs || {}).body} />
      <div className="small muted" style={{ marginTop: 8 }}>
        {primary.length > 0 && <>Target: <b style={{ color: 'var(--label)', fontWeight: 500 }}>{primary.map(m => MUSCLE_NAME[m]).join(', ')}</b></>}
        {primary.length > 0 && support.length > 0 && ' · '}
        {support.length > 0 && <>Also: {support.map(m => MUSCLE_NAME[m]).join(', ')}</>}
      </div>
    </>}
    {steps.length > 0 && <>
      <h4 className="sec">How to</h4>
      <ol className="steps-list">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </>}
  </>
}

/** Open the tutorial for an exercise id (dataset id such as "0025") or an exercise object. */
export function openExercise(idOrEx) {
  const ex = typeof idOrEx === 'string' ? EXIDX[idOrEx] : idOrEx
  if (!ex) return null
  return useUI.getState().openSheet(() => <ExerciseDetail ex={ex} />)
}
