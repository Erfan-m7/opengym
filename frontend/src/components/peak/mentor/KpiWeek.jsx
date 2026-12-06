// The KPI week, on the Week page while a plan runs: each tracked lead measure with its count for
// the last seven days and the run still going. The model is peak/engine/kpi.js kpiWeekModel();
// the marks are the ones the tracker on Today uses (kept, missed, not logged).
import { go } from '../../../lib/nav.js'
import { kpiWeekModel } from '../../../peak/engine/kpi.js'
import '../../../styles/peak.css'
import '../../../styles/areas.css'
import '../../../styles/mentor.css'

const MARK = { hit: 'on', miss: 'off', none: '' }

export default function KpiWeek() {
  const m = kpiWeekModel()
  if (!m.show) return null
  return (
    <section className="sect" aria-labelledby="mn-kw-h">
      <header className="ar-kh">
        <h2 className="sect-t" id="mn-kw-h">Your numbers this week</h2>
        <button type="button" className="sy-link mn-kwc" onClick={() => go(m.choose.v, m.choose.to)}>{m.choose.label}</button>
      </header>
      <div className="card ar-kpi mn-kw">
        <ul className="ar-kl">
          {m.rows.map(r => (
            <li key={r.id} className="mn-kwr">
              <span className="ar-km">
                <span className="ar-kt">{r.t}</span>
                <span className="ar-kv">{r.countTxt}{r.streakTxt ? ' · ' + r.streakTxt : ''}</span>
              </span>
              <span className="pk-d14 wk" role="img" aria-label={r.aria}>
                {r.cells.map(c => <i key={c.k} className={MARK[c.st]} />)}
              </span>
            </li>
          ))}
        </ul>
        <p className="pk-tiny mn-kwl">{m.line} Lead measures: what you did, not what came of it.</p>
      </div>
    </section>
  )
}
