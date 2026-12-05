// The experiment card (legacy expCard): one 7-day change at a time, judged against your own previous
// two weeks. expCardModel(k) says which of the three faces to show: a suggestion to start, the one
// that is running (day n of 7), or its result. The wording is the engine's; nothing is derived here.
import { Button } from '../ui.jsx'
import { GoalBar } from './Shared.jsx'
import { usePeak } from '../../peak/store.js'
import { expCardModel, actExpStart, actExpStop, actExpClose, actExpKeep } from '../../peak/exp.js'
import '../../styles/week.css'

// the action objects the model hands out. actExpStart toasts its own refusal when one is running.
const RUN = {
  expstart: a => actExpStart(a.id, a.now),
  expstop: () => actExpStop(),
  expclose: () => actExpClose(),
  expkeep: () => actExpKeep(),
}

export default function ExpCard({ k }) {
  usePeak()
  const m = expCardModel(k)
  if (!m) return null
  return (
    <section id="exp" className={'card wk-exp' + (m.kind === 'result' ? ' ' + m.status : '')} aria-label="Experiment">
      <span className="wk-eyebrow">{m.eyebrow}</span>
      <h2 className="wk-et">{m.title}</h2>
      <p className="small muted">{m.text}</p>
      {m.kind === 'running' && <GoalBar m={{p: m.pct / 100}} st={{c: 'w'}} />}
      <div className="wk-acts">
        {m.actions.map(a => (
          <Button key={a.label} variant={a.ghost ? 'tinted' : 'primary'} size="sm" onClick={() => RUN[a.act.act](a.act)}>{a.label}</Button>
        ))}
      </div>
    </section>
  )
}
