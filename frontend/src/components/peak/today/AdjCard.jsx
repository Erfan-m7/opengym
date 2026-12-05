// "For today" (legacy adjCard): the lead insight, proposals to accept or decline, and how today's
// plan differs from the template, each with its reason. adj comes from adjCardModel().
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

export default function AdjCard({ adj }) {
  if (!adj) return null
  return (
    <Section title="For today" className="td-adj">
      {adj.lead && <InsRow x={adj.lead} />}
      {adj.props.map(p => (
        <div className="td-prop" key={p.id}>
          <b>{p.t}</b>
          <span className="small muted">{p.why}</span>
          <div className="pk-acts">
            <Button variant="primary" size="sm" onClick={() => actProp(p.yes.act.from, p.yes.act.to)}>{p.yes.label}</Button>
            <Button variant="tinted" size="sm" onClick={() => actPropno(p.no.act.id, p.no.act.k)}>{p.no.label}</Button>
          </div>
        </div>
      ))}
      {adj.rows.map((r, i) => <AdjRow key={i} r={r} />)}
      {adj.more.length > 0 && (
        <details className="td-moreins">
          <summary>{adj.more.length} more</summary>
          {adj.more.map((r, i) => <AdjRow key={i} r={r} />)}
        </details>
      )}
    </Section>
  )
}
