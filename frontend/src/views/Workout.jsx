import Header from '../components/Header.jsx'
import Placeholder from '../components/Placeholder.jsx'

// Placeholder: the Workout agent replaces this file with the guided workout.
export default function Workout() {
  return <>
    <Header title="Workout" back="/gym" backLabel="Gym" />
    <Placeholder />
  </>
}
