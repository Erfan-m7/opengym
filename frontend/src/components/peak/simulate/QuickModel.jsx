// The quick model: pick changes and a horizon, read the likely ranges, see one metric charted,
// and what each change does in words. Everything shown is vSimModel() (peak/sim.js).
import { Segmented, SelectRow, Button } from '../../ui.jsx'
import { RangeBar } from '../Vis.jsx'
import { actSimTog, actSimH, actSimM, actSimSup } from '../../../peak/sim.js'
import { actExpStart } from '../../../peak/exp.js'
import SimChart from './SimChart.jsx'

// A section title with a short note on the right ("2 chosen", "Likely range"); same look as the System pages.
export function SecHead({ title, note }) {
  return (
    <header className="sm-h">
      <h2 className="sect-t">{title}</h2>
      {note && <span className="pk-tiny sm-hn">{note}</span>}
    </header>
  )
}

// The horizon control; also used above the twin's question, which shares the horizon.
export function Horizon({ horizons }) {
  const on = horizons.find(h => h.on)
  return (
    <div className="sm-hz" role="group" aria-label="How long">
      <Segmented
        className="sm-seg"
        options={horizons.map(h => ({ value: h.v, label: `${h.v} days` }))}
        value={on ? on.v : null}
        onChange={actSimH}
      />
    </div>
  )
}

function Picker({ m }) {
  const v = m.sup.verdict
  return (
    <section className="sect sm-sec" id="pick">
      <SecHead title={<>Quick model</>} note={<>{m.sel.length} chosen</>} />
      <div className="sm-chips" role="group" aria-label="Changes to simulate">
        {m.sims.map(s => (
          <button key={s.id} type="button" className={'chip nocap' + (s.on ? ' on' : '')} aria-pressed={s.on} onClick={() => actSimTog(s.id)}>
            {s.t}
          </button>
        ))}
      </div>
      <Horizon horizons={m.horizons} />
      <div className="sect-b sm-sup">
        <SelectRow
          title="A supplement"
          sheetTitle="Check a supplement"
          value={m.sup.cur}
          options={[{ value: '', label: 'Check a supplement…' }].concat(m.sup.options.map(name => ({ value: name, label: name })))}
          onChange={actSimSup}
        />
      </div>
      {v && (
        <div className="card sm-supc" role="status">
          <div className="sm-supc-h"><b>{v.name}</b><span className={'pk-pill ' + v.v}>{v.label}</span></div>
          <p className="small">{v.detail}</p>
          <p className="pk-tiny">{v.note}</p>
        </div>
      )}
    </section>
  )
}

function Results({ m }) {
  const shown = m.tiles.find(t => t.on)
  return (
    <section className="sect sm-sec" id="res">
      <SecHead title={<>By day {m.T}</>} note={<>Likely range</>} />
      <div className="sm-tiles" role="group" aria-label="Metric to chart">
        {m.tiles.map(t => (
          <button key={t.m} type="button" className={'tile tappable sm-tile' + (t.on ? ' on' : '')} aria-pressed={t.on} onClick={() => actSimM(t.m)}>
            <span className="l">{t.t}</span>
            <b className="v">{t.v}</b>
            <RangeBar now={0} lo={t.range[0]} hi={t.range[1]} />
            <span className="pk-tiny">{t.s}</span>
          </button>
        ))}
      </div>
      <div className="card sm-chartc">
        <SimChart c={m.chart} name={shown ? shown.t : m.metric} />
      </div>
    </section>
  )
}

function Lines({ m }) {
  return (
    <section className="sect sm-sec" id="why">
      <h2 className="sect-t">What changes</h2>
      <div className="sect-b">
        {m.lines.map(l => (
          <details className="sm-why" key={l.id}>
            <summary><b>{l.t}</b><span className="tag nocap">{l.g}</span></summary>
            <div className="sm-why-b">
              <p className="small">{l.txt}</p>
              {l.exp && <Button variant="tinted" size="sm" onClick={() => actExpStart(l.exp)}>Try it for 7 days</Button>}
            </div>
          </details>
        ))}
      </div>
      <p className="sect-f">Research averages on your numbers, at about 80% follow-through. Not medical advice.</p>
    </section>
  )
}

// m: vSimModel() (never null here; the view shows Setup before that).
export default function QuickModel({ m }) {
  return (
    <>
      <Picker m={m} />
      {m.empty
        ? <p className="small muted sm-empty">Choose at least one change.</p>
        : <><Results m={m} /><Lines m={m} /></>}
    </>
  )
}
