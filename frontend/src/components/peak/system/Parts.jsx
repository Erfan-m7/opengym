// Small pieces the System pages share: the titled section, bars per weekday, the balance radar
// and the score line. Every number comes from peak/system.js.
import LineChart from '../../LineChart.jsx'
import { fromKey } from '../../../peak/core.js'
import '../../../styles/system.css'

// A titled block. `note` sits to the right of the title (a short qualifier, a link or a button).
export function Sec({ title, note, id, className = '', children }) {
  return (
    <section className={'sect sy-sec ' + className} id={id}>
      <header className="sy-h">
        <h2 className="sect-t">{title}</h2>
        {note != null && note !== '' && <span className="pk-tiny sy-hn">{note}</span>}
      </header>
      {children}
    </section>
  )
}

// One column per day, one or more bars in each: cols = [{key, day, bars: [{cls, pct}]}].
// `label` is the text alternative; `legend` = [[cls, text]] names the bars when there are several kinds.
export function DayBars({ cols, label, legend, tall }) {
  return (
    <>
      <div className={'sy-dbars' + (tall ? ' tall' : '')} role="img" aria-label={label}>
        {cols.map(c => (
          <div className="sy-dcol" key={c.key}>
            <div className="sy-dbar">
              {c.bars.map((b, i) => <i key={i} className={b.cls} style={{height: b.pct + '%'}} />)}
            </div>
            <span>{c.day}</span>
          </div>
        ))}
      </div>
      {legend && (
        <p className="pk-tiny sy-dleg" aria-hidden="true">
          {legend.map(([cls, text]) => <span key={cls}><i className={cls} />{text}</span>)}
        </p>
      )}
    </>
  )
}

// The balance radar: one spoke per scored domain (radarModel). Its label reads every score out.
export function Radar({ model }) {
  return (
    <svg className="sy-radar" viewBox={model.viewBox} role="img" aria-label={model.label}>
      {model.rings.map((p, i) => <polygon key={i} className="rg0" points={p} />)}
      <polygon className="rg1" points={model.shape} />
      {model.axes.map(a => <circle key={a.id} className="rd" cx={a.x} cy={a.y} r="3" />)}
      {model.labels.map(l => <text key={l.t} x={l.x} y={l.y} textAnchor="middle">{l.t}</text>)}
    </svg>
  )
}

// A score over time on the shared line chart. series = [{k: 'YYYY-MM-DD', v}], oldest first.
export function ScoreLine({ series, label, h = 64, axes = false }) {
  return (
    <div className="chart sy-line" role="img" aria-label={label}>
      <LineChart points={series.map(p => ({ t: +fromKey(p.k), y: p.v, d: p.k }))} h={h} axes={axes} />
    </div>
  )
}
