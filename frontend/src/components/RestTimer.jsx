import { useEffect } from 'react'
import { useUI } from '../store/useUI.js'
import { Button } from './ui.jsx'

const clock = sec => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
// "1 minute 30 seconds", for the screen-reader line
const spoken = sec => {
  const m = Math.floor(sec / 60), s = sec % 60
  return [m ? m + (m === 1 ? ' minute' : ' minutes') : '', s || !m ? s + (s === 1 ? ' second' : ' seconds') : ''].filter(Boolean).join(' ')
}
// visually hidden, still read out
const SR = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

// One bar, two meanings: the rest countdown between sets, and the work countdown during a
// timed set. They are mutually exclusive by construction — startWork() stops any
// running rest — so the bar can never have to show both, and a work set gets its own colour
// plus a "Done" that logs the time actually held.
//
// The clock itself is role="timer" (not read out every second). A separate polite live region,
// mounted from the start so it exists before its text changes, says what started and for how
// long, and gives one warning at ten seconds; the end of a rest is announced by the toast.
export default function RestTimer() {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const { addRest, stopRest, finishWorkEarly, stopWork } = useUI()
  const on = work || timer
  // The bar is fixed above the tab bar and floats over whatever is beneath it — during a
  // rest that was the next set's row. Extra bottom padding lets the page scroll clear.
  useEffect(() => {
    document.body.classList.toggle('resting', !!on)
    return () => document.body.classList.remove('resting')
  }, [!!on])
  const pct = on ? (on.left / on.total) * 100 : 0
  const say = !on ? ''
    : on.left <= 10 && on.total > 10 ? '10 seconds left'
      : work ? `Timed set started${work.label ? ', ' + work.label : ''}: ${spoken(work.total)}`
        : `Rest started: ${spoken(timer.total)}`

  return <>
    <div role="status" aria-live="polite" style={SR}>{say}</div>
    {work && (
      <div id="timer" className="working" role="group" aria-label="Timed set">
        <div className="t" role="timer" aria-label="Time left in this set">{clock(work.left)}</div>
        <div className="grow">
          {work.label && <div className="lbl">{work.label}</div>}
          <div className="bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>
        </div>
        <Button size="sm" onClick={stopWork}>Cancel</Button>
        <Button size="sm" variant="primary" icon="check" onClick={finishWorkEarly}>Done</Button>
      </div>
    )}
    {/* Three controls plus the clock don't fit one line on a phone — at 360px the bar is left
        with about 30px and stops saying anything. So the rest variant stacks: clock and bar
        read at a glance, controls get their own row. −15 and +15 sit together in number-line
        order; Skip is pushed to the far edge, away from the button you tap to buy more time. */}
    {!work && timer && (
      <div id="timer" className="rest" role="group" aria-label="Rest timer">
        <div className="head">
          <div className="t" role="timer" aria-label="Rest left">{clock(timer.left)}</div>
          <div className="bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></div>
        </div>
        <div className="acts">
          <Button size="sm" icon="minus" aria-label="15 seconds less on this rest" onClick={() => addRest(-15)}>15s</Button>
          <Button size="sm" icon="plus" aria-label="15 seconds more on this rest" onClick={() => addRest(15)}>15s</Button>
          <Button size="sm" variant="primary" className="skip" aria-label="Skip the rest" onClick={stopRest}>Skip</Button>
        </div>
      </div>
    )}
  </>
}
