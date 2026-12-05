import { Navigate, useParams } from 'react-router-dom'
import Header from '../components/Header.jsx'
import Placeholder from '../components/Placeholder.jsx'

const AREAS = {
  sleep: 'Sleep', train: 'Training', fuel: 'Food', focus: 'Focus and energy',
  mood: 'Mood and stress', people: 'People', limits: 'Alcohol and vices', looks: 'Skin and looks',
}

// Placeholder: the System view agent replaces this file (titles come from the engine's AREA then).
export default function Area() {
  const { id } = useParams()
  if (!Object.hasOwn(AREAS, id)) return <Navigate to="/system/areas" replace />
  return <>
    <Header title={AREAS[id]} back="/system/areas" backLabel="Areas" />
    <Placeholder />
  </>
}
