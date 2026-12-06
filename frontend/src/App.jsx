import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { usePeak, ui } from './peak/store.js'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { ACCENTS } from './lib/format.js'
import { setNav, routeId, ROUTES, REDIRECTS } from './lib/nav.js'
import { resetAI } from './lib/ai.js'
import { useWakeLock } from './lib/wakelock.js'
import { twinInit } from './peak/twin.js'
import { initLlm, initVoice } from './peak/log.js'
import Icon from './components/Icon.jsx'
import TabBar from './components/TabBar.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Modals from './components/Modals.jsx'
import Toast from './components/Toast.jsx'
import RestTimer from './components/RestTimer.jsx'
import Login from './views/Login.jsx'
import Today from './views/Today.jsx'
import Mentor from './views/Mentor.jsx'
import Week from './views/Week.jsx'
import System from './views/System.jsx'
import Simulate from './views/Simulate.jsx'
import Character from './views/Character.jsx'
import Areas from './views/Areas.jsx'
import Area from './views/Area.jsx'
import Playbook from './views/Playbook.jsx'
import Protocol from './views/Protocol.jsx'
import Claims from './views/Claims.jsx'
import Settings from './views/Settings.jsx'

// The Gym views carry the exercise dataset (888 KB); they load on first visit, as one chunk.
const gymChunk = () => import('./views/gym-chunk.js')
const Gym = lazy(() => gymChunk().then(m => ({ default: m.Gym })))
const Workout = lazy(() => gymChunk().then(m => ({ default: m.Workout })))

// The intake (the Mentor's profile page) is long and used a handful of times: it loads when opened.
const MentorProfile = lazy(() => import('./views/MentorProfile.jsx'))

let voiceAsked = false  // StrictMode runs effects twice in dev; one dictation object is enough

bindUI(useUI)   // lets the shared controls open sheets without importing the store at module scope

function applyPrefs(theme, accent) {
  const de = document.documentElement
  de.dataset.theme = theme === 'light' ? 'light' : 'dark'
  de.dataset.accent = ACCENTS[accent] ? accent : 'lime'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = de.dataset.theme === 'light' ? '#f2f2f7' : '#000000'
}

const Splash = () => (
  <div style={{ paddingTop: '44vh', display: 'flex', justifyContent: 'center', fontSize: 34, color: 'var(--label-3)' }}>
    <Icon name="dumbbell" />
  </div>
)

function Shell() {
  const navigate = useNavigate()
  const loc = useLocation()
  const state = usePeak()
  const { user, ready } = useStore()
  const isGuest = useStore(s => s.isGuest())
  const prefs = state.prefs || {}

  // The engine reads ui.route while views render, so it is set during render, not after it.
  ui.route = routeId(loc.pathname)

  useEffect(() => { setNav(navigate) }, [navigate])
  useEffect(() => { applyPrefs(prefs.theme, prefs.accent) }, [prefs.theme, prefs.accent])
  useEffect(() => { document.documentElement.lang = 'en' }, [])
  // every tab/route change starts at the top of the page
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  // Claude is only there for a signed-in profile on a server with a key, so the engine's
  // cached answer has to be asked again whenever who is signed in changes.
  const uid = user ? user.id : ''
  useEffect(() => {
    if (!ready) return
    resetAI()
    twinInit()
    initLlm()
  }, [ready, uid])
  useEffect(() => { if (!voiceAsked) { voiceAsked = true; initVoice() } }, [])
  // the screen stays awake for the whole guided workout, whatever tab is showing
  useWakeLock(!!(state.gym && state.gym.active))

  const authed = user || isGuest
  if (!ready && !authed) return <div id="app"><Splash /></div>

  return (
    <>
      {/* keyed on the route: a view that throws is contained, and switching tabs
          re-mounts the boundary, so the tab bar is always a way out */}
      <main id="app" className="vfade" key={loc.pathname}>
        <ErrorBoundary>
          {!authed ? <Login /> : (
            <Suspense fallback={<Splash />}>
              <Routes>
                {/* three tabs: Today, Mentor (plan, profile, week) and System (overview, gym, areas,
                    simulate, him, know); the paths are in lib/nav.js */}
                <Route path={ROUTES.today} element={<Today />} />
                <Route path={ROUTES.mentor} element={<Mentor />} />
                <Route path={ROUTES.profile} element={<MentorProfile />} />
                <Route path={ROUTES.week} element={<Week />} />
                <Route path={ROUTES.system} element={<System />} />
                <Route path={ROUTES.gym} element={<Gym />} />
                <Route path={ROUTES.workout} element={<Workout />} />
                <Route path={ROUTES.areas} element={<Areas />} />
                <Route path={ROUTES.playbook} element={<Playbook />} />
                <Route path={ROUTES.simulate} element={<Simulate />} />
                <Route path={ROUTES.character} element={<Character />} />
                <Route path="/area/:id" element={<Area />} />
                <Route path={ROUTES.protocol} element={<Protocol />} />
                <Route path={ROUTES.verdicts} element={<Claims />} />
                <Route path={ROUTES.settings} element={<Settings />} />
                {/* where these pages lived before the three tabs */}
                {Object.entries(REDIRECTS).map(([from, to]) => (
                  <Route key={from} path={from} element={<Navigate to={to} replace />} />
                ))}
                <Route path="*" element={<Navigate to={ROUTES.today} replace />} />
              </Routes>
            </Suspense>
          )}
        </ErrorBoundary>
      </main>
      <TabBar />
      <RestTimer />
      <Modals />
      <Toast />
    </>
  )
}

export default function App() {
  const boot = useStore(s => s.boot)
  useEffect(() => { boot() }, [boot])
  return <HashRouter><Shell /></HashRouter>
}
