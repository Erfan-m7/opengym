// The weekly review (legacy reviewCard): a folded row with one ring per area until it is opened,
// then last week's rings, the one change suggested and what to do about it.
// Every button also closes the review for the week (actReviewed).
import { useEffect, useRef } from 'react'
import Icon from '../Icon.jsx'
import { Button } from '../ui.jsx'
import { Ring } from './Vis.jsx'
import { runAct } from './Shared.jsx'
import { usePeak, nums, reviewCardModel } from '../../peak/core.js'
import { actReviewed, actRvopen } from '../../peak/week.js'
import { actAreaOn } from '../../peak/lib.js'
import '../../styles/today.css'

export default function ReviewCard({ n }) {
  usePeak()
  const m = reviewCardModel(n || nums())
  const head = useRef(null)
  const opened = useRef(false)
  // opening moves focus to the review's heading, as the prototype did
  useEffect(() => {
    if (opened.current && m.open && head.current) head.current.focus({preventScroll: true})
    opened.current = false
  })
  if (!m.show) return null

  if (!m.open) {
    return (
      <button type="button" className="card td-rvrow" aria-expanded="false" onClick={() => { opened.current = true; actRvopen() }}>
        <span className="td-rvr">
          {m.rows.map(r => <Ring key={r.a.id} p={r.p} c={r.c} size={32}><Icon name={r.a.id} /></Ring>)}
        </span>
        <span className="td-rvt">
          <b>Review your week</b>
          <span className="pk-tiny">{m.summary}</span>
        </span>
        <Icon name="chevronRight" className="pk-chev" />
      </button>
    )
  }

  return (
    <section className="card td-review" aria-label="Weekly review">
      <h2 ref={head} tabIndex={-1}>{m.title}</h2>
      <div className="td-rv">
        {m.rows.map(r => (
          <div className="td-rvi" key={r.a.id}>
            <Ring p={r.p} c={r.c} size={48}><b>{r.txt}</b></Ring>
            <span className="td-rvn">{r.a.t}</span>
          </div>
        ))}
      </div>
      {m.top && (
        <div className="td-rvnext">
          <span className="pk-ibadge"><Icon name={m.icon} /></span>
          <div className="pk-ib">
            <span className="pk-tiny">Next week</span>
            <b>{m.top.title}</b>
          </div>
        </div>
      )}
      <div className="td-rvacts">
        {m.planId && (
          <Button variant="tinted" size="sm" onClick={() => { actReviewed(true); runAct({act: 'plan', id: m.planId}) }}>{m.planLabel}</Button>
        )}
        {m.next && (
          <Button variant="primary" size="sm" onClick={() => { actReviewed(true); actAreaOn(m.next.id) }}>Add {m.next.t}</Button>
        )}
        <Button variant="tinted" size="sm" onClick={() => actReviewed()}>Keep my plans</Button>
      </div>
    </section>
  )
}
