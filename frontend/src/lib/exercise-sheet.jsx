// Exercise tutorial sheet: the animated demo, the muscles it targets and the steps.
//
// This module imports the exercise dataset (888 KB), which lives in the lazily loaded Gym
// chunk. Code that can run outside that chunk (Today, System, engine actions) must not
// import it statically; open a tutorial with
//
//   import('../lib/exercise-sheet.jsx').then(m => m.openExercise(id))
//
import { useUI } from '../store/useUI.js'
import { EXIDX } from './exercises.js'
import Media from '../components/Media.jsx'
import Icon from '../components/Icon.jsx'

export function ExerciseDetail({ ex }) {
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
