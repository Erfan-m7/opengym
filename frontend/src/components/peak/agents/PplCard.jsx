import Icon from '../../Icon.jsx'
import { Button } from '../../ui.jsx'
import { GoalBar } from '../Shared.jsx'
import { actPplMet, actPplMsg, actPplSnooze } from '../../../peak/people.js'

// One "who to see" card. c = pplCardModel(rec).
export default function PplCard({ c }) {
  return (
    <div className="card ag-card ag-pcard" id={'pc-' + c.id}>
      <div className="ag-pc-h">
        <span className={'ag-av ' + c.cls} aria-hidden="true">{c.init}</span>
        <div>
          <b>{c.n}</b>
          <span className="pk-tiny">{c.role}</span>
        </div>
        <span className="ag-due" title={c.title}>
          <GoalBar m={{ p: c.fill / 100 }} st={{ c: c.bar }} />
          <span className="pk-tiny" aria-hidden="true">{c.dueTxt}</span>
          <span className="ag-sr">{c.title}</span>
        </span>
      </div>
      <p className="ag-how"><Icon name="arrow" />{c.how}</p>
      <p className="ag-fine">{c.why}</p>
      <div className="ag-acts">
        <Button variant="primary" size="sm" className="ag-tap" onClick={() => actPplMet(c.id)}>Saw them</Button>
        <Button variant="tinted" size="sm" className="ag-tap" onClick={() => actPplMsg(c.id)}>Messaged</Button>
        <Button variant="plain" size="sm" className="ag-tap" aria-label={c.laterLabel} onClick={() => actPplSnooze(c.id)}>Later</Button>
      </div>
    </div>
  )
}
