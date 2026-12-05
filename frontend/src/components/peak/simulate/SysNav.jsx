// The sub-navigation of the System pages: Overview · Simulate · Him · Areas.
import { Segmented } from '../../ui.jsx'
import { sysNav } from '../../../peak/system.js'
import { nav, ROUTES } from '../../../lib/nav.js'

// cur: the legacy view id of the page this sits on ('system' | 'simulate' | 'character' | 'areas').
export default function SysNav({ cur }) {
  const items = sysNav(cur)
  return (
    <nav className="sm-nav" aria-label="System pages">
      <Segmented
        options={items.map(x => ({ value: x.v, label: x.t }))}
        value={cur}
        onChange={v => { if (v !== cur) nav(ROUTES[v]) }}
      />
    </nav>
  )
}
