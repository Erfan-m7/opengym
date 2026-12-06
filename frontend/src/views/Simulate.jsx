// Rehearsal: the engine's page. First the rehearsal of the draft (or, with a plan running, the
// same view of the live definition simulated today, with last week's drift); then the what-if
// tools on his own numbers: the quick model and the AI twin.
import Header from '../components/Header.jsx'
import Setup from '../components/peak/Setup.jsx'
import { TwinSection } from '../components/peak/Twin.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import QuickModel from '../components/peak/simulate/QuickModel.jsx'
import Rehearsal from '../components/peak/simulate/Rehearsal.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import { usePeak } from '../peak/store.js'
import { vSimModel } from '../peak/sim.js'
import { rehearsalModel, reviewModel } from '../peak/engine/index.js'
import '../styles/simulate.css'

export default function Simulate() {
  const state = usePeak()
  useArrive()
  const draft = rehearsalModel('draft'), live = draft ? null : rehearsalModel('live')
  const m = state.setup ? vSimModel() : null
  if (!draft && !live && !m) return <Setup />
  return (
    <>
      <Header title="Rehearsal" subtitle={draft ? 'Your plan, run forward before it runs you.' : live ? 'Your running plan, simulated from today.' : 'What-if, from your own numbers.'} />
      <SysNav cur="simulate" />
      {draft && <Rehearsal m={draft} />}
      {live && <Rehearsal m={live} review={reviewModel()} />}
      {m && (
        <>
          {(draft || live) && <h2 className="sm-part">What if</h2>}
          <div className="cols sm-cols">
            <div><QuickModel m={m} /></div>
            <div><TwinSection /></div>
          </div>
        </>
      )}
    </>
  )
}
