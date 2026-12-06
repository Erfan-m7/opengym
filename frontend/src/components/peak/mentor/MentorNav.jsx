// The switcher between the Mentor's pages: Plan · Week · Profile.
import ChipNav from '../ChipNav.jsx'
import { mentorNavModel } from '../../../peak/mentor/layout.js'

// cur: the view id of the page it sits on ('mentor' | 'week' | 'profile').
export default function MentorNav({ cur }) {
  return <ChipNav items={mentorNavModel(cur)} cur={cur} label="Mentor" />
}
