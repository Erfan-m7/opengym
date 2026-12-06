// The playbook: what to do first across every area, and why. Each play is a card with its cost,
// first benefit, how long it lasts and how firm the evidence is; the list is staggered by the
// person's pace into Now, Next and Later, with what is already in place underneath.
// The model is peak/engine/playbook.js playbookModel().
import { Link } from 'react-router-dom'
import Header from '../components/Header.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import { Sec } from '../components/peak/system/Parts.jsx'
import { PlayCard } from '../components/peak/system/AreaParts.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import { usePeak } from '../peak/core.js'
import { playbookModel } from '../peak/engine/playbook.js'
import { ROUTES } from '../lib/nav.js'
import '../styles/system.css'
import '../styles/areas.css'

export default function Playbook() {
  usePeak()
  useArrive()
  const m = playbookModel()
  const [now, next, later, inPlace] = m.sections
  const section = s => (s.fold && s.cards.length ? (
    // a long list that is not for this week: closed until asked for
    <details className="ar-fold" key={s.id}>
      <summary><span className="sect-t">{s.t}</span><span className="pk-tiny">{s.sub} · {s.countTxt}</span></summary>
      <div className="ar-plays">{s.cards.map(c => <PlayCard key={c.id} c={c} showArea />)}</div>
    </details>
  ) : (
    <Sec title={s.t} note={s.cards.length ? s.sub : null} key={s.id}>
      {s.cards.length
        ? <div className="ar-plays">{s.cards.map(c => <PlayCard key={c.id} c={c} showArea />)}</div>
        : <p className="pk-note">{s.empty}</p>}
    </Sec>
  ))
  return <>
    <Header title="Playbook" subtitle="Cheapest, soonest and longest-lasting first." />
    <SysNav cur="playbook" />

    {m.mission && (
      <section className="card ar-mission" aria-label="Your mission">
        <span className="pk-tiny">Your mission</span>
        <p>{m.mission}</p>
      </section>
    )}
    <p className="pk-note ar-pace">{m.pace}{now.cards.length > 0 && m.slotsNote ? ' ' + m.slotsNote : ''}</p>

    <div className="cols sy-cols">
      <div>
        {section(now)}
        {next.cards.length > 0 && section(next)}
      </div>
      <div>
        {later.cards.length > 0 && section(later)}
        {m.switchOn.length > 0 && (
          <Sec title="Worth switching on" note="Areas that are off">
            <div className="ar-plays">{m.switchOn.map(c => <PlayCard key={c.id} c={c} showArea />)}</div>
          </Sec>
        )}
        {section(inPlace)}
      </div>
    </div>

    <p className="pk-tiny ar-foot">
      The order comes from a stated formula, not from evidence: low cost, a large benefit, an early first benefit, gains that
      last, and firm evidence rank higher, and what raises sleep, energy or attention gets a bonus because it raises the
      return on the rest. The habits behind the core plays, with their evidence, are in <Link to={ROUTES.protocol}>the protocol</Link>.
    </p>
  </>
}
