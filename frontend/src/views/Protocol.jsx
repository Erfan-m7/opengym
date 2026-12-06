import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header.jsx'
import { Button, Section } from '../components/ui.jsx'
import { InsRow } from '../components/peak/Shared.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import KnowNav from '../components/peak/agents/KnowNav.jsx'
import { Acc, Pts } from '../components/peak/agents/Acc.jsx'
import { usePeak } from '../peak/store.js'
import { vProtocolModel, actAreaOn } from '../peak/lib.js'
import { areaPath, ROUTES } from '../lib/nav.js'
import '../styles/agents.css'

// The protocol: the ranked habits, what sits outside the ranking, what to stop buying, more areas.
export default function Protocol() {
  usePeak()
  const m = vProtocolModel()

  // arriving with a habit already open (actGoto): bring it into view once the shell has reset the scroll
  useEffect(() => {
    if (!m.open) return
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById('acc-' + m.open)
      if (el) el.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(raf)
    // only on arrival ([]): opening an item by hand must not move the page
  }, [])

  return (
    <>
      <Header title="The protocol" subtitle="Highest return first." />
      <SysNav cur="protocol" />
      <KnowNav cur="protocol" />
      <p className="ag-fine">
        The guide’s habits, with their evidence. <Link to={ROUTES.playbook}>The playbook</Link> prices the same habits and
        every other area’s, and says what to start first.
      </p>
      <div className="cols ag-know">
        <section className="sect" aria-label="Habits, highest return first">
          <div className="sect-b">
            {m.habits.map(h => (
              <Acc key={h.id} id={h.id} open={h.open} head={<><span className="ag-rk">{h.rank}</span><span className="t">{h.t}</span></>}>
                <p><b>Target:</b> {h.target}. {h.why}</p>
                <Pts items={h.pts} />
                {h.working ? (
                  <p className="ag-fine">Part of <Link to={areaPath(h.area.id)}>{h.area.t}</Link>, which you are working on.</p>
                ) : (
                  <div><Button variant="tinted" size="sm" className="ag-tap" onClick={() => actAreaOn(h.area.id)}>Work on {h.area.t}</Button></div>
                )}
              </Acc>
            ))}
          </div>
        </section>
        <div>
          <Section title="Outside the ranking">
            {m.outside.map((x, i) => <InsRow key={i} x={x} />)}
          </Section>
          <section className="sect">
            <h2 className="sect-t">Stop spending on</h2>
            <ul className="ag-stop">
              {m.stop.map(s => <li key={s} className="tag nocap">{s}</li>)}
            </ul>
          </section>
          <Section title="More areas">
            {m.areas.map(a => (
              <Acc key={a.id} id={a.id} open={a.open} plain head={<span className="t">{a.t}</span>}>
                <p className="muted">{a.lead}</p>
                <Pts items={a.pts} />
              </Acc>
            ))}
          </Section>
        </div>
      </div>
    </>
  )
}
