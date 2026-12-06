// A row of chips that switches between the pages of a section (System's pages, the Mentor's pages).
// It scrolls sideways when the chips do not fit, and brings the current chip into view.
//
// items = [{id, v, t, on}] from sysNavModel() / mentorNavModel(); v is a view id in ROUTES.
// cur   = the view id of the page it sits on: the chip that links to that very page is
//         aria-current="page", a chip that is current for a page beneath it (Know on Claims) "true".
import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../lib/nav.js'
import '../../styles/mentor.css'

export default function ChipNav({ items, cur, label, className = '' }) {
  const row = useRef(null)
  const on = items.find(x => x.on)
  const onId = on ? on.id : ''
  const order = items.map(x => x.id).join(' ')

  // Centre the current chip in the row. Only the row scrolls: the page stays where it is.
  useLayoutEffect(() => {
    const r = row.current, el = r && r.querySelector('[aria-current]')
    if (el) r.scrollLeft = el.offsetLeft - (r.clientWidth - el.offsetWidth) / 2
  }, [onId, order])

  return (
    <nav className={'mn-nav ' + className} aria-label={label}>
      <div className="chips" ref={row}>
        {items.map(x => (
          <Link key={x.id} className="chip nocap" to={ROUTES[x.v]} aria-current={x.on ? (x.v === cur ? 'page' : 'true') : undefined}>{x.t}</Link>
        ))}
      </div>
    </nav>
  )
}
