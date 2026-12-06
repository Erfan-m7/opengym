// "Describe your day" and the small forms behind its chips (legacy part_log.js views):
// the note box with dictation, what was understood as chips, and one editor per chip.
// Today uses all of it; area pages embed the forms they need.
import { useState } from 'react'
import Icon from '../Icon.jsx'
import { Button, NumberField, TextArea } from '../ui.jsx'
import { CiRow } from './Shared.jsx'
import { usePeak, ui, nums } from '../../peak/core.js'
import {
  logCardModel, sleepFormModel, weightFormModel, liftQuickModel, pills,
  actSay, actDraft, actMic, actDay, actPedit2, actPclose, actAsplan, actSameasy, actLog, actLiftq
} from '../../peak/log.js'
import '../../styles/today.css'

const chipSel = f => `[data-pf="${f}"]`
// after a re-render, put focus back on the control that was used
const refocus = sel => requestAnimationFrame(() => {
  const el = document.querySelector(sel)
  if (el) el.focus({preventScroll: true})
})

/* ---------- chips ---------- */

// Everything logged on day k as chips. With onPick they are buttons (LogCard opens an editor);
// without, a plain read-only list.
export function Pills({ k, n, onPick, open }) {
  usePeak()
  const ps = pills(k, n || nums())
  if (!ps.length) return null
  if (!onPick) {
    return (
      <ul className="td-pills td-pills-ro">
        {ps.map(([t, c, f]) => <li key={f} className={'td-pill ' + c}>{t}</li>)}
      </ul>
    )
  }
  return ps.map(([t, c, f]) => (
    <button key={f} type="button" className={'td-pill ' + c} data-pf={f} aria-expanded={open === f} onClick={() => onPick(f)}>{t}</button>
  ))
}

/* ---------- the small forms ---------- */

// Last night for day `sel`: in bed and woke, saved on every change.
export function SleepForm({ sel, n }) {
  usePeak()
  const m = sleepFormModel(sel, n || nums())
  const set = patch => actLog(sel, {b: m.b, k: m.k, ...patch})
  return (
    <div className="td-sleepf">
      <div className="td-two">
        <div className="td-f">
          <label htmlFor="l-b">In bed</label>
          <input className="timef td-in" id="l-b" name="b" type="time" value={m.b} onChange={e => set({b: e.target.value})} />
        </div>
        <div className="td-f">
          <label htmlFor="l-k">Woke</label>
          <input className="timef td-in" id="l-k" name="k" type="time" value={m.k} onChange={e => set({k: e.target.value})} />
        </div>
      </div>
      <button type="button" className="chip nocap td-asplan" onClick={() => actAsplan(sel)}>{m.asPlanned}</button>
    </div>
  )
}

// Body weight for day `sel`, saved as soon as it is a plausible number; emptied, it is cleared.
export function WeightForm({ sel }) {
  usePeak()
  const m = weightFormModel(sel)
  const saved = m.w === '' ? null : m.w
  // what is typed lives here ("7" on the way to "72" is not saved yet); the saved value comes
  // back in whenever it changes underneath, or the day does
  const [seen, setSeen] = useState({sel, saved})
  const [w, setW] = useState(saved)
  if (seen.sel !== sel || seen.saved !== saved) {
    setSeen({sel, saved})
    setW(saved)
  }
  return (
    <div className="td-f td-one">
      <label htmlFor="l-w">Weight, kg</label>
      <NumberField className="field td-in" id="l-w" name="w" nullable value={w} onChange={v => { setW(v); actLog(sel, {w: v ?? ''}) }} />
    </div>
  )
}

// One number with − and +, on the design system's stepper. Buttons are type="button" (it sits in a form).
function NumStep({ id, label, unit, value, step, decimal, onChange }) {
  const set = v => onChange(Math.max(0, Math.round((v || 0) * 100) / 100))
  return (
    <div className="stp td-nstep">
      <button type="button" aria-label={`${label}: less`} onClick={() => set((+value || 0) - step)}><Icon name="minus" /></button>
      <span className="val">
        <NumberField id={id} aria-label={label} decimal={decimal} nullable value={value} onChange={onChange} />
        <i>{unit}</i>
      </span>
      <button type="button" aria-label={`${label}: more`} onClick={() => set((+value || 0) + step)}><Icon name="plus" /></button>
    </div>
  )
}

// "Edit what you lifted": weight and reps for each lift saved on day `sel` (or just the slot `only`).
export function LiftQuick({ sel, only }) {
  usePeak()
  const m = liftQuickModel(sel, only)
  const sig = sel + '|' + (only || '') + '|' + m.map(r => r.id + ':' + r.kg + ':' + r.reps).join(',')
  const start = () => Object.fromEntries(m.map(r => [r.id, {kg: r.kg === '' ? null : r.kg, reps: r.reps}]))
  const [seen, setSeen] = useState(sig)
  const [rows, setRows] = useState(start)
  if (seen !== sig) {
    setSeen(sig)
    setRows(start())
  }
  if (!m.length) return null
  const put = (id, f, v) => setRows(r => ({...r, [id]: {...r[id], [f]: v}}))
  const submit = e => {
    e.preventDefault()
    actLiftq(sel, Object.fromEntries(m.map(r => [r.id, {kg: (rows[r.id] || {}).kg || 0, reps: (rows[r.id] || {}).reps || 0}])))
  }
  return (
    <form className="td-liftq" onSubmit={submit}>
      {m.map(r => {
        const v = rows[r.id] || {}
        return (
          <div className="td-lq" key={r.id}>
            <span className="td-lqn">{r.name}</span>
            <NumStep id={'q-k-' + r.id} label={r.name + ', kg'} unit="kg" step={2.5} decimal value={v.kg} onChange={x => put(r.id, 'kg', x)} />
            <span className="td-lqx" aria-hidden="true">×</span>
            <NumStep id={'q-r-' + r.id} label={r.name + ', reps'} unit="reps" step={1} decimal={false} value={v.reps} onChange={x => put(r.id, 'reps', x)} />
          </div>
        )
      })}
      <div className="td-lqa"><Button variant="primary" size="sm" type="submit">Save</Button></div>
    </form>
  )
}

/* ---------- describe your day ---------- */

// The note box for day `sel`: write or dictate a sentence, and what was understood shows as chips;
// a chip opens the form that corrects it, "+ …" chips ask for what is still missing.
// `bare` drops the card around it (when it already sits inside one).
export function LogCard({ n, sel, today, bare }) {
  usePeak()
  n = n || nums()
  const m = logCardModel(n, sel, today)
  // actDraft() does not re-render, so the text is kept here and taken back from the engine
  // whenever it changes it (dictation, a finished reading)
  const [seen, setSeen] = useState(m.draft)
  const [text, setText] = useState(m.draft)
  if (m.draft !== seen) {
    setSeen(m.draft)
    setText(m.draft)
  }
  const type = v => {
    setText(v)
    setSeen(v)
    actDraft(v)
  }
  const submit = e => {
    e.preventDefault()
    if (ui.day !== sel) actDay(sel)   // the note is logged to the day this card shows
    const r = actSay(text)
    if (r.error) refocus('#say')
    else if (r.done) r.done.then(() => refocus('#saystat'))
  }
  const closeEditor = () => {
    const f = ui.pf
    actPclose()
    if (f) refocus(chipSel(f))
  }
  const pick = f => {
    actPedit2(f)
    refocus(chipSel(f))
  }
  const keys = e => {
    if (e.key === 'Escape' && ui.pf) {
      e.stopPropagation()
      closeEditor()
    }
  }

  return (
    <div className={'td-logc' + (bare ? '' : ' card')} id="checkin" onKeyDown={keys}>
      <form className="td-say" onSubmit={submit}>
        <label className="td-sr" htmlFor="say">Describe your day</label>
        <TextArea
          className="td-in td-sayt" id="say" name="say" rows={3} maxLength={2000}
          placeholder={m.placeholder} value={text}
          onChange={e => type(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.currentTarget.form.requestSubmit() } }}
        />
        <div className="td-sayb">
          {m.mic && (
            <button type="button" className={'iconbtn td-mic' + (m.listening ? ' on' : '')} aria-label={m.micLabel} aria-pressed={m.listening} onClick={actMic}>
              <Icon name="mic" />
            </button>
          )}
          <span className="pk-tiny td-saystat" aria-live="polite" id="saystat" tabIndex={-1}>{m.status}</span>
          <Button variant="primary" size="sm" type="submit" className="td-saygo" disabled={m.busy} aria-busy={m.busy || undefined}>
            {m.busy && <span className="td-spin" aria-hidden="true" />}{m.submitLabel}
          </Button>
        </div>
      </form>

      {(m.pills.length > 0 || m.missing.length > 0) && (
        <div className="td-pills" role="group" aria-label={m.groupLabel}>
          <Pills k={sel} n={n} onPick={pick} open={m.pf} />
          {m.missing.map(x => (
            <button key={x.f} type="button" className="td-pill add" data-pf={x.f} aria-expanded={x.open} onClick={() => pick(x.f)}>+ {x.label}</button>
          ))}
          {m.sameasy && (
            <button type="button" className="td-pill add" onClick={() => actSameasy(sel)}>Same as yesterday</button>
          )}
        </div>
      )}

      {m.pf && (
        <div className="td-pedit">
          {m.pfKind === 'sleep' ? <SleepForm sel={sel} n={n} />
            : m.pfKind === 'weight' ? <WeightForm sel={sel} />
            : m.pfKind === 'lift' ? <LiftQuick sel={sel} only={m.pfLift} />
            : m.pfKind === 'field' ? <div className="td-cis"><CiRow f={m.pf} k={sel} n={n} /></div>
            : null}
          <div className="td-pdone"><Button variant="plain" size="sm" type="button" onClick={closeEditor}>Done</Button></div>
        </div>
      )}

      {m.note && (
        <details className="td-said">
          <summary>What you wrote</summary>
          <p className="small muted">{m.note}</p>
        </details>
      )}
    </div>
  )
}
