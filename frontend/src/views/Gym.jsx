import Header from '../components/Header.jsx'
import Placeholder from '../components/Placeholder.jsx'
import Library from './Library.jsx'

// Placeholder: the Gym view agent replaces this file. The library is already embedded so
// the tutorials are reachable and the exercise dataset stays in this lazily loaded chunk.
export default function Gym() {
  return <>
    <Header title="Gym" />
    <Placeholder />
    <h4 className="sec">Exercise library</h4>
    <Library header={false} />
  </>
}
