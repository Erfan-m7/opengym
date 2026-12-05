import Icon from '../../Icon.jsx'
import LineChart from '../../LineChart.jsx'
import { Ring } from '../Vis.jsx'
import { actSkinShow } from '../../../peak/skin.js'

// Findings on a small face drawing. m = faceMapModel(findings); the findings list under the
// result says the same in words.
export function FaceMap({ m }) {
  return (
    <svg className="ag-face" viewBox={m.viewBox} role="img" aria-label={m.label || 'Nothing marked'}>
      <ellipse cx="60" cy="58" rx="38" ry="48" className="fo" />
      <path d="M47 44h8M65 44h8M56 60q4 6 8 0M50 82q10 7 20 0" className="ff" />
      {m.dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} className={'fz s' + d.severity}><title>{d.what}</title></circle>
      ))}
    </svg>
  )
}

// One skin check. m = skinResultModel(x, hist). All of it is Claude's text after skinClean(),
// rendered as plain text.
export default function SkinResult({ m }) {
  return (
    <div className="card ag-card ag-skr" id="skinres">
      {m.see !== null && (
        <div className="ag-safe" role="note">
          <b>See a doctor about this</b>
          <p>{m.see}</p>
        </div>
      )}
      {m.quality !== null && <p className="ag-adj"><i aria-hidden="true" />{m.quality}</p>}

      <div className="ag-skhead">
        <FaceMap m={m.face} />
        <div>
          <span className="ag-dl">{m.head}</span>
          <p className="ag-sum">{m.summary}</p>
          {m.progress && <p className="ag-fine">{m.progress}</p>}
        </div>
      </div>

      {m.scores.length > 0 && (
        <ul className="ag-scores" aria-label="Scores, 0 none to 10 severe" style={{ listStyle: 'none' }}>
          {m.scores.map(s => (
            <li className="ag-score" key={s.k}>
              <Ring p={s.p} c={s.cls} size={48}><b>{s.v}</b></Ring>
              <span className="pk-tiny">{s.t}</span>
              {s.delta && (
                <span className={'ag-delta ' + s.delta.cls}>
                  <span aria-hidden="true">{s.delta.txt}</span>
                  <span className="ag-sr">{s.delta.label}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {m.series && (
        <div className="ag-trend">
          <span className="ag-dl">Breakouts over time</span>
          <div className="chart" role="img" aria-label={m.series.label}>
            <LineChart points={m.series.pts.map(p => ({ t: p.i, y: p.v, d: p.k }))} h={84} unit="of 10" axes={false} invert />
          </div>
        </div>
      )}

      {m.findings.length > 0 && (
        <ul className="ag-find" aria-label="What shows">
          {m.findings.map((f, i) => (
            <li key={i} className={'s' + f.severity}>
              <i aria-hidden="true" />
              <span>
                {f.what} <small>{f.confidence} confidence<span className="ag-sr">, severity {f.severity} of 3</span></small>
              </span>
            </li>
          ))}
        </ul>
      )}

      {m.routine.length > 0 && (
        <div className="ag-rts">
          {m.routine.map(rt => (
            <div className="ag-rt" key={rt.lab}>
              <span className="ag-dl"><Icon name={rt.ic} />{rt.lab}</span>
              <ol>
                {rt.steps.map((s, i) => (
                  <li key={i}>
                    <b>{s.step}</b>{s.ingredient && <> <span className="ag-ing">{s.ingredient}</span></>}
                    {s.how && <span className="ag-fine">{s.how}</span>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}

      {m.products.length > 0 && (
        <div className="ag-prods">
          <span className="ag-dl">What to use</span>
          {m.products.map((p, i) => (
            <div className="ag-prod" key={i}>
              <div className="ag-prod-h">
                <b>{p.type}</b>
                {p.evidence && <span className={'pk-pill ag-vp ' + (p.cls || 'none')}>{p.evidence}</span>}
              </div>
              {p.sub && <span className="ag-ing">{p.sub}</span>}
              <span>{p.how}</span>
              {p.expect && <span className="ag-fine"><Icon name="calendar" /> {p.expect}</span>}
              {p.avoid && <span className="ag-fine">Skip if: {p.avoid}</span>}
            </div>
          ))}
        </div>
      )}

      {m.lifestyle.length > 0 && (
        <div className="ag-life">
          <span className="ag-dl">Habits that show on your skin</span>
          {m.lifestyle.map((l, i) => <p key={i}><b>{l.lever}</b> {l.why}</p>)}
        </div>
      )}

      {m.doctor.length > 0 && (
        <details className="pk-why">
          <summary>Prescription options to ask a doctor about</summary>
          <div className="ag-doc">
            {m.doctor.map((d, i) => <p key={i}><b>{d.option}</b> {d.why}</p>)}
          </div>
        </details>
      )}

      <p className="ag-fine">A visual read, not a diagnosis. Patch-test new products; give actives 8 to 12 weeks.</p>

      {m.history.length > 0 && (
        <div className="ag-hist">
          <span className="pk-tiny" id="skinhist">Checks:</span>
          {m.history.map(h => (
            <button key={h.i} type="button" className={'chip nocap' + (h.on ? ' on' : '')} aria-pressed={h.on}
              aria-describedby="skinhist" onClick={() => actSkinShow(h.i)}>{h.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
