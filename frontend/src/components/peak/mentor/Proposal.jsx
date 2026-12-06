// One open proposal as a card: who it is from, why, every value it would set as "from → to", its
// simulated before and after, and Accept / Decline. A sleep trade and a course have layouts of
// their own. The card is one entry of mentorHomeModel().open (peak/mentor/home.js); the buttons
// are engine commands through actAccept, actDecline and actSimulate.
import { useId, useState } from 'react'
import { Button, Check } from '../../ui.jsx'
import { actAccept, actDecline, actSimulate } from '../../../peak/mentor/home.js'
import '../../../styles/mentor.css'

// "label: from → to". A long value takes two lines; rules and won'ts list what is added and what goes.
function Ops({ ops }) {
  if (!ops.length) return null
  return (
    <ul className="mn-ops" aria-label="What it changes">
      {ops.map(o => (o.lines ? (
        <li key={o.path} className="wide">
          <span className="mn-opl">{o.label}</span>
          <ul className="mn-diff">
            {o.added.map(t => <li key={'a' + t} className="add"><span className="mn-sr">Added: </span>{t}</li>)}
            {o.removed.map(t => <li key={'r' + t} className="rem"><span className="mn-sr">Removed: </span>{t}</li>)}
            {!o.added.length && !o.removed.length && <li>The same lines, in a new order.</li>}
          </ul>
        </li>
      ) : o.wide ? (
        <li key={o.path} className="wide">
          <span className="mn-opl">{o.label}</span>
          <span className="mn-opw"><small>Now</small>{o.fromTxt}</span>
          <span className="mn-opw to"><small>Proposed</small>{o.toTxt}</span>
        </li>
      ) : (
        <li key={o.path}>
          <span className="mn-opl">{o.label}</span>
          <span className="mn-opv"><span>{o.fromTxt}</span><span className="mn-arrow" aria-hidden="true">→</span><span className="mn-sr"> to </span><b>{o.toTxt}</b></span>
        </li>
      )))}
    </ul>
  )
}

// The simulated before and after, or the button that asks for it.
function Sim({ c }) {
  const s = c.sim
  if (!s) {
    return (
      <div className="mn-sim none">
        <span>Not simulated yet.</span>
        <Button variant="tinted" size="sm" type="button" onClick={() => actSimulate(c.id)}>Simulate</Button>
      </div>
    )
  }
  return (
    <div className="mn-sim">
      <span className="mn-cap">Simulated, before → after</span>
      {s.moved.length > 0 && (
        <ul className="mn-ops">
          {s.moved.map(m => (
            <li key={m.id}>
              <span className="mn-opl">{m.t}</span>
              <span className="mn-opv"><span>{m.fromTxt}</span><span className="mn-arrow" aria-hidden="true">→</span><span className="mn-sr"> to </span><b>{m.toTxt}</b></span>
            </li>
          ))}
        </ul>
      )}
      {s.appear.map(t => <p key={'a' + t} className="mn-flag a"><b>It would raise:</b> {t}</p>)}
      {s.gone.map(t => <p key={'g' + t} className="mn-flag w"><b>It would clear:</b> {t}</p>)}
      {s.quiet && <p className="mn-quiet">{s.quiet}</p>}
      {!s.quiet && <p className="pk-tiny">{s.note}</p>}
    </div>
  )
}

function Facts({ rows }) {
  return (
    <dl className="mn-facts">
      {rows.map(f => (
        <div key={f.t}><dt>{f.t}</dt><dd className={f.c || ''}>{f.v}{f.small && <small>{f.small}</small>}</dd></div>
      ))}
    </dl>
  )
}

// A sleep trade: what the hours are for, how long it runs, the priced cost, what would end it early.
function Trade({ t }) {
  return (
    <div className="mn-special">
      <Facts rows={[
        { t: 'What the hours are for', v: t.play, small: t.why },
        { t: 'Sleep while it runs', v: t.hoursTxt, small: t.usualTxt },
        { t: 'How long it runs', v: t.runsTxt },
        { t: 'What it buys', v: t.boughtTxt || 'Worked out when it is simulated' },
      ]} />
      <div className="mn-two">
        <div>
          <h4>What it may cost</h4>
          <ul className="mn-notes">
            {t.cost.map(x => <li key={x}>{x}</li>)}
            {t.own.map(x => <li key={x}>{x}</li>)}
          </ul>
          <p className="pk-tiny">{t.costNote}</p>
        </div>
        <div>
          <h4>What would end it early</h4>
          <ul className="mn-notes">
            {t.ends.map(x => <li key={x}>{x}</li>)}
          </ul>
        </div>
      </div>
      <p className="mn-limits"><b>Where the engine stops.</b> {t.floorTxt} {t.limits}</p>
    </div>
  )
}

// A course: the worth-it facts, the alternatives, and what to check before paying.
function Course({ x }) {
  return (
    <div className="mn-special">
      {x.items.map(c => (
        <div className="mn-course" key={c.name}>
          <div className="mn-courseh">
            <h4>{c.name}</h4>
            <span className="tag nocap">{c.statusT}</span>
          </div>
          {c.provider && <p className="pk-tiny">{c.provider}</p>}
          <p className="mn-unlocks"><b>What it unlocks, as stated.</b> {c.unlocks}</p>
          <Facts rows={c.facts} />
          <div className="mn-two">
            <div>
              <h4>The arithmetic</h4>
              <ul className="mn-notes">
                {c.notes.map(n => <li key={n}>{n}</li>)}
              </ul>
            </div>
            <div>
              {c.verify.length > 0 && (
                <>
                  <h4>Check before paying{c.confirmed ? ' (you confirmed these)' : ''}</h4>
                  <ul className="mn-verify">
                    {c.verify.map(v => <li key={v}>{v}</li>)}
                  </ul>
                </>
              )}
              <p className="pk-tiny">{c.effect}</p>
            </div>
          </div>
        </div>
      ))}
      {x.removed.length > 0 && <p className="small">Takes off your list: {x.removed.join(', ')}.</p>}
      <p className="mn-limits"><b>Where the engine stops.</b> {x.limits} {x.promise}</p>
    </div>
  )
}

export default function Proposal({ c }) {
  const hid = useId()
  const [ok, setOk] = useState(false)
  const need = !!(c.confirm && c.confirm.need)
  return (
    <article className={'card mn-prop ' + c.kind} aria-labelledby={hid}>
      <header className="mn-proph">
        <span className="tag nocap">{c.sourceTxt}</span>
        <span className="pk-tiny">{c.whenTxt}</span>
      </header>
      <h3 id={hid}>{c.title}</h3>
      {c.why && <p className="mn-why">{c.why}</p>}
      {c.trade && <Trade t={c.trade} />}
      {c.course && <Course x={c.course} />}
      <Ops ops={c.ops} />
      <Sim c={c} />
      {c.limits && <p className="mn-limits"><b>Where the engine stops.</b> {c.limits}</p>}
      {need && (
        <div className="mn-confirm">
          <label>
            <Check checked={ok} onChange={setOk} />
            <span>{c.confirm.label}</span>
          </label>
          <p className="pk-tiny">{c.confirm.why}</p>
        </div>
      )}
      <footer className="mn-propf">
        <Button type="button" onClick={() => actDecline(c.id)}>{c.declineLabel}</Button>
        <Button variant="primary" type="button" disabled={need && !ok} onClick={() => actAccept(c.id, { confirmed: ok })}>{c.acceptLabel}</Button>
      </footer>
      {need && !ok && <p className="pk-tiny mn-propn">Tick the box once you have checked them. Until then it cannot be accepted.</p>}
    </article>
  )
}
