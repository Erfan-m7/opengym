// The intake's controls: one question each, saved as the person answers. A row of the intake model
// (peak/mentor/intake.js: {id, t, kind, value, hint, options, …}) comes in; `save(id, value)` is an
// engine action that answers {ok} or {error}, and an error is shown under the question it belongs to.
// Nothing is validated here: the bounds and the messages are the engine's.
import { useId, useState } from 'react'
import Icon from '../../Icon.jsx'
import { NumberField, TextField, TextArea } from '../../ui.jsx'
import '../../../styles/mentor.css'

// the engine's answer to one save, kept beside the control it came from
function useSave(r, save) {
  const [err, setErr] = useState('')
  const run = v => {
    const out = save(r.id, v) || {}
    setErr(out.error || '')
    return !out.error
  }
  return [err, run, setErr]
}

/** The frame of one question: its label, the control, a hint and the engine's message.
    `inline` puts a small control (a number, a time) beside the label. */
export function Q({ label, labelFor, labelId, hint, note, err, missing, optional, inline, children }) {
  const head = labelFor
    ? <label className="mn-ql" htmlFor={labelFor}>{label}</label>
    : <span className="mn-ql" id={labelId}>{label}</span>
  return (
    <div className={'mn-q' + (inline ? ' inline' : '') + (missing ? ' miss' : '')}>
      <div className="mn-qh">
        <span className="mn-qt">
          {head}
          {missing && <span className="mn-need">Needed</span>}
          {optional && <span className="mn-optl">Optional</span>}
        </span>
        {inline && children}
      </div>
      {!inline && children}
      {hint && <p className="mn-qhint">{hint}</p>}
      {note && <p className="mn-qhint mn-qnote">{note}</p>}
      {err && <p className="mn-err" role="alert">{err}</p>}
    </div>
  )
}

/* A number: typed freely, saved when focus leaves the field ("2" on the way to "22" is not an age). */
function NumQ({ r, save }) {
  const id = useId()
  const [err, run, setErr] = useSave(r, save)
  const [v, setV] = useState(r.value)
  const [shown, setShown] = useState(r.value)
  if (shown !== r.value) { setShown(r.value); setV(r.value) }       // changed elsewhere (seeded, synced)
  const commit = () => {
    if ((v ?? null) === (r.value ?? null)) { setErr(''); return }
    if (!run(v)) setV(r.value)
  }
  return (
    <Q label={r.t} labelFor={id} hint={r.hint} err={err} missing={r.missing} optional={r.optional} inline>
      <span className="mn-numw" onBlur={commit}>
        <NumberField id={id} className="timef mn-num" nullable decimal={!r.whole} value={v} onChange={setV}
          aria-invalid={err ? 'true' : undefined} placeholder={r.optional ? 'optional' : ''} />
        <span className="mn-unit">{r.unit}</span>
      </span>
    </Q>
  )
}

/* A clock time. An optional one can be cleared. */
function TimeQ({ r, save }) {
  const id = useId()
  const [err, run] = useSave(r, save)
  return (
    <Q label={r.t} labelFor={id} hint={r.hint} err={err} optional={r.optional} inline>
      <span className="mn-numw">
        <input id={id} className="timef" type="time" value={r.value || ''} onChange={e => { if (e.target.value || r.optional) run(e.target.value) }} />
        {r.optional && r.value && <button type="button" className="mn-clear" onClick={() => run('')}>Clear</button>}
      </span>
    </Q>
  )
}

/* Text in the person's own words: saved when focus leaves the field. */
function TextQ({ r, save }) {
  const id = useId()
  const [err, run] = useSave(r, save)
  const [v, setV] = useState(r.value || '')
  const [shown, setShown] = useState(r.value || '')
  if (shown !== (r.value || '')) { setShown(r.value || ''); setV(r.value || '') }
  const commit = () => { if (v.trim() !== (r.value || '')) run(v) }
  const props = { id, value: v, maxLength: r.maxLen, onChange: e => setV(e.target.value), onBlur: commit, 'aria-invalid': err ? 'true' : undefined }
  return (
    <Q label={r.t} labelFor={id} hint={r.hint} err={err} optional={r.optional}>
      {r.long ? <TextArea className="mn-in" rows={3} {...props} /> : <TextField className="mn-in" {...props} />}
    </Q>
  )
}

/* One of a few: a row of buttons. Options that carry a second line are laid out two to a row. */
function ChoiceQ({ r, save }) {
  const lid = useId()
  const [err, run] = useSave(r, save)
  const rich = r.options.some(o => o.sub)
  return (
    <Q label={r.t} labelId={lid} hint={r.hint} err={err} missing={r.missing}>
      <div className={'mn-opts' + (rich ? ' rich' : '')} role="group" aria-labelledby={lid}>
        {r.options.map(o => (
          <button key={String(o.id)} type="button" className="mn-opt" aria-pressed={o.id === r.value} onClick={() => run(o.id)}>
            <b>{o.t}</b>{o.sub && <span>{o.sub}</span>}
          </button>
        ))}
      </div>
    </Q>
  )
}

/* Days of the week: seven toggles, Monday first. */
function DaysQ({ r, save }) {
  const lid = useId()
  const [err, run] = useSave(r, save)
  const cur = Array.isArray(r.value) ? r.value : []
  return (
    <Q label={r.t} labelId={lid} hint={r.hint} note={r.note} err={err}>
      <div className="mn-days" role="group" aria-labelledby={lid}>
        {r.options.map(o => {
          const on = cur.includes(o.id)
          return <button key={o.id} type="button" className="mn-day" aria-pressed={on} aria-label={o.long} onClick={() => run(on ? cur.filter(d => d !== o.id) : cur.concat(o.id))}>{o.t}</button>
        })}
      </div>
    </Q>
  )
}

/* Several of a fixed set (movements to leave out). */
function ListQ({ r, save }) {
  const lid = useId()
  const [err, run] = useSave(r, save)
  const cur = Array.isArray(r.value) ? r.value : []
  return (
    <Q label={r.t} labelId={lid} hint={r.hint} err={err}>
      <div className="mn-opts rich" role="group" aria-labelledby={lid}>
        {r.options.map(o => {
          const on = cur.includes(o.id)
          return (
            <button key={o.id} type="button" className="mn-opt" aria-pressed={on} onClick={() => run(on ? cur.filter(x => x !== o.id) : cur.concat(o.id))}>
              <b>{o.t}</b>{o.sub && <span>{o.sub}</span>}
            </button>
          )
        })}
      </div>
    </Q>
  )
}

/* A part of the day, or a clock time of the person's own. */
function AtQ({ r, save }) {
  const lid = useId(), tid = useId()
  const [err, run] = useSave(r, save)
  return (
    <Q label={r.t} labelId={lid} hint={r.hint} err={err}>
      <div className="mn-opts rich" role="group" aria-labelledby={lid}>
        {r.options.map(o => (
          <button key={o.id} type="button" className="mn-opt" aria-pressed={o.id === r.value} onClick={() => run(o.id)}>
            <b>{o.t}</b>{o.sub && <span>{o.sub}</span>}
          </button>
        ))}
      </div>
      <div className="mn-at">
        <label htmlFor={tid}>Or a set time</label>
        <input id={tid} className="timef" type="time" value={r.custom ? r.value : ''} onChange={e => { if (e.target.value) run(e.target.value) }} />
      </div>
    </Q>
  )
}

const KINDS = { number: NumQ, pick: ChoiceQ, choice: ChoiceQ, days: DaysQ, time: TimeQ, text: TextQ, list: ListQ, at: AtQ }

/** One question of the intake, by its kind. save(id, value) → {ok} | {error}. */
export function Field({ r, save }) {
  const C = KINDS[r.kind]
  return C ? <C r={r} save={save} /> : null
}

/** The ranked pick (objectives): tap to add at the end of the ranking, tap again to take it off,
    and move a picked one up or down. o = {picked, max, options: [{id, t, sub, rank}]}. */
export function RankPick({ label, o, toggle, move, missing }) {
  const lid = useId()
  const [err, setErr] = useState('')
  const act = fn => { const out = fn() || {}; setErr(out.error || '') }
  const name = id => (o.options.find(x => x.id === id) || {}).t
  return (
    <div className={'mn-q' + (missing ? ' miss' : '')}>
      <div className="mn-qh">
        <span className="mn-qt">
          <span className="mn-ql" id={lid}>{label}</span>
          {missing && <span className="mn-need">Needed</span>}
        </span>
        <span className="pk-tiny">{o.picked.length} of {o.max}</span>
      </div>
      {o.picked.length > 0 && (
        <ol className="mn-rank" aria-label="Your order">
          {o.picked.map((id, i) => (
            <li key={id}>
              <span className="mn-rankn" aria-hidden="true">{i + 1}</span>
              <span className="mn-rankt">{name(id)}</span>
              <button type="button" className="iconbtn" aria-label={`Move ${name(id)} up`} disabled={i === 0} onClick={() => act(() => move(id, -1))}><Icon name="arrowUp" /></button>
              <button type="button" className="iconbtn" aria-label={`Move ${name(id)} down`} disabled={i === o.picked.length - 1} onClick={() => act(() => move(id, 1))}><Icon name="arrowDown" /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="mn-opts rich" role="group" aria-labelledby={lid}>
        {o.options.map(x => (
          <button key={x.id} type="button" className="mn-opt" aria-pressed={x.rank > 0} onClick={() => act(() => toggle(x.id))}>
            <b>{x.rank > 0 && <i className="mn-optn">{x.rank}</i>}{x.t}</b><span>{x.sub}</span>
          </button>
        ))}
      </div>
      <p className="mn-qhint">Ranked in the order you tap them. The first decides most: calories, the training goal, which pages come first.</p>
      {err && <p className="mn-err" role="alert">{err}</p>}
    </div>
  )
}

/** Several of a set with no ranking (identities). o = {picked, max, options: [{id, t, sub, on}]}. */
export function MultiPick({ label, o, toggle, hint }) {
  const lid = useId()
  const [err, setErr] = useState('')
  return (
    <div className="mn-q">
      <div className="mn-qh">
        <span className="mn-qt"><span className="mn-ql" id={lid}>{label}</span></span>
        <span className="pk-tiny">{o.picked.length} of {o.max}</span>
      </div>
      <div className="mn-opts rich" role="group" aria-labelledby={lid}>
        {o.options.map(x => (
          <button key={x.id} type="button" className="mn-opt" aria-pressed={x.on} onClick={() => setErr((toggle(x.id) || {}).error || '')}>
            <b>{x.t}</b><span>{x.sub}</span>
          </button>
        ))}
      </div>
      {hint && <p className="mn-qhint">{hint}</p>}
      {err && <p className="mn-err" role="alert">{err}</p>}
    </div>
  )
}

/** Free text saved when focus leaves it, for the parts of the page that are not single fields
    (the mission, "in your own words", a goal). save(text) → {ok} | {error}. */
export function OwnText({ id, label, value, maxLen, long, hint, placeholder, save, hideLabel }) {
  const auto = useId(), fid = id || auto
  const [err, setErr] = useState('')
  const [v, setV] = useState(value || '')
  const [shown, setShown] = useState(value || '')
  if (shown !== (value || '')) { setShown(value || ''); setV(value || '') }
  const commit = () => {
    if (v.trim() === (value || '')) { setErr(''); return }
    setErr((save(v) || {}).error || '')
  }
  const props = { id: fid, value: v, maxLength: maxLen, placeholder, onChange: e => setV(e.target.value), onBlur: commit, 'aria-invalid': err ? 'true' : undefined }
  return (
    <div className="mn-own">
      <label className={hideLabel ? 'mn-sr' : 'mn-ql'} htmlFor={fid}>{label}</label>
      {long ? <TextArea className="mn-in" rows={3} {...props} /> : <TextField className="mn-in" {...props} />}
      <div className="mn-ownf">
        {hint && <span className="mn-qhint">{hint}</span>}
        {maxLen && <span className="pk-tiny mn-count" aria-hidden="true">{v.length}/{maxLen}</span>}
      </div>
      {err && <p className="mn-err" role="alert">{err}</p>}
    </div>
  )
}
