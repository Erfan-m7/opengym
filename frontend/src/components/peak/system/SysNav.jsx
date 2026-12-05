// The switcher between the System pages: Overview · Simulate · Him · Areas (legacy sysNav / youNav).
import { Segmented } from '../../ui.jsx'
import { sysNav } from '../../../peak/system.js'
import { go } from '../../../lib/nav.js'
import '../../../styles/system.css'

// cur: the legacy view id of the page it sits on ('system' | 'simulate' | 'character' | 'areas').
export default function SysNav({ cur }) {
  return (
    <nav className="sy-nav" aria-label="System">
      <Segmented
        options={sysNav(cur).map(x => ({ value: x.v, label: x.t }))}
        value={cur}
        onChange={v => { if (v !== cur) go(v) }}
      />
    </nav>
  )
}
