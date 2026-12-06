import { Segmented } from '../../ui.jsx'
import { knowNav } from '../../../peak/core.js'
import { go } from '../../../lib/nav.js'
import '../../../styles/agents.css'

// The Protocol / Claims switch at the top of both Know pages.
// cur is the legacy view id of the page it sits on: 'protocol' | 'verdicts'.
export default function KnowNav({ cur }) {
  const items = knowNav(cur)
  const on = items.find(x => x.on)
  return (
    <nav className="ag-nav" aria-label="Know">
      <Segmented
        options={items.map(x => ({ value: x.v, label: x.t }))}
        value={on ? on.v : cur}
        onChange={v => { if (!on || v !== on.v) go(v) }}
      />
    </nav>
  )
}
