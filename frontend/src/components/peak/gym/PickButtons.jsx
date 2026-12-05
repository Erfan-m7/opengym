// "Add to session A / B" for one exercise. A pressed button means the exercise is in that session;
// pressing it again takes it out. The workout's session builder reads state.gym.picks.
// `compact` shows just the letter (the full wording stays in the accessible name).
import Icon from '../../Icon.jsx'
import { usePeak } from '../../../peak/store.js'
import { pickedIn, actPick, actUnpick } from '../../../peak/gymrec.js'

export default function PickButtons({ pick, name, compact }) {
  usePeak()
  const inS = pickedIn(pick.id)
  return (
    <div className={'gy-picks' + (compact ? ' sm' : '')} role="group" aria-label={`Add ${name} to a session`}>
      {['A', 'B'].map(s => {
        const on = inS.includes(s)
        return (
          <button
            key={s} type="button" className={'btn sm ' + (on ? 'primary' : 'tinted')} aria-pressed={on}
            aria-label={on ? `${name}: in session ${s}. Remove` : `Add ${name} to session ${s}`}
            onClick={() => (on ? actUnpick(s, pick.id) : actPick(s, pick))}
          >
            <Icon name={on ? 'check' : 'plus'} />
            <span>{compact ? s : `Session ${s}`}</span>
          </button>
        )
      })}
    </div>
  )
}
