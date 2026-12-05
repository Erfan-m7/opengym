import Icon from '../../Icon.jsx'
import { Button } from '../../ui.jsx'
import { runAct } from '../Shared.jsx'
import { actClaimSim } from '../../../peak/claim.js'

// A verdict as a pill. v: w holds up, l partly, s doesn't hold up, a harmful, u unclear.
export function VerdictPill({ v, children }) {
  return <span className={'pk-pill ag-vp ' + v}>{children}</span>
}

// Where the verdict sits between "Harmful" and "Holds up". m = claimScaleModel(v).
// Every step is named; the current one is filled, taller, bold and carries a mark.
export function ClaimScale({ m }) {
  return (
    <ol className="ag-scale" aria-label={m.label}>
      {m.steps.map(s => (
        <li key={s.v} className={s.v + (s.on ? ' on' : '')} aria-current={s.on ? 'true' : undefined}>
          <span>{s.t}</span>
        </li>
      ))}
    </ol>
  )
}

// One checked claim. m = claimResultModel(c). Everything in it is Claude's text after
// claimClean(), so it is rendered as plain text.
export default function ClaimResult({ m }) {
  return (
    <article className="card ag-card ag-cres" id="claimres" aria-label={'Checked claim: ' + m.claim}>
      <span className="ag-dl">{m.head}</span>
      <h2 className="ag-cq">“{m.claim}”</h2>
      <div className="ag-verd">
        <VerdictPill v={m.v}>{m.label}</VerdictPill>
        <span className="small">{m.conf}</span>
      </div>
      {m.scale && <ClaimScale m={m.scale} />}
      {m.truth && <p className="ag-truth">{m.truth}</p>}
      {m.effect && (
        <div className="ag-box">
          <span className="ag-dl">How big</span>
          <b>{m.effect}</b>
        </div>
      )}
      {m.ev.length > 0 && (
        <div className="ag-ev">
          <span className="ag-dl">The evidence</span>
          {m.ev.map((x, i) => (
            <div className="ag-evr" key={i}>
              <span className="ag-mark" aria-hidden="true" title={x.type}>{x.mark}</span>
              <span><b>{x.type}</b> {x.point}</span>
            </div>
          ))}
        </div>
      )}
      {m.you && (
        <div className="ag-box you">
          <span className="ag-dl"><Icon name="people" />For you</span>
          <p>{m.you}</p>
          {m.tryHow && <p><b>Try it:</b> {m.tryHow}</p>}
        </div>
      )}
      {m.risk && <p className="ag-risk">{m.risk}</p>}
      {m.nuance && (
        <details className="pk-why">
          <summary>Nuance</summary>
          <p className="small">{m.nuance}</p>
        </details>
      )}
      {m.srcTxt && <p className="ag-fine">{m.srcTxt}</p>}
      {m.canSim && (
        <div>
          <Button variant="tinted" size="sm" className="ag-tap" onClick={() => runAct(actClaimSim())}>Simulate it for me</Button>
        </div>
      )}
    </article>
  )
}
