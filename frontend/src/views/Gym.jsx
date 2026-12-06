// Gym: today's session and the way into the guided workout, the program and the lift log, exercises
// recommended for the person's goal, the exercise library with its tutorials, and past sessions.
//
// Today holds everything the rest of the app links to (program, lifts, k-<slot>), so a link from an
// insight always lands on the tab the view opens with.
import { useState } from 'react'
import Header from '../components/Header.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import { StrengthChart } from '../components/peak/Vis.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import TargetList from '../components/peak/TargetList.jsx'
import ProgramCard, { PickRows } from '../components/peak/gym/ProgramCard.jsx'
import LiftLog from '../components/peak/gym/LiftLog.jsx'
import ForYou from '../components/peak/gym/ForYou.jsx'
import History from '../components/peak/gym/History.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import Library from './Library.jsx'
import { usePeak, key } from '../peak/core.js'
import { gymTodayModel } from '../peak/gym.js'
import { picksOf, gymPrefs } from '../peak/gymrec.js'
import { go } from '../lib/nav.js'
import { EXDB } from '../lib/exercises.js'
import '../styles/gym.css'

const TABS = [
  { value: 'today', label: 'Today' },
  { value: 'you', label: 'For you' },
  { value: 'library', label: 'Library' },
  { value: 'history', label: 'History' },
]

/* Today's session: the targets, what today's capacity asks of it, and the button into the workout. */
function TodayCard({ onForYou }) {
  const m = gymTodayModel()
  const picks = picksOf(m.session)
  return (
    <section className="card gy-today" aria-labelledby="gy-today-h">
      <div className="gy-th">
        <h2 className="gy-eye" id="gy-today-h">{m.eyebrow}</h2>
        {m.cap && <span className={'pk-pill ' + m.cap.c}>{m.cap.title}</span>}
      </div>
      {m.logged
        ? <p className="gy-done">{m.doneNote}</p>
        : <>
          <TargetList k={m.k} fold />
          {picks.length > 0 && <ul className="gy-tgts gy-mine"><PickRows session={m.session} title={m.title} /></ul>}
        </>}
      {m.restNote && <p className="small muted gy-rest">{m.restNote}</p>}
      {m.cap && <p className="small gy-cap"><b>{m.cap.do}</b> <span className="muted">{m.cap.why}</span></p>}
      <Button variant={m.logged && !m.active ? 'tinted' : 'primary'} icon="play" onClick={() => go('workout')}>{m.startLabel}</Button>
      {!gymPrefs().set && (
        <button type="button" className="gy-link gy-nudge" onClick={onForYou}>Get exercises picked for your goal</button>
      )}
    </section>
  )
}

export default function Gym() {
  usePeak()
  useArrive()
  const [tab, setTab] = useState('today')
  return <>
    <Header title="Gym" />
    <SysNav cur="gym" />
    <div className="gy-tabs"><Segmented options={TABS} value={tab} onChange={setTab} /></div>
    {tab === 'today' && (
      <div className="cols gy-cols">
        <div>
          <TodayCard onForYou={() => setTab('you')} />
          <ProgramCard />
        </div>
        <div>
          <LiftLog />
          <StrengthChart e={key(new Date())} />
        </div>
      </div>
    )}
    {tab === 'you' && <ForYou />}
    {tab === 'library' && <>
      <p className="small muted gy-libn">{EXDB.length.toLocaleString('en')} exercises, each with an animated demo and steps.</p>
      <Library header={false} />
    </>}
    {tab === 'history' && <History />}
  </>
}
