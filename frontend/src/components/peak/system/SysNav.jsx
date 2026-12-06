// The switcher between System's pages: Overview · Gym · Areas · Simulate · Him · Know.
// Which pages it shows, and in what order, is data (state.layout.nav, peak/engine/layout.js).
import ChipNav from '../ChipNav.jsx'
import { sysNavModel } from '../../../peak/engine/layout.js'

// cur: the view id of the page it sits on
// ('system' | 'gym' | 'areas' | 'simulate' | 'character' | 'protocol' | 'verdicts').
export default function SysNav({ cur }) {
  return <ChipNav items={sysNavModel(cur)} cur={cur} label="System" />
}
