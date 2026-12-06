// Mentor home, for now: a plain way into the engine so it can be used before the intake, the
// rehearsal page and the conversation exist. Three controls wired to engine commands and the
// definition as a list. The Mentor-interface stage replaces this page.
import { useState } from 'react'
import Header from '../components/Header.jsx'
import MentorNav from '../components/peak/mentor/MentorNav.jsx'
import { Button, NumberField, Row, Section, Segmented } from '../components/ui.jsx'
import { usePeak, toast } from '../peak/store.js'
import {
  engineHomeModel, definitionModel, changesModel, person,
  setPerson, draftFromApp, rehearse, accept, decline, revert,
} from '../peak/engine/index.js'
import { go } from '../lib/nav.js'
import { SEXES } from '../peak/engine/person.js'
import '../styles/mentor.css'

// run a command; say why when it is refused
const run = (fn, done) => () => {
  const r = fn()
  if (r && r.error) toast(r.missing && r.missing.length ? `${r.error} Missing: ${r.missing.map(m => m.t || m).join(', ').toLowerCase()}.` : r.error)
  else if (done) toast(done)
}

// build the draft, rehearse it, and open the Rehearsal page: Start is pressed there, after reading it
function build() {
  const d = draftFromApp()
  if (d.error) return toast(d.missing && d.missing.length ? `${d.error} Missing: ${d.missing.map(m => m.t || m).join(', ').toLowerCase()}.` : d.error)
  const r = rehearse()
  if (r.error) return toast(r.error)
  go('simulate')
}
// a draft that was never rehearsed is rehearsed first; then the Rehearsal page, where Start is
function toRehearsal(simulated) {
  if (!simulated) {
    const r = rehearse()
    if (r.error) return toast(r.error)
  }
  go('simulate')
}

// the age is saved when focus leaves the field: "2" on the way to "22" is not an age
function AgeField({ value }) {
  const [v, setV] = useState(value)
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setV(value) }
  const commit = () => { if (v !== value) { const r = setPerson({ body: { age: v } }); if (r.error) { setV(value); toast(r.error) } } }
  return (
    <span onBlur={commit}>
      <NumberField className="timef" style={{ width: 76, textAlign: 'right' }} aria-label="Age, years" nullable decimal={false} value={v} onChange={setV} />
    </span>
  )
}

export default function Mentor() {
  usePeak()
  const m = engineHomeModel(), who = person()
  const def = definitionModel(m.status === 'live' ? 'live' : 'draft')
  const ch = changesModel()
  const body = (who && who.body) || {}
  return (
    <>
      <Header title="Mentor" subtitle="One person, one plan." />
      <MentorNav cur="mentor" />
      <p className="card mn-soon">A temporary page. The intake, the rehearsal and the conversation with your mentor are built next; until then this is the plain way in.</p>

      <Section title="Engine" footer={m.blocked || (m.status === 'live' ? 'Every screen now follows this plan. Changes you make elsewhere are recorded below.' : 'Nothing changes in the app until you start a plan.')}>
        <Row title="Status" value={m.statusTxt} />
        <Row title="Age" subtitle="Needed to estimate what you use">
          <AgeField value={body.age ?? null} />
        </Row>
        <Row title="Sex" subtitle="Used by the energy equation only">
          <Segmented className="seg-inline" options={SEXES.map(s => ({ value: s.id, label: s.t }))} value={body.sex || ''} onChange={v => setPerson({ body: { sex: v } })} />
        </Row>
        <div className="lrow" style={{ flexWrap: 'wrap', gap: 8 }}>
          <Button variant="tinted" size="sm" onClick={build}>Build my plan from what the app knows</Button>
          <Button variant="primary" size="sm" disabled={!m.draft} onClick={() => toRehearsal(m.draft && m.draft.simulated)}>Start this plan</Button>
        </div>
      </Section>

      {ch.open.length > 0 && (
        <Section title="Proposed changes">
          {ch.open.map(c => (
            <Row key={c.id} title={c.title} subtitle={c.why || c.sourceTxt}>
              <Button size="sm" onClick={run(() => decline(c.id))}>Decline</Button>
              <Button variant="primary" size="sm" onClick={run(() => accept(c.id), 'Change accepted')}>Accept</Button>
            </Row>
          ))}
        </Section>
      )}

      {def && def.sections.map(s => (
        <Section key={s.id} title={`${s.t}${def.which === 'draft' ? ' (draft)' : ''}`}>
          {s.rows.map(r => <Row key={r.path} title={r.label} subtitle={r.wide ? r.valueTxt : r.why} value={r.wide ? null : r.valueTxt} />)}
        </Section>
      ))}

      {ch.history.length > 0 && (
        <Section title="Changes so far">
          {ch.history.slice(0, 12).map(c => (
            <Row key={c.id} title={c.title} subtitle={`${c.sourceTxt} · ${c.status}`}>
              {c.canRevert && <Button size="sm" onClick={run(() => revert(c.id), 'Reverted')}>Revert</Button>}
            </Row>
          ))}
        </Section>
      )}
    </>
  )
}
