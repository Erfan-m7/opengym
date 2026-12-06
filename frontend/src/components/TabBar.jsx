import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { usePeak } from '../peak/store.js'
import Icon from './Icon.jsx'

/** Which tab a path belongs to: area pages sit under System, Settings under none. */
export function tabOf(pathname) {
  const p = pathname || ''
  if (p === '/today') return 'today'
  if (p === '/week') return 'week'
  if (p === '/gym' || p.startsWith('/gym/')) return 'gym'
  if (p === '/system' || p.startsWith('/system/') || p.startsWith('/area/')) return 'system'
  if (p === '/know' || p.startsWith('/know/')) return 'know'
  return null
}

export default function TabBar() {
  const navigate = useNavigate()
  const loc = useLocation()
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  const state = usePeak()
  if (!user && !isGuest) return null
  const cur = tabOf(loc.pathname)
  // A guided workout in progress (state.gym.active) turns the Gym tab into "Resume".
  const running = !!(state.gym && state.gym.active)

  const Tab = ({ k, icon, label, to = '/' + k, className = '' }) => (
    <button className={(cur === k ? 'on ' : '') + className} aria-current={cur === k ? 'page' : undefined} onClick={() => navigate(to)}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  )

  return (
    <nav id="tabbar" aria-label="Sections">
      <Tab k="today" icon="checkCircle" label="Today" />
      <Tab k="week" icon="calendar" label="Week" />
      <Tab k="system" icon="network" label="System" />
      {running
        ? <Tab k="gym" icon="play" label="Resume" to="/gym/workout" className="rec" />
        : <Tab k="gym" icon="dumbbell" label="Gym" />}
      <Tab k="know" icon="book" label="Know" />
    </nav>
  )
}
