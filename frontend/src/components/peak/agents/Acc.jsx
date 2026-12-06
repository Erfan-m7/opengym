import Icon from '../../Icon.jsx'
import Rich from '../Rich.jsx'
import { actAcc } from '../../../peak/lib.js'

// One accordion item of the protocol. The engine keeps which id is open (one at a time);
// plain drops the rank column.
export function Acc({ id, open, plain, head, children }) {
  return (
    <div className={'ag-acc' + (plain ? ' plain' : '')} id={'acc-' + id}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={open ? 'accb-' + id : undefined} onClick={() => actAcc(id)}>
          {head}
          <Icon name="chevronDown" className="ag-chev" />
        </button>
      </h3>
      {open && <div className="ag-acc-b" id={'accb-' + id}>{children}</div>}
    </div>
  )
}

// The guide's points. Each is markup written in peak/data.js, so it goes through Rich.
export function Pts({ items }) {
  return <ul className="ag-pts">{items.map((p, i) => <Rich key={i} as="li" html={p} />)}</ul>
}
