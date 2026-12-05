// Simulate: the quick what-if model on his own numbers, and the AI twin (legacy vSim).
import Header from '../components/Header.jsx'
import Setup from '../components/peak/Setup.jsx'
import { TwinSection } from '../components/peak/Twin.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import QuickModel from '../components/peak/simulate/QuickModel.jsx'
import SysNav from '../components/peak/simulate/SysNav.jsx'
import { usePeak } from '../peak/store.js'
import { vSimModel } from '../peak/sim.js'
import '../styles/simulate.css'

export default function Simulate() {
  const state = usePeak()
  useArrive()
  const m = vSimModel()
  if (!state.setup || !m) return <Setup />
  return (
    <>
      <Header title="Simulate" subtitle="What-if, from your own numbers." />
      <SysNav cur="simulate" />
      <div className="cols sm-cols">
        <div><QuickModel m={m} /></div>
        <div><TwinSection /></div>
      </div>
    </>
  )
}
