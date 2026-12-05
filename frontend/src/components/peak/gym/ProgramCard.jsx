// "Your program" (legacy programCard): the next session with its targets, the one after it, the
// training days and how the weights move. Every lift opens its tutorial; exercises the person added
// to a session are listed under its accessories and can be taken out here.
import Icon from '../../Icon.jsx'
import { LiftRow, LiftBtn, AccRows } from '../TargetList.jsx'
import { usePeak } from '../../../peak/store.js'
import { programCardModel } from '../../../peak/gym.js'
import { exIdOf } from '../../../peak/gymmap.js'
import { picksOf, actUnpick } from '../../../peak/gymrec.js'
import { EXIDX } from '../../../lib/exercises.js'

// The person's own additions to a session, each with its prescription and a way out.
export function PickRows({ session }) {
  usePeak()
  return picksOf(session).map(p => {
    const ex = EXIDX[p.id]
    const name = ex ? ex.n : 'Unknown exercise'
    return (
      <li className="acc gy-pk" key={p.id}>
        <LiftBtn ids={ex ? [p.id] : []}>
          <span className="gy-tn"><span className="capitalize">{name}</span><span className="pk-tiny gy-rr">Added by you</span></span>
          <span className="gy-num">{p.rx || `${p.sets} × ${p.reps}`}</span>
        </LiftBtn>
        <button type="button" className="gy-x" aria-label={`Remove ${name} from session ${session}`} onClick={() => actUnpick(session, p.id)}>
          <Icon name="xmark" />
        </button>
      </li>
    )
  })
}

function Rows({ c }) {
  return (
    <ul className="gy-tgts">
      {c.main.map(x => (
        <LiftRow key={x.id} ids={[exIdOf(x.ex)]}>
          <span className="gy-tn">{x.ex}</span>
          <b className="gy-num">{x.txt}</b>
        </LiftRow>
      ))}
      <AccRows acc={c.acc} />
      <PickRows session={c.session} />
    </ul>
  )
}

export default function ProgramCard() {
  usePeak()
  const m = programCardModel()
  return (
    <section className="gy-sec" id="program" tabIndex={-1}>
      <header className="gy-h">
        <h2>Your program</h2>
        <span className="pk-tiny">{m.sub}</span>
      </header>
      <div className="card gy-prog">
        <div className="gy-pcols">
          <div className="gy-pcol nx">
            <span className="gy-eye">{m.next.eyebrow}</span>
            <b>{m.next.title}</b>
            <span className="small muted">{m.next.sub}</span>
            <Rows c={m.next} />
          </div>
          <details className="gy-pcol gy-pfold">
            <summary>
              <span className="gy-eye">{m.then.eyebrow}</span>
              <b>{m.then.title}</b>
              <span className="small muted">{m.then.sub}</span>
            </summary>
            <Rows c={m.then} />
          </details>
        </div>
        <details className="pk-why">
          <summary>{m.rulesTitle}</summary>
          <ul className="small muted gy-rules">{m.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </details>
      </div>
    </section>
  )
}
