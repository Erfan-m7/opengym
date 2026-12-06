import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { usePeak } from '../peak/store.js'
import { ROUTES, tabOf, onWorkout } from '../lib/nav.js'
import Icon from './Icon.jsx'

// visually hidden, still read out
const SR = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

const TABS = [
  { k: 'today', icon: 'checkCircle', label: 'Today' },
  { k: 'mentor', icon: 'sparkles', label: 'Mentor' },
  { k: 'system', icon: 'network', label: 'System' },
]

// Three equal tabs: Today · Mentor · System (which tab a path belongs to: tabOf in lib/nav.js).
//
// A guided workout in progress (state.gym.active) adds an orange "Resume" pill at the end of the
// bar on every page but the workout itself. It lives inside the bar, so it never covers the page.
// A polite live region, mounted from the start so it exists before its text changes, says so
// when the pill appears.
export default function TabBar() {
  const navigate = useNavigate()
  const loc = useLocation()
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  const state = usePeak()
  if (!user && !isGuest) return null
  const cur = tabOf(loc.pathname)
  const resume = !!(state.gym && state.gym.active) && !onWorkout(loc.pathname)

  return (
    <>
      <nav id="tabbar" aria-label="Sections">
        {TABS.map(t => (
          <button key={t.k} type="button" className={cur === t.k ? 'on' : ''} aria-current={cur === t.k ? 'page' : undefined} onClick={() => navigate(ROUTES[t.k])}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </button>
        ))}
        {resume && (
          <button type="button" className="resume" aria-label="Resume workout" onClick={() => navigate(ROUTES.workout)}>
            <Icon name="play" /><span>Resume</span>
          </button>
        )}
      </nav>
      <div role="status" aria-live="polite" style={SR}>{resume ? 'Workout in progress. Resume workout is in the tab bar.' : ''}</div>
    </>
  )
}
