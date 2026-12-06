// "For today" (legacy adjCard): the lead insight, proposals to accept or decline, and how today's
// plan differs from the template, each with its reason. adj comes from adjCardModel().
//
// On Today it is two modules of the layout: `insights` (the lead insight) and `adjust` (proposals and
// adjustments). part = 'all' renders them as the one card, 'insights' or 'adjust' one half each.
import Icon from '../../Icon.jsx'
import { Button, Section } from '../../ui.jsx'
import { InsRow } from '../Shared.jsx'
import { actProp, actPropno } from '../../../peak/char.js'

function AdjRow({ r }) {
  return (
    <details className="td-adjr">
      <summary>
        <Icon name={r.area} className="td-adji" />
        <span>{r.t}</span>
        <Icon name="chevronDown" className="td-gchev" />
      </summary>
      <p className="small muted">{r.why}</p>
    </details>
  )
}

export default function AdjCard({ adj, part = 'all' }) {
  if (!adj) return null
  const lead = part !== 'adjust' && adj.lead
  const rest = part !== 'insights'
  const props = rest ? adj.props : [], rows = rest ? adj.rows : [], more = rest ? adj.more : []
  if (!lead && !props.length && !rows.length) return null
  return (
    <Section title={part === 'adjust' ? 'Today’s adjustments' : 'For today'} className="td-adj">
      {lead && <InsRow x={lead} />}
      {props.map(p => (
        <div className="td-prop" key={p.id}>
          <b>{p.t}</b>
          <span className="small muted">{p.why}</span>
          <div className="pk-acts">
            <Button variant="primary" size="sm" onClick={() => actProp(p.yes.act.from, p.yes.act.to)}>{p.yes.label}</Button>
            <Button variant="tinted" size="sm" onClick={() => actPropno(p.no.act.id, p.no.act.k)}>{p.no.label}</Button>
          </div>
        </div>
      ))}
      {rows.map((r, i) => <AdjRow key={i} r={r} />)}
      {more.length > 0 && (
        <details className="td-moreins">
          <summary>{more.length} more</summary>
          {more.map((r, i) => <AdjRow key={i} r={r} />)}
        </details>
      )}
    </Section>
  )
}
