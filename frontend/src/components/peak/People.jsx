// "Who to see" on the People area page: the circle, who to reach out to, what the circle is
// missing, Claude's plan for the week, and the list of people itself.
import { useRef, useState } from 'react'
import { Button, TextField, SelectRow, Switch } from '../ui.jsx'
import Busy from './agents/Busy.jsx'
import PplMap from './agents/PplMap.jsx'
import PplCard from './agents/PplCard.jsx'
import { usePeak, ui, toast } from '../../peak/store.js'
import { runKey } from '../../peak/run.js'
import {
  pplSectionModel, pplAISectionModel,
  actPplMsg, actPplRm, actPplNew, actPplAdd, actPplPlan, actPplStop, actPplCopy
} from '../../peak/people.js'
import '../../styles/agents.css'

// "Plan with Claude": picks from the circle with a day, a plan and an opener to send.
// Nothing without Claude. k is the day key the page shows (defaults to the running day).
export function PplAISection({ k }) {
  usePeak()
  const m = pplAISectionModel(k || runKey())
  if (!m) return null

  const copy = i => {
    const text = actPplCopy(i)
    if (text == null) return
    // writeText() can throw (no clipboard on this origin) as well as reject
    new Promise(resolve => resolve(navigator.clipboard.writeText(text)))
      .then(() => toast('Copied'), () => toast("Couldn't copy"))
  }

  return (
    <div className="card ag-card ag-pai" id="pplplan">
      <div className="ag-pai-h">
        <h3 className="ag-dl">Plan with Claude</h3>
        {m.busy
          ? <Button variant="plain" size="sm" className="ag-tap" onClick={actPplStop}>Stop</Button>
          : <Button variant="primary" size="sm" className="ag-tap" disabled={!m.canPlan} onClick={actPplPlan}>{m.planLabel}</Button>}
      </div>
      <div className={m.busy ? 'ag-row' : 'ag-sr'}><Busy on={m.busy}>{m.busyTxt}</Busy></div>
      {m.err && <p className="ag-err" role="alert">{m.err}</p>}
      {m.plan && (
        <>
          {m.plan.summary && <p>{m.plan.summary}</p>}
          {(m.plan.picks.length > 0 || m.plan.add.length > 0) && (
            <div className="ag-plan">
              {m.plan.picks.map(p => (
                <div className="ag-prow" key={p.i}>
                  <span className="ag-av sm" aria-hidden="true">{p.init}</span>
                  <div>
                    <b>{p.who}{p.day && <span className="pk-pill p">{p.day}</span>}</b>
                    <span className="small">{p.plan}</span>
                    <span className="ag-fine">{p.why}</span>
                    {p.opener && (
                      <span className="ag-open">
                        <q>{p.opener}</q>
                        <Button variant="plain" size="sm" className="ag-tap" aria-label={`Copy the message for ${p.who}`} onClick={() => copy(p.i)}>Copy</Button>
                      </span>
                    )}
                  </div>
                  {p.id
                    ? <Button variant="tinted" size="sm" className="ag-tap" aria-label={`Sent to ${p.who}`} onClick={() => actPplMsg(p.id)}>Sent</Button>
                    : <span />}
                </div>
              ))}
              {m.plan.add.map((a, i) => (
                <div className="ag-prow" key={'add-' + i}>
                  <span className="ag-av sm gap" aria-hidden="true">+</span>
                  <div>
                    <b>{a.type}</b>
                    <span className="ag-fine">{a.why}</span>
                    {a.where && <span className="small">{a.where}</span>}
                  </div>
                  <span />
                </div>
              ))}
            </div>
          )}
          <p className="ag-fine">{m.plan.date}</p>
        </>
      )}
    </div>
  )
}

// The whole "Who to see" block. It contains the Claude plan (as the prototype did);
// pass ai={false} to place <PplAISection/> somewhere else on the page.
export function PplSection({ ai = true }) {
  usePeak()
  const m = pplSectionModel()
  const details = useRef(null)
  const nameRef = useRef(null)
  const [name, setName] = useState('')
  const [drinks, setDrinks] = useState(false)

  // a "+" on the map or an "Add" in the gaps list: open the form on that role and put the cursor in it
  const openForm = role => {
    actPplNew(role)
    if (details.current) details.current.open = true
    const input = nameRef.current
    if (input) {
      input.scrollIntoView({ block: 'center' })
      input.focus({ preventScroll: true })
    }
  }

  const add = e => {
    e.preventDefault()
    const r = actPplAdd({ n: name, r: m.edit.role, d: drinks })
    if (r && r.error) { toast(r.error); return }
    setName('')
    setDrinks(false)
    if (nameRef.current) nameRef.current.focus()
  }

  return (
    <section className="sect ag-ppl" id="whotosee">
      <h2 className="sect-t ag-st">Who to see <span>{m.sub}</span></h2>

      <div className="card">
        <PplMap m={m.map} onGap={openForm} />
      </div>

      {m.cards.map(c => <PplCard key={c.id} c={c} />)}
      {m.allOnTrack && <p className="pk-note">Everyone is on track this week.</p>}

      {m.gaps.length > 0 && (
        <>
          <h3 className="sect-t">{m.gapsTitle}</h3>
          <div className="sect-b ag-gaps" style={{ marginBottom: 12 }}>
            {m.gaps.map(g => (
              <div className="ag-prow" key={g.r}>
                <span className="ag-av gap" aria-hidden="true">+</span>
                <div>
                  <b>{g.t}</b>
                  <span className="ag-fine">{g.why}</span>
                  {g.where && (
                    <details className="ag-where">
                      <summary>Where?</summary>
                      <p>{g.where}</p>
                    </details>
                  )}
                </div>
                <Button variant="tinted" size="sm" className="ag-tap" aria-label={`Add a ${g.t.toLowerCase()}`} onClick={() => openForm(g.r)}>Add</Button>
              </div>
            ))}
          </div>
        </>
      )}

      {ai && <PplAISection k={m.k} />}

      <details className="pk-why ag-pedit" ref={details} open={m.edit.open} onToggle={e => { ui.pplOpen = e.currentTarget.open }}>
        <summary>{m.edit.summary}</summary>
        <div className="ag-padd">
          <form id="pplform" onSubmit={add}>
            <label className="ag-sr" htmlFor="pplname">First name</label>
            <TextField ref={nameRef} id="pplname" name="n" maxLength={40} placeholder="First name" autoComplete="off" required
              value={name} onChange={e => setName(e.target.value)} />
          </form>
          {/* outside the <form>: these rows are buttons and must not submit it */}
          <div className="sect-b" id="pplrole">
            <SelectRow title="Role" sheetTitle="Role" value={m.edit.role}
              options={m.edit.roles.map(x => ({ value: x.r, label: x.t }))} onChange={r => actPplNew(r)} />
            <label className="lrow">
              <span className="lrow-m"><span className="lrow-t">Plans usually involve drinks</span></span>
              <Switch checked={drinks} onChange={setDrinks} />
            </label>
          </div>
          <Button variant="primary" type="submit" form="pplform">Add</Button>
        </div>
        {m.edit.list.length > 0 && (
          <ul className="sect-b ag-plist" style={{ listStyle: 'none' }}>
            {m.edit.list.map(p => (
              <li className="ag-prow mid" key={p.id}>
                <span className="ag-av sm" aria-hidden="true">{p.init}</span>
                <div>
                  <b>{p.n}</b>
                  <span className="ag-fine">{p.txt}</span>
                </div>
                <Button variant="plain" size="sm" className="ag-tap" aria-label={p.removeLabel} onClick={() => actPplRm(p.id)}>Remove</Button>
              </li>
            ))}
          </ul>
        )}
        <p className="ag-fine">Only first names and roles go to Claude, and only when you ask it to plan.</p>
      </details>
    </section>
  )
}
