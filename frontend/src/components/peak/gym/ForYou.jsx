// For you: exercises recommended for the person's goal, equipment and level (peak/gymrec.js).
// First visit asks for the three choices; after that they sit in one line that opens to change them.
// Each group is a card: why it is there, the prescription, and two or three exercises to watch or
// add to session A or B. The body map shows the last 7 days and names the muscles that got nothing.
import { useState } from 'react'
import Icon from '../../Icon.jsx'
import BodyMap, { BodyMapLegend } from '../../BodyMap.jsx'
import { Thumb } from '../../Media.jsx'
import { Button } from '../../ui.jsx'
import PickButtons from './PickButtons.jsx'
import { usePeak } from '../../../peak/store.js'
import { runKey } from '../../../peak/run.js'
import { GOALS, EQUIPS, LEVELS, gymPrefs, actGymPrefs, recommend } from '../../../peak/gymrec.js'
import { EXIDX } from '../../../lib/exercises.js'
import { loadOf, MUSCLE_NAME } from '../../../lib/muscles.js'
import { openExercise } from '../../../lib/exercise-sheet.jsx'

const FIELDS = [
  ['goal', 'What are you training for?', GOALS],
  ['equip', 'What can you train with?', EQUIPS],
  ['level', 'How long have you been lifting?', LEVELS],
]

function Choices({ value, onPick }) {
  return FIELDS.map(([f, q, opts]) => (
    <div className="gy-q" role="group" aria-labelledby={'gy-q-' + f} key={f}>
      <span className="gy-ql" id={'gy-q-' + f}>{q}</span>
      <div className="gy-chips">
        {opts.map(([v, t]) => (
          <button key={v} type="button" className={'chip nocap' + (value[f] === v ? ' on' : '')} aria-pressed={value[f] === v} onClick={() => onPick(f, v)}>{t}</button>
        ))}
      </div>
    </div>
  ))
}

/* The three choices. Until they are stored the guesses are preselected and one button confirms them. */
function Prefs({ p }) {
  const [draft, setDraft] = useState({ goal: p.goal, equip: p.equip, level: p.level })
  const [open, setOpen] = useState(false)
  if (!p.set) {
    return (
      <section className="card gy-prefs" aria-labelledby="gy-prefs-h">
        <h2 className="gy-ph" id="gy-prefs-h">Exercises picked for you</h2>
        <p className="small muted">Three questions. The answers are preselected from what Peak already knows about you; change any that are wrong.</p>
        <Choices value={draft} onPick={(f, v) => setDraft(d => ({ ...d, [f]: v }))} />
        <Button variant="primary" onClick={() => actGymPrefs(draft)}>Show my exercises</Button>
      </section>
    )
  }
  return (
    <section className="card gy-prefs set" aria-label="Your goal, equipment and level">
      <div className="gy-pline">
        <span className="gy-psum"><b>{p.goalT}</b><span className="small muted">{p.equipT} · {p.levelT}</span></span>
        <Button variant="tinted" size="sm" aria-expanded={open} aria-controls="gy-prefs-c" onClick={() => setOpen(o => !o)}>{open ? 'Done' : 'Change'}</Button>
      </div>
      {open && <div id="gy-prefs-c" className="gy-pc"><Choices value={p} onPick={(f, v) => actGymPrefs({ [f]: v })} /></div>}
    </section>
  )
}

/* The last 7 days on the body: what was trained, and the major muscles that were not. */
function WeekMap({ week, body }) {
  return (
    <section className="card gy-week" aria-labelledby="gy-week-h">
      <h2 className="gy-ch" id="gy-week-h">Last 7 days</h2>
      <div className="gy-wk">
        <BodyMap load={week.load} body={body} className="gy-bm" />
        <div className="gy-wt">
          <p className="small">{week.missedTxt}</p>
          {week.missed.length > 0 && (
            <div className="mchips">{week.missed.map(m => <span className="mchip miss" key={m}>{MUSCLE_NAME[m]}</span>)}</div>
          )}
          {week.trained && week.worked.length > 0 && (
            <p className="pk-tiny">Most work: {week.worked.slice(0, 3).map(m => MUSCLE_NAME[m].toLowerCase()).join(', ')}.</p>
          )}
          <BodyMapLegend />
        </div>
      </div>
    </section>
  )
}

function Item({ x, rest, recover }) {
  const ex = EXIDX[x.id]
  if (!ex) return null
  const watch = () => openExercise(ex, { pick: x.pick, rest })
  return (
    <li className="gy-it">
      <button type="button" className="gy-im" onClick={watch} aria-label={`${ex.n}: watch the tutorial`}>
        <span className="gy-thumb"><Thumb ex={ex} /><span className="gy-tplay" aria-hidden="true"><Icon name="play" /></span></span>
        <span className="gy-in2">
          <span className="gy-inm capitalize">{ex.n}</span>
          <span className="gy-irx">
            <b>{x.rx.txt}</b>
            {x.easy && recover && <span className="tag nocap">Lighter</span>}
            <span className="gy-watch">Watch</span>
          </span>
        </span>
      </button>
      <PickButtons pick={x.pick} name={ex.n} compact />
    </li>
  )
}

function Group({ g, recover }) {
  const hid = 'gy-g-' + g.id
  return (
    <section className={'card gy-grp' + (g.signal ? ' sig' : '')} aria-labelledby={hid}>
      {g.signal && <span className={'pk-pill ' + (g.signal.kind === 'missed' ? 'l' : 'p')}>{g.signal.kind === 'missed' ? 'From your week' : 'Stalled lift'}</span>}
      <div className="gy-gh">
        <h3 id={hid}>{g.title}</h3>
        {g.rest && <span className="pk-tiny">{g.rest}</span>}
      </div>
      {g.sub && <p className="pk-tiny gy-gs">{g.sub}</p>}
      <p className="small gy-why">{g.signal && g.signal.kind === 'stalled' ? g.signal.text : g.why}</p>
      <ul className="gy-items">
        {g.items.map(x => <Item key={x.id} x={x} rest={g.rest} recover={recover} />)}
      </ul>
    </section>
  )
}

export default function ForYou() {
  const state = usePeak()
  const p = gymPrefs()
  if (!p.set) return <Prefs p={p} />
  const r = recommend(runKey(), { loadOf })
  return <>
    <Prefs p={p} />
    {r.notes.map(n => <p className="pk-note" key={n.kind}>{n.text}</p>)}
    <WeekMap week={r.week} body={(state.prefs || {}).body} />
    <p className="pk-tiny gy-how2">Tap an exercise to watch its demo. A and B add it to that session of your program.</p>
    <div className="gy-groups">
      {r.groups.map(g => <Group key={g.id} g={g} recover={r.mode === 'recover'} />)}
    </div>
    <p className="pk-tiny gy-foot">Added exercises join that session the next time you start it. The layout is this guide’s inference from the evidence, not a tested programme.</p>
  </>
}
