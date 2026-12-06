// The one editor for every value of the definition that holds an object or a list of objects: it
// draws the form the value's path declares (peak/engine/forms.js formModel; the Form shape is in
// peak/engine/areas/base.js) in a sheet. A single record, or a list of records with add, remove and
// move up and down. Saving is actForm: an edit recorded as your own change, or for a sleep trade a
// proposal that lands on the Mentor page. The engine's refusal is shown here, inline.
// Nothing is worked out here: bounds, starting values, options and the live arithmetic are the engine's.
import { useId, useState } from 'react'
import Icon from '../Icon.jsx'
import { Button, NumberField, TextField, TextArea, Switch } from '../ui.jsx'
import { useUI } from '../../store/useUI.js'
import { formModel, formLive, newDraft, actForm, actFormClear } from '../../peak/engine/forms.js'
import { go } from '../../lib/nav.js'
import '../../styles/forms.css'

const DAYS = [[1, 'Mon', 'Monday'], [2, 'Tue', 'Tuesday'], [3, 'Wed', 'Wednesday'], [4, 'Thu', 'Thursday'], [5, 'Fri', 'Friday'], [6, 'Sat', 'Saturday'], [0, 'Sun', 'Sunday']]
const CLOCK = /^\d\d:\d\d$/

/** Weekdays as chips, Monday first. value: [0–6]; onChange(next). */
export function DayChips({ value, onChange, label, labelledBy }) {
  const v = Array.isArray(value) ? value : []
  return (
    <div className="fm-days" role="group" aria-label={labelledBy ? undefined : label} aria-labelledby={labelledBy}>
      {DAYS.map(([d, t, long]) => {
        const on = v.includes(d)
        return <button key={d} type="button" className="fm-day" aria-pressed={on} aria-label={long} onClick={() => onChange(on ? v.filter(x => x !== d) : v.concat(d))}>{t}</button>
      })}
    </div>
  )
}

/** A list of weekdays in a sheet (training days, goal days). save(value) → {ok} | {error}. */
export function DaysSheet({ title, hint, value, save, close }) {
  const [v, setV] = useState(Array.isArray(value) ? value : [])
  const [err, setErr] = useState('')
  const submit = () => { const r = save(v) || {}; if (r.error) setErr(r.error); else close() }
  return (
    <div className="ar-sheet">
      <h3>{title}</h3>
      {hint && <p className="small muted ar-hint">{hint}</p>}
      <DayChips value={v} onChange={setV} label={title} />
      {err && <p className="fm-err" role="alert">{err}</p>}
      <div className="ar-sheetf">
        <Button type="button" onClick={close}>Cancel</Button>
        <Button variant="primary" type="button" onClick={submit}>Save</Button>
      </div>
    </div>
  )
}

/* ---------- one field ---------- */

function Chips({ options, value, onChange, labelledBy }) {
  return (
    <div className="fm-chips" role="group" aria-labelledby={labelledBy}>
      {options.map(o => (
        <button key={String(o.id)} type="button" className="fm-chip" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.t}{o.sub && <small>{o.sub}</small>}
        </button>
      ))}
    </div>
  )
}

// a list inside a record (a course's alternatives, a path's milestones)
function SubRecords({ f, value, onChange, labelId }) {
  const list = Array.isArray(value) ? value : []
  const set = (i, patch) => onChange(list.map((x, j) => (j === i ? Object.assign({}, x, patch) : x)))
  return (
    <div className="fm-sub" role="group" aria-labelledby={labelId}>
      {list.map((x, i) => (
        <div className="fm-subrec" key={i}>
          <div className="fm-subh">
            <span className="pk-tiny">{f.item || f.t} {i + 1}</span>
            <button type="button" className="fm-ib" aria-label={`Remove ${(f.item || f.t).toLowerCase()} ${i + 1}`} onClick={() => onChange(list.filter((_, j) => j !== i))}><Icon name="trash" /></button>
          </div>
          {f.fields.map(sf => <Field key={sf.id} f={sf} value={x[sf.id]} onChange={v => set(i, { [sf.id]: v })} compact />)}
        </div>
      ))}
      {list.length < f.max && (
        <Button variant="tinted" size="sm" type="button" icon="plus" onClick={() => onChange(list.concat(newDraft(f)))}>{f.add || 'Add'}</Button>
      )}
    </div>
  )
}

function Control({ f, id, labelId, hintId, value, onChange }) {
  const desc = hintId || undefined
  switch (f.kind) {
    case 'text':
      return <TextField id={id} value={value ?? ''} maxLength={f.maxLen || 200} aria-describedby={desc} aria-required={f.required || undefined} onChange={e => onChange(e.target.value)} />
    case 'long':
      return <TextArea id={id} value={value ?? ''} rows={3} maxLength={f.maxLen || 300} aria-describedby={desc} aria-required={f.required || undefined} onChange={e => onChange(e.target.value)} />
    case 'strings':
      return <TextArea id={id} value={value ?? ''} rows={3} aria-describedby={desc} onChange={e => onChange(e.target.value)} />
    case 'number':
    case 'money':
      return (
        <span className="fm-num">
          <NumberField id={id} className="field" nullable decimal={!Number.isInteger(f.step ?? 0.01) || f.kind === 'money'} value={value} aria-describedby={desc} aria-required={f.required || undefined} onChange={onChange} />
          {f.unit && <span className="muted">{f.unit}</span>}
        </span>
      )
    case 'date':
      return <input id={id} className="timef fm-date" type="date" value={value || ''} min={f.min} max={f.max} aria-describedby={desc} aria-required={f.required || undefined} onChange={e => onChange(e.target.value)} />
    case 'time': {
      if (!f.options || !f.options.length) return <input id={id} className="timef fm-date" type="time" value={value || ''} aria-describedby={desc} onChange={e => onChange(e.target.value)} />
      const clock = CLOCK.test(value || '')
      return (
        <>
          <Chips options={f.options.concat({ id: '@', t: 'At a set time' })} value={clock ? '@' : value} labelledBy={labelId}
            onChange={v => onChange(v === '@' ? (clock ? value : '08:00') : v)} />
          {clock && <input className="timef fm-date" type="time" value={value} aria-label={`${f.t}: the time`} aria-describedby={desc} onChange={e => onChange(e.target.value)} />}
        </>
      )
    }
    case 'choice':
      return <Chips options={f.options || []} value={value} onChange={onChange} labelledBy={labelId} />
    case 'days':
      return <DayChips value={value} onChange={onChange} labelledBy={labelId} />
    case 'records':
      return <SubRecords f={f} value={value} onChange={onChange} labelId={labelId} />
    default:
      return null
  }
}

function Field({ f, value, onChange, compact }) {
  const id = useId(), labelId = id + 'l', hintId = f.hint || f.bounds ? id + 'h' : ''
  const hint = [f.hint, f.bounds && !(f.hint || '').includes(f.bounds) ? `${f.bounds}.` : ''].filter(Boolean).join(' ')
  if (f.kind === 'bool') {
    return (
      <div className={'fm-f fm-bool' + (compact ? ' compact' : '')}>
        <label className="fm-boolr">
          <span className="fm-l">{f.t}</span>
          <Switch checked={value === true} onChange={onChange} />
        </label>
        {hint && <p className="fm-hint" id={hintId}>{hint}</p>}
      </div>
    )
  }
  // chips, days and lists inside are groups: their label names the group; the rest label their input
  const group = ['choice', 'days', 'records'].includes(f.kind) || (f.kind === 'time' && f.options && f.options.length)
  return (
    <div className={'fm-f' + (compact ? ' compact' : '')}>
      <div className="fm-lh">
        {group ? <span className="fm-l" id={labelId}>{f.t}</span> : <label className="fm-l" htmlFor={id} id={labelId}>{f.t}</label>}
        {f.required && <span className="fm-need">Needed</span>}
      </div>
      <Control f={f} id={id} labelId={labelId} hintId={hintId} value={value} onChange={onChange} />
      {hint && <p className="fm-hint" id={hintId}>{hint}</p>}
    </div>
  )
}

function Fields({ fields, rec, set }) {
  return fields.map(f => <Field key={f.id} f={f} value={rec[f.id]} onChange={v => set({ [f.id]: v })} />)
}

function Live({ lines }) {
  if (!lines || !lines.length) return null
  return (
    <div className="fm-live">
      <span className="pk-tiny">Worked out as you type</span>
      <ul>{lines.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>
  )
}

/* ---------- the editor ---------- */

// what a record is called in its list: its first text, else "New goal"
const summary = (form, rec, i) => {
  const f = form.fields.find(x => x.kind === 'text')
  const t = f && typeof rec[f.id] === 'string' ? rec[f.id].trim() : ''
  return t || `New ${(form.item || 'entry').toLowerCase()}`
}

/** The editor of one path. adding: open with a new record. Closes on a save the engine accepts;
    a filed proposal opens the Mentor page, where it waits with its price. */
export default function FormEditor({ path, adding, close }) {
  const [m] = useState(() => formModel(path, { adding }))
  const [draft, setDraft] = useState(m ? m.draft : null)
  const [open, setOpen] = useState(() => (!m || m.form.kind !== 'records' ? -1 : adding ? m.draft.length - 1 : m.draft.length === 1 ? 0 : -1))
  const [err, setErr] = useState('')
  const hid = useId()
  if (!m) return null
  const form = m.form, many = form.kind === 'records'
  const live = formLive(path, draft)
  const list = many ? draft : null

  const save = () => {
    const r = actForm(path, draft) || {}
    if (r.error) { setErr(r.error); return }
    close()
    if (r.proposal) go('mentor', 'waiting')
  }
  const clear = () => { const r = actFormClear(path) || {}; if (r.error) setErr(r.error); else close() }
  const setRec = (i, patch) => { setErr(''); setDraft(list.map((x, j) => (j === i ? Object.assign({}, x, patch) : x))) }
  const move = (i, d) => {
    const j = i + d, next = list.slice()
    ;[next[i], next[j]] = [next[j], next[i]]
    setDraft(next)
    if (open === i) setOpen(j)
    else if (open === j) setOpen(i)
  }
  const remove = i => { setDraft(list.filter((_, j) => j !== i)); setOpen(open === i ? -1 : open > i ? open - 1 : open) }
  const add = () => { setDraft(list.concat(newDraft(form))); setOpen(list.length) }
  const item = (form.item || 'Entry')

  return (
    <div className="ar-sheet fm" role="group" aria-labelledby={hid}>
      <h3 id={hid}>{m.title}</h3>
      {m.note && <p className="fm-note">{m.note}</p>}

      {!many && (
        <div className="fm-rec">
          <Fields fields={form.fields} rec={draft} set={patch => { setErr(''); setDraft(Object.assign({}, draft, patch)) }} />
          <Live lines={live.records[0] || live.lines} />
        </div>
      )}

      {many && (
        <>
          {list.length === 0 && <p className="pk-note">None yet.</p>}
          <ol className="fm-list">
            {list.map((rec, i) => {
              const name = summary(form, rec, i), isOpen = open === i
              return (
                <li className={'fm-item' + (isOpen ? ' open' : '')} key={i}>
                  <div className="fm-ih">
                    <button type="button" className="fm-it" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}>
                      <span className="fm-in">{i + 1}</span>
                      <span className="fm-itt">{name}</span>
                      <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} />
                    </button>
                    <button type="button" className="fm-ib" disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => move(i, -1)}><Icon name="arrowUp" /></button>
                    <button type="button" className="fm-ib" disabled={i === list.length - 1} aria-label={`Move ${name} down`} onClick={() => move(i, 1)}><Icon name="arrowDown" /></button>
                    <button type="button" className="fm-ib" aria-label={`Remove ${name}`} onClick={() => remove(i)}><Icon name="trash" /></button>
                  </div>
                  {isOpen && (
                    <div className="fm-rec" role="group" aria-label={`${item} ${i + 1}`}>
                      <Fields fields={form.fields} rec={rec} set={patch => setRec(i, patch)} />
                      <Live lines={live.records[i]} />
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
          {(!form.max || list.length < form.max)
            ? <Button variant="tinted" size="sm" type="button" icon="plus" className="fm-add" onClick={add}>{form.add || 'Add'}</Button>
            : <p className="pk-tiny">{form.max} at most. Remove one to add another.</p>}
          <Live lines={live.lines} />
        </>
      )}

      {m.blocked && <p className="pk-note">{m.blocked}</p>}
      {err && <p className="fm-err" role="alert">{err}</p>}
      <div className="ar-sheetf fm-foot">
        {m.clear && <Button type="button" onClick={clear}>{m.clear.label}</Button>}
        <Button type="button" onClick={close}>Cancel</Button>
        {m.can && <Button variant="primary" type="button" onClick={save}>{m.saveLabel}</Button>}
      </div>
    </div>
  )
}

/** Open the editor of a path in a sheet. */
export function openForm(path, { adding = false } = {}) {
  return useUI.getState().openSheet(close => <FormEditor path={path} adding={adding} close={close} />)
}
