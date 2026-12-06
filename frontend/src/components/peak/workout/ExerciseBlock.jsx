// The exercise on screen during a guided workout: demo, muscles, target and the reason for it,
// the set rows, and the tutorial steps. Reads the entry from the active workout; every change
// goes through peak/workout.js.
import { useUI, confirmSheet } from '../../../store/useUI.js'
import { openExercise } from '../../../lib/exercise-sheet.jsx'
import { nice } from '../../../peak/util.js'
import { updateSet, addSet, removeSet, removeEntry, restSec, setRestSec } from '../../../peak/workout.js'
import Media from '../../Media.jsx'
import Icon from '../../Icon.jsx'
import { Button, NumberField } from '../../ui.jsx'
import { exOf, entryName, entrySub, mmss } from './parts.jsx'
import { openSwap } from './Sheets.jsx'

const WHY_ICON = { start: 'lightbulb', up: 'arrowUp', deload: 'arrowDown', rep: 'plus', same: 'target' }

// One +/- field of a set row, on the shared stepper markup, with a name a screen reader can use.
function Cell({ cls, label, value, step, decimal, onChange }) {
  const bump = dir => onChange(Math.max(0, Math.round(((+value || 0) + dir * step) * 100) / 100))
  return (
    <div className={'stp ' + cls} role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: less`} onClick={() => bump(-1)}><Icon name="minus" /></button>
      <span className="val"><NumberField decimal={decimal} value={value ?? 0} aria-label={label} onChange={onChange} /></span>
      <button type="button" aria-label={`${label}: more`} onClick={() => bump(1)}><Icon name="plus" /></button>
    </div>
  )
}

// Rest between sets: buttons only, in 15-second steps, so the value can never sit half typed.
function RestStep() {
  const sec = restSec()
  return (
    <div className="wo-rest">
      <span id="wo-rest-l">Rest between sets</span>
      <div className="stp" role="group" aria-labelledby="wo-rest-l">
        <button type="button" aria-label="Rest between sets: 15 seconds less" onClick={() => setRestSec(sec - 15)}><Icon name="minus" /></button>
        <span className="val"><span className="num" aria-live="polite">{mmss(sec)}</span></span>
        <button type="button" aria-label="Rest between sets: 15 seconds more" onClick={() => setRestSec(sec + 15)}><Icon name="plus" /></button>
      </div>
    </div>
  )
}

export default function ExerciseBlock({ entry, ei, onToggle, onStartTimed }) {
  const working = useUI(s => s.work)
  const ex = exOf(entry), t = entry.target || {}
  const name = entryName(entry, ex), sub = entrySub(entry, ex)
  const steps = ex.st || []
  const timed = !!entry.timed
  // long timed work (steady cardio) is set in minutes
  const inMin = timed && (t.sec || 0) >= 300
  const anyDone = entry.sets.some(s => s.done)
  const remove = () => {
    if (!anyDone) return removeEntry(ei)
    confirmSheet({
      title: 'Remove this exercise?', message: 'The sets you ticked for it will be lost.',
      confirmText: 'Remove', danger: true, onConfirm: () => removeEntry(ei),
    })
  }

  return <>
    <Media ex={ex} key={entry.id || name} minimizable />
    <div className="wo-head">
      <div style={{ minWidth: 0 }}>
        <h2 className="wo-name">{name}</h2>
        {sub && <div className="wo-sub">{sub}</div>}
      </div>
      {!ex.missing && <button type="button" className="iconbtn" aria-label={`How to do ${name}`} onClick={() => openExercise(ex)}><Icon name="info" /></button>}
    </div>
    <div className="wo-tags">
      {ex.tg && <span className="tag acc"><Icon name="target" />{ex.tg}</span>}
      {(ex.sm || []).slice(0, 3).map(m => <span key={m} className="tag">{m}</span>)}
      {ex.eq && <span className="tag"><Icon name="dumbbell" />{ex.eq}</span>}
    </div>

    <div className="wo-target">
      <b>{t.txt}</b>
      {t.range && <span>range {t.range}</span>}
    </div>
    {t.why && t.why.text && (
      <div className={'progline' + (t.why.kind === 'deload' ? ' warn' : t.why.kind === 'same' ? ' plain' : '')}>
        <Icon name={WHY_ICON[t.why.kind] || 'lightbulb'} /><span>{t.why.text}</span>
      </div>
    )}
    {t.cap && <div className="progline plain"><Icon name={/^Push/.test(t.cap) ? 'bolt' : 'moon'} /><span>{t.cap}</span></div>}
    {entry.note && <div className="progline plain"><Icon name="info" /><span>{entry.note}</span></div>}
    {t.last && <div className="wo-last">Last time ({nice(t.last.k, { day: 'numeric', month: 'short' })}): {t.last.txt}</div>}

    <div className="card" style={{ marginTop: 12, marginBottom: 0 }}>
      <div className="sethead" aria-hidden="true">
        <span className="n-sp" />
        {timed
          ? <span className="w-sp">{inMin ? 'Minutes' : 'Seconds'}</span>
          : <><span className="w-sp">{t.bw ? 'Added kg' : 'Weight (kg)'}</span><span className="r-sp">Reps</span></>}
        {timed && <span className="ck-sp go" />}
        <span className="ck-sp" />
      </div>
      {entry.sets.map((s, i) => (
        <div key={i} className={'setrow' + (s.done ? ' done' : '')}>
          <div className="n" aria-hidden="true">{i + 1}</div>
          {timed
            ? <Cell cls="w" label={`Set ${i + 1} ${inMin ? 'minutes' : 'seconds'}`} decimal={false}
              value={inMin ? Math.round((s.sec || 0) / 6) / 10 : s.sec} step={inMin ? 1 : 5}
              onChange={v => updateSet(ei, i, { sec: inMin ? v * 60 : v })} />
            : <>
              <Cell cls="w" label={`Set ${i + 1} ${t.bw ? 'added kg' : 'weight in kg'}`} decimal value={s.w} step={2.5}
                onChange={v => updateSet(ei, i, { w: v })} />
              <Cell cls="r" label={`Set ${i + 1} reps`} decimal={false} value={s.r} step={1}
                onChange={v => updateSet(ei, i, { r: v })} />
            </>}
          {/* a timed set is started, not typed: the timer counts the hold down and ticks the set itself */}
          {timed && (
            <button type="button" className="setgo" aria-label={`Start the timer for set ${i + 1}`} disabled={s.done || !!working}
              onClick={() => onStartTimed(i)}><Icon name="play" /></button>
          )}
          {/* the shared Check, written out so it can carry the set's name */}
          <button type="button" role="checkbox" aria-checked={!!s.done} aria-label={`Set ${i + 1} done`}
            className={'chk' + (s.done ? ' on' : '')} onClick={() => onToggle(i)}><Icon name="check" /></button>
        </div>
      ))}
      <div className="wo-setacts">
        <Button size="sm" icon="minus" disabled={entry.sets.length <= 1} onClick={() => removeSet(ei)}>Remove set</Button>
        <Button size="sm" icon="plus" onClick={() => addSet(ei)}>Add set</Button>
      </div>
      <RestStep />
    </div>

    {steps.length > 0 && (
      <details className="wo-how" key={'how-' + (entry.id || name)}>
        <summary><span>How to do it · {steps.length} steps</span><Icon name="chevronDown" /></summary>
        <ol className="steps-list">{steps.map((st, i) => <li key={i}>{st}</li>)}</ol>
      </details>
    )}

    <div className="row" style={{ marginTop: 4, gap: 4, flexWrap: 'wrap' }}>
      {entry.kind === 'main' && entry.slot && (
        <button type="button" className="wo-linkbtn" onClick={() => openSwap(ei)}><Icon name="shuffle" />Swap this lift</button>
      )}
      {entry.kind !== 'main' && (
        <button type="button" className="wo-linkbtn danger" onClick={remove}><Icon name="trash" />Remove from this workout</button>
      )}
    </div>
  </>
}
