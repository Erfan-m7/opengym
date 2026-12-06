// The KPI tracker on Today: up to five lead measures, each with today's value against its target
// and the last 14 days as a run. Shown only while a plan is running and something is tracked.
// The model is peak/engine/kpi.js kpiModel(); the run uses the same marks as the character lines
// (Dots14 in ../Vis.jsx: kept, missed, not logged).
import Icon from '../../Icon.jsx'
import { kpiModel } from '../../../peak/engine/kpi.js'
import { go } from '../../../lib/nav.js'
import '../../../styles/peak.css'
import '../../../styles/areas.css'

const MARK = { hit: 'on', miss: 'off', none: '' }

export default function KpiCard({ k }) {
  const m = kpiModel(k)
  if (!m.show) return null
  return (
    <section className="sect" aria-labelledby="td-kpi-h">
      <header className="ar-kh">
        <h2 className="sect-t" id="td-kpi-h">Your numbers</h2>
        <span className="pk-tiny">{m.line}</span>
      </header>
      <div className="card ar-kpi">
        <ul className="ar-kl">
          {m.rows.map(r => (
            <li key={r.id} className={'ar-kr ' + r.state}>
              <span className={'ar-kd ' + r.state} aria-hidden="true">{r.done && <Icon name="check" />}</span>
              <span className="ar-km">
                <span className="ar-kt">{r.t}</span>
                <span className="ar-kv">{r.valueTxt}</span>
              </span>
              <span className="pk-d14" role="img" aria-label={r.runAria}>
                {r.run.map(c => <i key={c.k} className={MARK[c.st]} />)}
                <b>{r.runTxt}</b>
              </span>
            </li>
          ))}
        </ul>
        <div className="ar-kf">
          {m.note && <span className="pk-tiny">{m.note}</span>}
          <button type="button" className="sy-link ar-kc" onClick={() => go(m.choose.v, m.choose.to)}>{m.choose.label}</button>
        </div>
      </div>
    </section>
  )
}
