// Mentor home (placeholder): the plan, open proposals and the ask box are built next.
import Header from '../components/Header.jsx'
import MentorNav from '../components/peak/mentor/MentorNav.jsx'
import { usePeak } from '../peak/store.js'
import '../styles/mentor.css'

export default function Mentor() {
  usePeak()
  return (
    <>
      <Header title="Mentor" subtitle="One profile, one plan." />
      <MentorNav cur="mentor" />
      <p className="card mn-soon">Your mentor is being set up.</p>
    </>
  )
}
