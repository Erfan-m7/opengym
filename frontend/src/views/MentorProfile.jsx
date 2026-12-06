// The Mentor's profile page (placeholder): the intake and the editable profile are built next.
import Header from '../components/Header.jsx'
import MentorNav from '../components/peak/mentor/MentorNav.jsx'
import { usePeak } from '../peak/store.js'
import '../styles/mentor.css'

export default function MentorProfile() {
  usePeak()
  return (
    <>
      <Header title="Profile" subtitle="Who you are and what you want." />
      <MentorNav cur="profile" />
      <p className="card mn-soon">Your mentor is being set up.</p>
    </>
  )
}
