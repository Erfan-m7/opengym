// One twin simulation: headline, the chance he sticks with it, the timeline, metric ranges,
// knock-on effects, derailers and the first three steps. r is twinResultModel(run) (peak/twin.js).
// Everything in r that Claude wrote is rendered as plain text.
import Icon from '../../Icon.jsx'
import { Button } from '../../ui.jsx'
import { Ring, RangeBar, FlowMap } from '../Vis.jsx'
import { actTwinShow } from '../../../peak/twin.js'
import { actExpStart } from '../../../peak/exp.js'

function History({ history }) {
  if (!history.length) return null
  return (
    <div className="sm-hist" role="group" aria-label="Earlier simulations">
      <span className="pk-tiny">Earlier:</span>
      {history.map(h => (
        <button key={h.i} type="button" className={'chip nocap' + (h.on ? ' on' : '')} aria-pressed={h.on} onClick={() => actTwinShow(h.i)}>
          {h.label}
        </button>
      ))}
    </div>
  )
}

export default function TwinResult({ r }) {
  return (
    <div className="card sm-res" id="twr">
      <div className="sm-res-h">
        <span className="sm-eyebrow">Simulation · {r.T} days</span>
        <b className="sm-hl">{r.headline}</b>
        <span className="small muted">“{r.q}”</span>
      </div>

      {r.unsafe ? (
        <div className="sm-safe">
          <b>Not safe as described</b>
          <p className="small">{r.safety}</p>
        </div>
      ) : (
        <>
          <div className="sm-adh">
            <Ring p={r.adherence.chance / 100} c={r.adherence.cls} size={64}>
              <b>{r.adherence.chance}<small>%</small></b>
            </Ring>
            <div>
              <span className="sm-dl">Chance you stick with it</span>
              <p className="small muted">{r.adherence.why}</p>
            </div>
          </div>

          {r.timeline.length > 0 && (
            <div className="sm-tl">
              {r.timeline.map((t, i) => (
                <div className="sm-step" key={i}>
                  <span className="sm-when">{t.when}</span>
                  {t.rows.map(x => (
                    <span className="sm-trow" key={x.lab}>
                      <Icon name={x.ic} />
                      <span><span className="sm-vh">{x.lab}: </span>{x.txt}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          )}

          {r.metrics.length > 0 && (
            <div className="sm-mets">
              {r.metrics.map((m, i) => (
                <div className="sm-met" key={i}>
                  <span className="sm-met-n">{m.name}</span>
                  <span className="sm-met-b">{m.title}</span>
                  <RangeBar now={m.now} lo={m.low} hi={m.high} />
                  <span className="sm-met-v">{m.now ? `${m.now} → ` : ''}<b>{m.range}</b>{m.unit ? ' ' + m.unit : ''}</span>
                </div>
              ))}
            </div>
          )}

          {r.ripple.length > 0 && (
            <div className="sm-rip">
              <span className="sm-dl">How it ripples</span>
              <FlowMap edges={r.ripple} />
              <details className="pk-why">
                <summary>What each arrow means</summary>
                {r.ripple.map((x, i) => <p className="small" key={i}><b>{x.from} → {x.to}</b> {x.effect}</p>)}
              </details>
            </div>
          )}

          {r.derailers.length > 0 && (
            <div className="sm-der">
              <span className="sm-dl">What could derail you</span>
              {r.derailers.map((d, i) => <p className="small" key={i}><b>{d.risk}</b> {d.counter}</p>)}
            </div>
          )}

          {r.plan.length > 0 && (
            <div className="sm-plan">
              <span className="sm-dl">Your first three steps</span>
              <ol>{r.plan.map((p, i) => <li key={i}>{p}</li>)}</ol>
              {r.exp && <Button variant="primary" size="sm" onClick={() => actExpStart(r.exp)}>Try it for 7 days</Button>}
            </div>
          )}

          <p className="pk-tiny">{r.evidence}</p>
        </>
      )}

      <History history={r.history} />
    </div>
  )
}
