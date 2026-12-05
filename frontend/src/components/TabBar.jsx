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
  // A guided workout in progress (state.gym.active) turns the centre button into "Resume".
  const running = !!(state.gym && state.gym.active)

  const Tab = ({ k, icon, label }) => (
    <button className={cur === k ? 'on' : ''} aria-current={cur === k ? 'page' : undefined} onClick={() => navigate('/' + k)}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  )

  return (
    <nav id="tabbar" aria-label="Sections">
      <Tab k="today" icon="checkCircle" label="Today" />
      <Tab k="week" icon="calendar" label="Week" />
      <button className={'start' + (cur === 'gym' ? ' on' : '') + (running ? ' rec' : '')} aria-current={cur === 'gym' ? 'page' : undefined}
        onClick={() => navigate(running ? '/gym/workout' : '/gym')}>
        <span className="cir"><Icon name={running ? 'play' : 'dumbbell'} /></span>
        <span>{running ? 'Resume' : 'Gym'}</span>
      </button>
      <Tab k="system" icon="network" label="System" />
      <Tab k="know" icon="book" label="Know" />
    </nav>
  )
}
