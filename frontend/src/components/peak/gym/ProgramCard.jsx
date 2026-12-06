// "Your program" (legacy programCard): the next session with its targets, the others in the order
// they come up (each folded), the training days and how the weights move. Any program renders here,
// from the default A/B to six sessions. Every lift opens its tutorial; exercises the person added
// to a session are listed under its accessories and can be taken out here.
import Icon from '../../Icon.jsx'
import { LiftRow, LiftBtn, AccRows } from '../TargetList.jsx'
import { usePeak } from '../../../peak/store.js'
import { programCardModel } from '../../../peak/gym.js'
import { picksOf, actUnpick } from '../../../peak/gymrec.js'
import { EXIDX } from '../../../lib/exercises.js'

// The person's own additions to a session, each with its prescription and a way out.
// `title` is the session's name, for the remove button's label.
export function PickRows({ session, title }) {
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
        <button type="button" className="gy-x" aria-label={`Remove ${name} from ${title || 'this session'}`} onClick={() => actUnpick(session, p.id)}>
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
        <LiftRow key={x.id} ids={x.ids}>
          <span className="gy-tn">{x.ex}</span>
          <b className="gy-num">{x.txt}</b>
        </LiftRow>
      ))}
      <AccRows acc={c.acc} />
      <PickRows session={c.session} title={c.title} />
    </ul>
  )
}

// What a session is called and when it is next due ("Next · Mon").
function Head({ c }) {
  return <>
    <span className="gy-eye">{c.eyebrow}{c.when && <span className="gy-when"> · {c.when}</span>}</span>
    <b>{c.title}</b>
    <span className="small muted">{c.sub}</span>
  </>
}

export default function ProgramCard() {
  usePeak()
  const m = programCardModel()
  const [next, ...rest] = m.sessions
  return (
    <section className="gy-sec" id="program" tabIndex={-1}>
      <header className="gy-h">
        <h2>Your program</h2>
        <span className="pk-tiny">{m.sub}</span>
      </header>
      <div className="card gy-prog">
        {m.own && <p className="pk-tiny gy-pname">{m.name}</p>}
        <div className="gy-pcols">
          <div className="gy-pcol nx">
            <Head c={next} />
            <Rows c={next} />
          </div>
          {rest.map(c => (
            <details className="gy-pcol gy-pfold" key={c.session}>
              <summary><Head c={c} /></summary>
              <Rows c={c} />
            </details>
          ))}
        </div>
        <details className="pk-why">
          <summary>{m.rulesTitle}</summary>
          <ul className="small muted gy-rules">{m.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </details>
      </div>
    </section>
  )
}
