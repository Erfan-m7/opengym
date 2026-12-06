// Today: the page that runs the day (legacy vToday / vRun). Before setup it is the setup form;
// with another day picked it is that day's log; otherwise the live day as a timeline.
import { Fragment, useEffect, useState } from 'react'
import Header from '../components/Header.jsx'
import { Button, Row } from '../components/ui.jsx'
import { Ring } from '../components/peak/Vis.jsx'
import { InsRow, useArrive } from '../components/peak/Shared.jsx'
import Setup from '../components/peak/Setup.jsx'
import WaterStrip from '../components/peak/WaterStrip.jsx'
import TargetList from '../components/peak/TargetList.jsx'
import Timeline from '../components/peak/today/Timeline.jsx'
import TargetsCard from '../components/peak/today/TargetsCard.jsx'
import KpiCard from '../components/peak/today/KpiCard.jsx'
import AdjCard from '../components/peak/today/AdjCard.jsx'
import CloseDay from '../components/peak/today/CloseDay.jsx'
import PastDay from '../components/peak/today/PastDay.jsx'
import Arrange from '../components/peak/mentor/Arrange.jsx'
import { usePeak, ui, touch, key, nums } from '../peak/core.js'
import { vRunModel, runKey } from '../peak/run.js'
import { todayModules, adjJoined } from '../peak/engine/layout.js'
import { go } from '../lib/nav.js'
import '../styles/today.css'

const typing = () => {
  const a = document.activeElement
  return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)
}

/* The live day. */
function RunDay({ n, today }) {
  const [modeWhy, setModeWhy] = useState(false)
  const m = vRunModel(n, today)
  const h = m.head, k = m.k

  const sub = (
    <span className="td-sub">
      <span className="tag nocap">Week {h.weekNo}</span>
      {h.mode ? (
        <>
          <span>{h.dayKind}</span>
          <button type="button" className={'pk-pill td-mode ' + h.mode.c} aria-expanded={modeWhy} onClick={() => setModeWhy(!modeWhy)}>{h.mode.t}</button>
          {/* with the mode chip the line is full, so what is still due takes its own */}
          {h.due && <span className="td-due">{h.due}</span>}
        </>
      ) : (
        <span className="td-nw">{h.dayKind}{h.due && ' · ' + h.due}</span>
      )}
    </span>
  )
  // The cards of the live day, by module id. Which ones show, and in what order, is data
  // (state.layout.today, peak/engine/layout.js); a card with nothing to show renders nothing.
  const ids = todayModules({ evening: m.evening })
  const joined = adjJoined(ids)   // "For today" is one card while its two halves are neighbours
  const CARDS = {
    timeline: () => <Timeline tl={m.timeline} k={k} />,
    kpi: () => <KpiCard k={k} />,
    targets: () => <TargetsCard n={n} k={k} />,
    water: () => m.water && <WaterStrip k={k} />,
    session: () => m.session && (
      <section className="sect" aria-labelledby="td-session-h">
        <h2 className="sect-t" id="td-session-h">{m.session.title}</h2>
        <div className="card td-session">
          <TargetList k={k} />
          <Button variant="tinted" size="sm" icon="play" className="td-guided" onClick={() => go('workout')}>Start guided workout</Button>
        </div>
      </section>
    ),
    adjust: () => <AdjCard adj={m.adj} part={joined ? 'all' : 'adjust'} />,
    insights: () => !joined && <AdjCard adj={m.adj} part="insights" />,
    close: () => <CloseDay close={m.close} k={k} n={n} today={today} />,
    review: () => m.review && (
      <div className="sect">
        <div className="sect-b">
          <Row icon="week" title="Review your week" subtitle="Five minutes. It sets up next week." accessory="chevron" onClick={() => go('week')} />
        </div>
      </div>
    ),
  }
  const card = id => <Fragment key={id}>{CARDS[id]()}</Fragment>

  return (
    <>
      <Header title={h.title} subtitle={sub}>
        <span className="td-score" role="img" aria-label={h.aria}>
          <Ring p={h.ring.p} c={h.ring.c} size={56}><b>{h.done}<small>/{h.total}</small></b></Ring>
        </span>
      </Header>
      {modeWhy && m.modeWhy && <p className="td-modewhy">{m.modeWhy}</p>}
      {m.alert && <section className="card td-alert" role="alert"><InsRow x={m.alert} /></section>}

      {/* the timeline is always first: on a wide screen it is the left column, the rest the right */}
      <div className="cols td-cols">
        <div>{ids.slice(0, 1).map(card)}</div>
        <div>{ids.slice(1).map(card)}</div>
      </div>
      <Arrange lists={['today']} />
    </>
  )
}

export default function Today() {
  const state = usePeak()
  useArrive()

  // the page follows the clock: once a minute, and when the tab comes back, unless something is being typed or read
  useEffect(() => {
    const tick = setInterval(() => {
      if (!ui.pf && !ui.parsing && !typing() && !document.querySelector('details.pk-why[open]')) touch()
    }, 60000)
    const back = () => {
      if (document.hidden) return
      const a = document.activeElement
      if (!(a && a.closest('form'))) {
        const t = key(new Date())
        if (ui.day !== t) ui.day = t
      }
      if (!typing()) touch()
    }
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])

  if (!state.setup) return <Setup />
  const n = nums(), today = key(new Date())
  if (ui.day === today || ui.day === runKey()) return <RunDay n={n} today={today} />
  return <PastDay n={n} />
}
