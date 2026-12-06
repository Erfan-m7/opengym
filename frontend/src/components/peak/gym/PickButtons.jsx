// "Add to session" for one exercise: one button per session of the program. A pressed button means
// the exercise is in that session; pressing it again takes it out. The workout's session builder
// reads state.gym.picks. `compact` shows just the short name ("A"); the full wording stays in the
// accessible name. With more sessions than fit as small buttons (the model says so: `menu`) the
// compact form is one button that opens the list of sessions; the full form wraps (`many`).
import Icon from '../../Icon.jsx'
import { usePeak } from '../../../peak/store.js'
import { useUI } from '../../../store/useUI.js'
import { pickSessions, actPick, actUnpick } from '../../../peak/gymrec.js'

const toggle = (s, pick) => (s.on ? actUnpick(s.id, pick.id) : actPick(s.id, pick))

function SessionSheet({ pick, name }) {
  usePeak()
  const m = pickSessions(pick.id)
  return <>
    <h3>Add to a session</h3>
    <div className="muted small capitalize" style={{ marginTop: -8, marginBottom: 12 }}>{name}</div>
    <div className="sect-b">
      {m.sessions.map(s => (
        <button type="button" key={s.id} className="lrow tap" aria-pressed={s.on} onClick={() => toggle(s, pick)}>
          <span className="lrow-m"><span className="lrow-t">{s.title}</span></span>
          <Icon name={s.on ? 'check' : 'plus'} className="lrow-k" />
        </button>
      ))}
    </div>
    <div style={{ height: 8 }} />
  </>
}

export default function PickButtons({ pick, name, compact }) {
  usePeak()
  const m = pickSessions(pick.id)
  if (m.menu && compact) {
    const on = m.n > 0
    return (
      <div className="gy-picks sm">
        <button
          type="button" className={'btn sm ' + (on ? 'primary' : 'tinted')}
          aria-label={on ? `${name}: in ${m.n} of your sessions. Change` : `Add ${name} to a session`}
          onClick={() => useUI.getState().openSheet(() => <SessionSheet pick={pick} name={name} />)}
        >
          <Icon name={on ? 'check' : 'plus'} />
          {on && <span>{m.n}</span>}
        </button>
      </div>
    )
  }
  return (
    <div className={'gy-picks' + (compact ? ' sm' : '') + (m.many ? ' many' : '')} role="group" aria-label={`Add ${name} to a session`}>
      {m.sessions.map(s => (
        <button
          key={s.id} type="button" className={'btn sm ' + (s.on ? 'primary' : 'tinted')} aria-pressed={s.on}
          aria-label={s.on ? `${name}: in ${s.title}. Remove` : `Add ${name} to ${s.title}`}
          onClick={() => toggle(s, pick)}
        >
          <Icon name={s.on ? 'check' : 'plus'} />
          <span>{compact ? s.short : s.title}</span>
        </button>
      ))}
    </div>
  )
}
