// Mentor home: the interface to the engine. Top to bottom: the mission and the engine's state,
// the conversation (components/peak/mentor/Ask.jsx), the proposals waiting for a decision, the
// plan by section (editable while it runs), the history, and the ways on. With nothing started,
// a first screen instead: what the Mentor is, Set up, and "Start from what the app already knows".
// Everything shown is mentorHomeModel() (peak/mentor/home.js); every button is an engine command.
import { Link } from 'react-router-dom'
import Header from '../components/Header.jsx'
import MentorNav from '../components/peak/mentor/MentorNav.jsx'
import Ask from '../components/peak/mentor/Ask.jsx'
import Proposal from '../components/peak/mentor/Proposal.jsx'
import PlanList from '../components/peak/mentor/PlanList.jsx'
import { openForm } from '../components/peak/FormEditor.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import { Button, Row } from '../components/ui.jsx'
import { usePeak } from '../peak/store.js'
import { mentorHomeModel, actRevert, actFirstSeed } from '../peak/mentor/home.js'
import { ROUTES, go } from '../lib/nav.js'
import '../styles/mentor.css'

// Nothing started yet: what this is, and the two ways in.
function First({ f }) {
  const seed = () => { const r = actFirstSeed(); if (r.go) go(r.go) }
  return (
    <section className="card mn-first" aria-labelledby="mn-first-h">
      <h2 id="mn-first-h">Your mentor</h2>
      {f.lead.map(t => <p key={t}>{t}</p>)}
      <div className="mn-firsta">
        <Link className="btn primary" to={ROUTES.profile}><span>{f.known ? 'Continue setting up' : 'Set up'}</span></Link>
        {f.seed && <Button variant="tinted" type="button" onClick={seed}>Start from what the app already knows</Button>}
      </div>
      {f.known && f.missing.length > 0 && <p className="pk-tiny">Still needed: {f.missing.map(x => x.t.toLowerCase()).join(', ')}.</p>}
      <p className="pk-tiny">Until a plan starts, the app runs exactly as it does now.</p>
    </section>
  )
}

// The mission, and the engine's state in one line.
function Top({ m }) {
  const s = m.state
  return (
    <section className="card mn-top" aria-label="Your mission and the engine">
      <span className="pk-tiny">Your mission</span>
      {m.mission.set
        ? <p className="mn-mission">{m.mission.text}</p>
        : <p className="mn-mission empty">{m.mission.prompt}</p>}
      <button type="button" className="sy-link mn-toplink" onClick={() => go('profile', 'mission')}>{m.mission.set ? 'Change it' : 'Write it'}</button>
      <div className="mn-state">
        <div className="mn-stateh">
          <span className={'tag nocap' + (m.live ? ' acc' : '')}>{m.statusTxt}</span>
          <b>{s.line}</b>
        </div>
        {s.sub && <p className="small muted">{s.sub}</p>}
        {m.learned && (m.learned.known ? (
          <details className="mn-learned">
            <summary>{m.learned.lines[0]} <span>What it has learned</span></summary>
            <ul>{m.learned.lines.slice(1).map(t => <li key={t}>{t}</li>)}</ul>
          </details>
        ) : <p className="pk-tiny">{m.learned.lines[0]}</p>)}
        {s.rehearsal && <Link className="sy-link" to={ROUTES.simulate}>{m.live ? 'Open the rehearsal' : s.stale ? 'See the rehearsal' : 'Open the rehearsal and start'}</Link>}
        {s.stale && <Link className="sy-link" to={ROUTES.profile}>Open your profile</Link>}
      </div>
    </section>
  )
}

// What the conversation can file, as forms: they work the same with Claude or without it.
function Forms({ list }) {
  if (!list.length) return null
  return (
    <section className="sect" id="forms" aria-labelledby="mn-forms-h">
      <h2 className="mn-h" id="mn-forms-h">Plan it yourself</h2>
      <div className="sect-b">
        {list.map(f => (f.can
          ? <Row key={f.path} icon={f.area} title={f.t} subtitle={f.sub} accessory="chevron" onClick={() => openForm(f.path, { adding: f.adding })} />
          : <Row key={f.path} icon={f.area} title={f.t} subtitle={f.sub} />))}
      </div>
      <p className="sect-f">The same things the conversation can file, as forms. Each is checked by the engine the same way.</p>
    </section>
  )
}

function History({ h }) {
  if (!h.rows.length) return null
  const row = c => (
    <Row key={c.id} title={c.title} subtitle={<><span className="mn-hmeta">{c.statusTxt} · {c.sourceTxt}{c.whenTxt ? ' · ' + c.whenTxt : ''}</span>{c.summary}</>} className={'mn-hrow ' + c.status}>
      {c.canRevert && <Button size="sm" type="button" aria-label={`Revert: ${c.title}`} onClick={() => actRevert(c.id)}>Revert</Button>}
    </Row>
  )
  return (
    <section className="sect" id="history" aria-labelledby="mn-hist-h">
      <h2 className="mn-h" id="mn-hist-h">History</h2>
      <div className="sect-b">{h.first.map(row)}</div>
      {h.rest.length > 0 && (
        <details className="mn-more">
          <summary>{h.rest.length} earlier {h.rest.length === 1 ? 'change' : 'changes'}</summary>
          <div className="sect-b">{h.rest.map(row)}</div>
        </details>
      )}
      <p className="sect-f">Every change to your plan, whoever proposed it. An accepted one can be reverted while no later change has moved the same value.</p>
    </section>
  )
}

export default function Mentor() {
  usePeak()
  useArrive()
  const m = mentorHomeModel()
  return (
    <>
      <Header title="Mentor" subtitle="Tell it who you are. See what it decided. Change it." />
      <MentorNav cur="mentor" />

      {m.first ? <First f={m.first} /> : <Top m={m} />}

      <Ask />

      <Forms list={m.forms} />

      {(m.open.length > 0 || m.live) && (
        <section className="sect" id="waiting" aria-labelledby="mn-wait-h">
          <h2 className="mn-h" id="mn-wait-h">Waiting for you{m.open.length ? ` (${m.open.length})` : ''}</h2>
          {m.open.length > 0 && <p className="mn-hsub">Nothing here has changed your plan. Each one moves only when you accept it, and an accepted one can be reverted.</p>}
          {m.open.length > 0
            ? <div className="mn-props">{m.open.map(c => <Proposal key={c.id} c={c} />)}</div>
            : <p className="pk-note">{m.openNote}</p>}
        </section>
      )}

      {m.plan && (
        <section id="plan" aria-labelledby="mn-plan-h">
          <h2 className="mn-h" id="mn-plan-h">{m.plan.live ? 'Your plan' : 'The plan being rehearsed'}</h2>
          <PlanList plan={m.plan} />
        </section>
      )}

      <History h={m.history} />

      <section className="sect" aria-label="More">
        <div className="sect-b">
          {m.links.map(l => <Row key={l.v} title={l.t} subtitle={l.sub} accessory="chevron" onClick={() => go(l.v)} />)}
        </div>
      </section>
    </>
  )
}
