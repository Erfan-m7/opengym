// The week's scorecard (legacy .wgrid): one row per area, one column per day, as a real table.
// Everything shown comes from vWeekModel().grid; the bottom row opens a day on Today.
import Icon from '../../Icon.jsx'
import { nav } from '../../../lib/nav.js'
import { actDay } from '../../../peak/log.js'

// One mark of the grid or of its legend. With `label` it speaks for itself; without, it is decoration.
function Mark({ cls, label }) {
  return label
    ? <span className={'wk-m ' + cls} role="img" aria-label={label} />
    : <span className={'wk-m ' + cls} aria-hidden="true" />
}

export default function Scorecard({ grid }) {
  const openDay = d => {
    actDay(d.act.k)
    nav('/today')
  }
  return (
    <div className="card wk-grid">
      <table>
        <caption className="wk-sr">Each area, day by day</caption>
        <thead>
          <tr>
            <td />
            {grid.days.map(d => (
              <th key={d.dk} scope="col" className={d.today ? 'today' : ''} aria-label={d.name + (d.today ? ', today' : '')}>
                {d.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map(r => (
            <tr key={r.id}>
              <th scope="row">
                <span className="wk-a"><Icon name={r.id} /><span>{r.label}</span></span>
              </th>
              {r.cells.map(c => <td key={c.dk}><Mark cls={c.cls} label={c.aria} /></td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row"><span className="wk-a">Plan</span></th>
            {grid.dayRow.map(d => (
              <td key={d.dk}>
                <button type="button" className="wk-b" title="Open this day" aria-label={d.aria} disabled={d.disabled} onClick={() => openDay(d)}>
                  <i style={{height: d.pct + '%'}} />
                </button>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p className="wk-key pk-tiny">
        {grid.legend.map(([cls, text]) => <span key={cls}><Mark cls={cls} />{text}</span>)}
      </p>
    </div>
  )
}
