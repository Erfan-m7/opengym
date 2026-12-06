// "Arrange this page": the button at the bottom of Today and of the System overview, and the sheet
// it opens. The sheet lists the page's cards with move up / move down and a shown switch, so the
// person can do by hand what the Mentor can propose. Every row and action comes from
// peak/engine/layout.js (arrangeModel, actLayoutMove, actLayoutHide, actLayoutReset).
import { Fragment, useState } from 'react'
import Icon from '../../Icon.jsx'
import { Button, Switch } from '../../ui.jsx'
import { useUI } from '../../../store/useUI.js'
import { usePeak } from '../../../peak/store.js'
import { arrangeModel, actLayoutMove, actLayoutHide, actLayoutReset } from '../../../peak/engine/layout.js'
import '../../../styles/mentor.css'

// After a move the row is somewhere else: keep the keyboard on the button that was pressed, or on
// its neighbour when that one has just reached the end of the list.
const refocus = (id, dir) => requestAnimationFrame(() => {
  const pick = d => document.querySelector(`.mn-row[data-id="${id}"] button[data-dir="${d}"]:not(:disabled)`)
  const el = pick(dir) || pick(-dir)
  if (el) el.focus()
})

function ArrangeSheet({ lists, close }) {
  usePeak()
  const [say, setSay] = useState('')
  const models = lists.map(arrangeModel)
  const move = (m, r, dir) => {
    actLayoutMove(m.list, r.id, dir)
    setSay(`${r.t} moved ${dir < 0 ? 'up' : 'down'}`)
    refocus(r.id, dir)
  }
  const show = (r, on) => {
    actLayoutHide(r.id, !on)
    setSay(`${r.t} ${on ? 'shown' : 'hidden'}`)
  }
  const reset = () => {
    actLayoutReset()
    setSay('Back to the usual order')
  }
  return (
    <>
      <h3>Arrange this page</h3>
      <p className="mn-arrn">Move a card up or down, or switch it off. Your mentor can suggest an order too.</p>
      <div role="status" aria-live="polite" className="mn-sr">{say}</div>
      {models.map(m => (
        <Fragment key={m.list}>
          {models.length > 1 && <h4 className="mn-arrl">{m.title}</h4>}
          <ul className="sect-b mn-list" aria-label={m.title}>
            {m.rows.map(r => (
              <li key={r.id} className={'mn-row' + (r.hidden ? ' off' : '')} data-id={r.id}>
                <span className="mn-rowt">
                  <span>{r.t}</span>
                  {r.locked ? <small>Always shown</small> : r.hidden && <small>Hidden</small>}
                </span>
                <button type="button" className="iconbtn" data-dir="-1" aria-label={`Move ${r.t} up`} disabled={!r.canUp} onClick={() => move(m, r, -1)}>
                  <Icon name="arrowUp" />
                </button>
                <button type="button" className="iconbtn" data-dir="1" aria-label={`Move ${r.t} down`} disabled={!r.canDown} onClick={() => move(m, r, 1)}>
                  <Icon name="arrowDown" />
                </button>
                <label className="mn-sw">
                  <span className="mn-sr">Show {r.t}</span>
                  <Switch checked={!r.hidden} disabled={r.locked} onChange={on => show(r, on)} />
                </label>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      <div className="mn-arrf">
        <Button disabled={!models.some(m => m.changed)} onClick={reset}>Reset</Button>
        <Button variant="primary" onClick={close}>Done</Button>
      </div>
    </>
  )
}

/** Open the sheet from anywhere (the Layout rows of the Mentor's plan). */
export function openArrange(lists) {
  return useUI.getState().openSheet(close => <ArrangeSheet lists={lists} close={close} />)
}

/** lists: which lists the sheet arranges, e.g. ['today'] or ['system', 'nav']. */
export default function Arrange({ lists }) {
  const openSheet = useUI(s => s.openSheet)
  return (
    <div className="mn-arr">
      <Button variant="plain" size="sm" icon="list" onClick={() => openSheet(close => <ArrangeSheet lists={lists} close={close} />)}>Arrange this page</Button>
    </div>
  )
}
