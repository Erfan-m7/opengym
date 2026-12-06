// The sections every area's page has, whatever the area: on / off, today's steps, signals, what
// the engine knows, what has been decided, the time it claims, simulation, plays and limits; and
// the play card the Playbook page shares. Every value, label and note comes from
// peak/engine/areas/page.js (areaPageModel) and peak/engine/playbook.js; nothing is worked out here.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../Icon.jsx'
import { Button, NumberField, TextField, TextArea, Switch, Row, SelectRow, Segmented, Check } from '../../ui.jsx'
import { CiRow } from '../Shared.jsx'
import { Sec } from './Parts.jsx'
import { useUI, confirmSheet } from '../../../store/useUI.js'
import { openForm, DaysSheet } from '../FormEditor.jsx'
import { actFormClear } from '../../../peak/engine/forms.js'
import { actAreaSwitch, actKnow, actDecide, actWardrobeAdd, actWardrobeDone, actWardrobeDel } from '../../../peak/engine/areas/page.js'
import { actStartPlay, stopPlay } from '../../../peak/engine/playbook.js'
import { actKpiToggle } from '../../../peak/engine/kpi.js'
import { ROUTES, areaPath, go } from '../../../lib/nav.js'
import '../../../styles/areas.css'

/* ---------- on / off ---------- */

// The switch of an area that is not one of the core eight (those keep "Work on this" in their goal card).
export function AreaSwitch({ m }) {
  return (
    <section className="card ar-switch" aria-label="On or off">
      <div className="ar-swrow">
        <span className="ar-swicon"><Icon name={m.id} /></span>
        <div className="ar-swtxt">
          <b>{!m.built ? 'Not built yet' : m.on ? 'The engine is working on this' : 'Off'}</b>
          <span className="small muted">
            {m.switch.why || (m.on ? 'Its steps are on Today and its questions are in your check-in.' : 'Off, its time still counts in your week. It is just not coached.')}
          </span>
        </div>
        {m.switch.can && (
          <label className="ar-swctl">
            <span className="sy-vh">Work on {m.t}</span>
            <Switch checked={m.on} onChange={on => actAreaSwitch(m.id, on)} />
          </label>
        )}
      </div>
      {m.switch.mentor && <Link className="sy-link" to={ROUTES.mentor}>Open Mentor</Link>}
    </section>
  )
}

/* ---------- editing one value in a sheet ---------- */

// kind: 'number' | 'money' | 'text' | 'long' (several lines of text) | 'time' | 'list'. save(value) → {ok} | {error}; the sheet
// closes on ok and stays open, with the engine's toast, when the value is refused.
export function EditSheet({ title, hint, kind, value, unit, maxLen, clearable, save, close }) {
  const [v, setV] = useState(kind === 'list' ? (Array.isArray(value) ? value.join('\n') : '') : value ?? (kind === 'number' || kind === 'money' ? null : ''))
  const submit = e => {
    e.preventDefault()
    const out = kind === 'list' ? String(v).split('\n').map(x => x.trim()).filter(Boolean) : v
    if (!save(out).error) close()
  }
  return (
    <form className="ar-sheet" onSubmit={submit}>
      <h3>{title}</h3>
      {hint && <p className="small muted ar-hint">{hint}</p>}
      {(kind === 'number' || kind === 'money') && (
        <label className="ar-numrow">
          <span className="sy-vh">{title}</span>
          <NumberField className="field" value={v} nullable onChange={setV} aria-label={title} autoFocus />
          {unit && <span className="muted">{unit}</span>}
        </label>
      )}
      {kind === 'text' && <TextField value={v} maxLength={maxLen || 200} onChange={e => setV(e.target.value)} aria-label={title} autoFocus />}
      {kind === 'long' && <TextArea value={v} rows={4} maxLength={maxLen || 300} onChange={e => setV(e.target.value)} aria-label={title} autoFocus />}
      {kind === 'time' && <input className="timef" type="time" value={v} onChange={e => setV(e.target.value)} aria-label={title} autoFocus />}
      {kind === 'list' && (
        <>
          <TextArea value={v} rows={5} onChange={e => setV(e.target.value)} aria-label={title} autoFocus />
          <p className="pk-tiny">One per line.</p>
        </>
      )}
      <div className="ar-sheetf">
        {clearable && <Button type="button" onClick={() => { if (!save(null).error) close() }}>Clear</Button>}
        <Button type="button" onClick={close}>Cancel</Button>
        <Button variant="primary" type="submit">Save</Button>
      </div>
    </form>
  )
}

// several of a fixed set (movements to leave out): a tick list
export function PickSheet({ title, options, value, save, close }) {
  const [v, setV] = useState(Array.isArray(value) ? value : [])
  const toggle = id => setV(v.includes(id) ? v.filter(x => x !== id) : v.concat(id))
  return (
    <div className="ar-sheet">
      <h3>{title}</h3>
      <div className="sect-b">
        {options.map(o => (
          <button key={o.id} type="button" className="lrow tap" aria-pressed={v.includes(o.id)} onClick={() => toggle(o.id)}>
            <span className="lrow-m"><span className="lrow-t">{o.t}</span>{o.sub && <span className="lrow-s">{o.sub}</span>}</span>
            {v.includes(o.id) && <Icon name="check" className="lrow-k" />}
          </button>
        ))}
      </div>
      <div className="ar-sheetf">
        <Button type="button" onClick={close}>Cancel</Button>
        <Button variant="primary" type="button" onClick={() => { if (!save(v).error) close() }}>Save</Button>
      </div>
    </div>
  )
}

const sheet = render => useUI.getState().openSheet(render)

// One editable value as a list row: a switch for yes / no, a picker for a choice, a sheet for the rest.
export function ValueRow({ title, sub, r, save, clearable }) {
  if (!r.can) return <Row title={title} subtitle={sub} value={r.wide ? null : r.valueTxt} />
  if (r.kind === 'bool') {
    return (
      <Row title={title} subtitle={sub}>
        <label><span className="sy-vh">{title}</span><Switch checked={!!r.value} onChange={v => save(v)} /></label>
      </Row>
    )
  }
  if (r.kind === 'choice') {
    return <SelectRow title={title} value={r.value} options={(r.options || []).map(o => ({ value: o.id, label: o.t, subtitle: o.sub }))} onChange={v => save(v)} />
  }
  if (r.kind === 'days') {
    const open = () => sheet(close => <DaysSheet title={title} hint={r.hint} value={r.value} save={save} close={close} />)
    return <Row title={title} subtitle={sub} value={r.wide ? null : r.valueTxt} accessory="chevron" onClick={open} />
  }
  const open = () => sheet(close => (r.kind === 'list' && r.options
    ? <PickSheet title={title} options={r.options} value={r.value} save={save} close={close} />
    : <EditSheet title={title} hint={r.hint} kind={r.kind} value={r.value} unit={r.unit} maxLen={r.maxLen} clearable={clearable} save={save} close={close} />))
  return <Row title={title} subtitle={sub} value={r.wide ? null : r.valueTxt} accessory="chevron" onClick={open} />
}

/* ---------- the sections ---------- */

function Steps({ m }) {
  const s = m.steps
  if (!s.rows.length) return null
  return (
    <Sec title="Today" note={<Link className="sy-link" to={ROUTES.today}>Open Today</Link>}>
      <div className="sect-b">
        {s.rows.map(x => (
          <div className={'lrow ar-step' + (x.st ? ' ' + x.st : '')} key={x.id}>
            <span className="ar-at num">{x.at}</span>
            <span className="lrow-m">
              <span className="lrow-t">{x.label}</span>
              <span className="lrow-s">{x.do}</span>
            </span>
            {x.st === 'd' && <Icon name="check" className="lrow-k" aria-label="Done" />}
            {x.st === 's' && <span className="pk-tiny">Skipped</span>}
          </div>
        ))}
      </div>
    </Sec>
  )
}

function Signals({ m }) {
  const s = m.signals
  if (!s.fields.length) return null
  return (
    <Sec title="Signals" note={`${s.today} of ${s.fields.length} answered today`}>
      <div className="sect-b ar-ci">
        {s.fields.map(f => <CiRow key={f} f={f} k={s.k} n={s.n} />)}
      </div>
      <p className="sect-f">{s.note}</p>
    </Sec>
  )
}

function Phone({ m }) {
  if (!m.phone) return null
  return (
    <Sec title="The phone">
      <div className="card ar-note">
        <b>{m.phone.line}</b>
        <span className="small muted">{m.phone.note}</span>
      </div>
    </Sec>
  )
}

function Knows({ m }) {
  if (!m.knows.rows.length) return null
  return (
    <Sec title="What the engine knows">
      <div className="sect-b">
        {m.knows.rows.map(r => (
          <ValueRow key={r.id} title={r.t} sub={r.wide ? r.valueTxt : r.hint} r={r} clearable={!m.core && r.answered}
            save={v => actKnow(m.id, r.id, v)} />
        ))}
      </div>
      <p className="sect-f">{m.knows.note}</p>
    </Sec>
  )
}

// A value edited by its declared form. A proposal's form (a sleep trade) has a button that opens a
// new one, or, while one runs, the button that ends it; any other opens the form on the value.
function FormRow({ r }) {
  if (!r.can) return <Row title={r.label} subtitle={r.wide ? r.valueTxt : r.why} value={r.wide ? null : r.valueTxt} />
  if (r.propose) {
    const act = r.action.kind === 'clear'
      ? () => confirmSheet({ title: `${r.action.label}?`, message: r.action.note, confirmText: r.action.label, onConfirm: () => { actFormClear(r.path) } })
      : () => openForm(r.path)
    return (
      <div className="lrow fm-prow">
        <span className="lrow-m">
          <span className="lrow-t">{r.label}</span>
          <span className="lrow-s">{r.set ? r.valueTxt : r.why}</span>
        </span>
        <Button variant={r.set ? 'plain' : 'tinted'} size="sm" type="button" onClick={act}>{r.action.label}</Button>
      </div>
    )
  }
  const sub = r.wide || (r.count !== null && r.count > 0) ? r.valueTxt : r.why
  return <Row title={r.label} subtitle={sub} value={r.count !== null ? (r.count ? `${r.count} of ${r.max}` : 'None') : r.wide ? null : r.valueTxt} accessory="chevron" onClick={() => openForm(r.path)} />
}

function Decided({ m }) {
  const d = m.decided
  if (!m.built) return null
  return (
    <Sec title="What has been decided" note={d.which === 'draft' ? 'Rehearsing' : null}>
      {d.rows.length > 0 && (
        <div className="sect-b">
          {d.rows.map(r => (r.link ? (
            <Row key={r.path} title={r.label} subtitle={r.wide ? r.valueTxt : r.link.t} value={r.wide ? null : r.valueTxt} accessory="chevron" onClick={() => go(r.link.v)} />
          ) : r.kind === 'form' ? (
            <FormRow key={r.path} r={r} />
          ) : (
            <ValueRow key={r.path} title={r.label} sub={r.wide ? r.valueTxt : r.why} r={r} save={v => actDecide(r.path, v)} />
          )))}
        </div>
      )}
      <p className={d.rows.length ? 'sect-f' : 'pk-note'}>{d.note}</p>
    </Sec>
  )
}

function Wardrobe({ m }) {
  const w = m.wardrobe
  const [t, setT] = useState('')
  const [st, setSt] = useState('replace')
  if (!w) return null
  // not a <form>: the state picker's buttons would submit it
  const add = () => {
    if (!t.trim()) return
    if (!actWardrobeAdd(t, st).error) setT('')
  }
  return (
    <Sec title="Wardrobe" note={w.items.length ? w.line : null}>
      {w.items.length > 0 && (
        <ul className="sect-b ar-ward">
          {w.items.map(x => (
            <li className={'lrow' + (x.done ? ' ar-done' : '')} key={x.i}>
              {x.canTick
                ? <label className="ar-tick"><span className="sy-vh">{x.t} sorted</span><Check checked={x.done} onChange={v => actWardrobeDone(x.i, v)} /></label>
                : <span className="ar-tick ar-has"><Icon name="check" /></span>}
              <span className="lrow-m"><span className="lrow-t">{x.t}</span><span className="lrow-s">{x.done ? 'Sorted' : x.stateT}</span></span>
              <button type="button" className="iconbtn" aria-label={`Remove ${x.t}`} onClick={() => actWardrobeDel(x.i)}><Icon name="trash" /></button>
            </li>
          ))}
        </ul>
      )}
      {w.live && !w.full && (
        <div className="card ar-wform" role="group" aria-label="Add an item">
          <TextField value={t} maxLength={w.maxLen} placeholder="A navy blazer that fits" aria-label="Wardrobe item"
            onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
          <Segmented options={w.states.map(s => ({ value: s.id, label: s.t }))} value={st} onChange={setSt} />
          <Button variant="tinted" size="sm" type="button" disabled={!t.trim()} onClick={add}>Add to the list</Button>
        </div>
      )}
      <p className="sect-f">{w.budget} {w.note}</p>
    </Sec>
  )
}

function Time({ m }) {
  const t = m.time
  if (!t) return null
  return (
    <Sec title="Time" note={t.line}>
      {t.rows.length > 0 ? (
        <div className="sect-b">
          {t.rows.map(r => <Row key={r.id + r.at + r.minutes} title={r.t} subtitle={`${r.daysTxt}, ${r.atTxt}`} value={r.minTxt} />)}
        </div>
      ) : (
        <p className="pk-note">It claims no hours of its own in the week{t.which === 'draft' ? ' being rehearsed' : ''}.</p>
      )}
      {t.shortTxt && <p className="sect-f">{t.shortTxt}</p>}
    </Sec>
  )
}

function Sim({ m }) {
  const s = m.sim
  if (!s) return null
  return (
    <Sec title="Simulation" note={s.sourceT}>
      <div className="sect-b">
        {s.outcomes.map((o, i) => <Row key={'o' + i} title={o.label} subtitle={o.sub || null} value={o.txt} />)}
        {s.flags.map((f, i) => <Row key={'f' + i} title={f.text} subtitle={f.levelT} className={'ar-flag ' + f.level} />)}
      </div>
      <p className="sect-f">{s.note} <Link to={ROUTES.simulate}>Open the rehearsal</Link></p>
    </Sec>
  )
}

/** One play as a card: what it is, what it costs, when it pays, how long it lasts, how firm the
    evidence is, why it is ranked where it is, and its Start button. `showArea` adds the area link. */
export function PlayCard({ c, showArea, tag }) {
  const a = c.action
  return (
    <article className="card ar-play" id={'play-' + c.id}>
      <header className="ar-ph">
        {showArea && <Link className="ar-parea" to={areaPath(c.area)}><Icon name={c.area} />{c.areaT}</Link>}
        {tag && <span className="tag nocap">{tag}</span>}
        {c.multiplier && <span className="tag acc nocap">Raises the rest</span>}
      </header>
      <h3 className="ar-pt">{c.t}</h3>
      <p className="ar-pb">{c.benefit}</p>
      <dl className="ar-facts">
        <div><dt>Cost</dt><dd>{c.cost.minutesTxt}<small>{c.cost.moneyTxt} · {c.cost.effortTxt}</small></dd></div>
        <div><dt>First benefit</dt><dd>{c.first.txt}</dd></div>
        <div><dt>Lasts</dt><dd>{c.lasts.txt}</dd></div>
        <div><dt>Evidence</dt><dd><span className={'pk-ts ' + c.evidence.c}>{c.evidence.t}</span></dd></div>
      </dl>
      <p className="pk-tiny ar-why">{c.why}</p>
      {c.wait && <p className="small ar-wait"><b>The cost of waiting.</b> {c.wait}</p>}
      {(a.kind !== 'none' || a.note) && (
        <footer className="ar-pf">
          {(a.kind === 'start' || a.kind === 'propose') && <Button variant="primary" size="sm" type="button" onClick={() => actStartPlay(c.id)}>{a.label}</Button>}
          {a.kind === 'pending' && <Link className="btn tinted sm" to={ROUTES.mentor}><span>{a.label}</span></Link>}
          {c.canStop && <Button variant="plain" size="sm" type="button" onClick={() => stopPlay(c.id)}>Stop tracking</Button>}
          {a.note && <span className="pk-tiny">{a.note}</span>}
        </footer>
      )}
    </article>
  )
}

function Plays({ m }) {
  if (!m.plays.length) return null
  return (
    <Sec title="Plays" note={<Link className="sy-link" to={ROUTES.playbook}>The playbook</Link>}>
      <div className="ar-plays">
        {m.plays.map(c => <PlayCard key={c.id} c={c} tag={c.bucketT} />)}
      </div>
    </Sec>
  )
}

// The lead measures to track: this area's own, or on Direction's page every area's (up to five in all).
function Kpis({ m }) {
  const k = m.kpis
  if (!k || !k.rows.length) return null
  return (
    <Sec title={k.all ? 'KPI tracker' : 'Lead measures'} id="kpis" note={k.off ? null : `${k.count} of ${k.max} tracked`}>
      <ul className="sect-b ar-ward ar-kpick">
        {k.rows.map(r => (
          <li className="lrow" key={r.id}>
            {k.can && (
              <label className="ar-tick"><span className="sy-vh">Track {r.t} on Today</span><Check checked={r.chosen} onChange={() => actKpiToggle(r.id)} /></label>
            )}
            <span className="lrow-m">
              <span className="lrow-t">{r.t}</span>
              <span className="lrow-s">{k.all ? r.areaT + ' · ' : ''}{r.targetTxt}</span>
            </span>
            {r.chosen && <span className="tag acc nocap">On Today</span>}
          </li>
        ))}
      </ul>
      <p className="sect-f">{k.why || k.note} A lead measure is something you do today, not a result you hope for.</p>
    </Sec>
  )
}

/** The person's mission, in their own words (Direction's page). */
export function Mission({ m }) {
  const x = m.mission
  if (!x) return null
  const open = () => sheet(close => (
    <EditSheet title="Your mission" hint="What you want, in your own words. The engine holds it; it does not supply one." kind="long"
      value={x.text} maxLen={x.maxLen} save={v => actDecide(x.path, v)} close={close} />
  ))
  return (
    <section className="card ar-mission" aria-label="Your mission">
      <span className="pk-tiny">Your mission</span>
      {x.set ? <p>{x.text}</p> : <p className="ar-mempty">{x.empty}</p>}
      {x.can
        ? <Button variant="tinted" size="sm" type="button" onClick={open}>{x.set ? 'Change' : 'Write it'}</Button>
        : x.why && <span className="pk-tiny">{x.why}</span>}
    </section>
  )
}

function Limits({ m }) {
  if (!m.limits) return null
  return (
    <Sec title="Where the engine stops">
      <p className="pk-note ar-limits">{m.limits}</p>
    </Sec>
  )
}

/** The sections every area has, in two columns on a wide screen. A stub shows its limits only. */
export function AreaGeneric({ m }) {
  if (!m.built) return <Limits m={m} />
  return (
    <div className="cols sy-cols ar-generic">
      <div>
        <Steps m={m} />
        <Signals m={m} />
        <Phone m={m} />
        <Kpis m={m} />
        <Knows m={m} />
        <Decided m={m} />
        <Time m={m} />
      </div>
      <div>
        <Wardrobe m={m} />
        <Sim m={m} />
        <Plays m={m} />
        <Limits m={m} />
      </div>
    </div>
  )
}
