// Week (legacy vWeek): the scorecard for the last seven days, next week's plan (prefilled, one tap
// to confirm), the one experiment, the Sunday review, and the set-once extras.
import Header from '../components/Header.jsx'
import { Row, Section, Switch } from '../components/ui.jsx'
import { Ring } from '../components/peak/Vis.jsx'
import { useArrive } from '../components/peak/Shared.jsx'
import Setup from '../components/peak/Setup.jsx'
import ReviewCard from '../components/peak/ReviewCard.jsx'
import ExpCard from '../components/peak/ExpCard.jsx'
import CalRow from '../components/peak/CalRow.jsx'
import Scorecard from '../components/peak/week/Scorecard.jsx'
import { WeekPlan, Proposals } from '../components/peak/week/WeekPlan.jsx'
import MentorNav from '../components/peak/mentor/MentorNav.jsx'
import KpiWeek from '../components/peak/mentor/KpiWeek.jsx'
import { usePeak } from '../peak/store.js'
import { vWeekModel, actMoney } from '../peak/week.js'
import '../styles/week.css'

export default function Week() {
  usePeak()
  useArrive()
  const m = vWeekModel()
  if (!m.setup) return <Setup />

  return <>
    <Header title={m.head.title} subtitle={m.head.sub}>
      <span className="wk-score" role="img" aria-label={m.head.aria}>
        <Ring p={m.head.ring.p} c={m.head.ring.c} size={56}>
          <b>{m.head.c}</b><small>/{m.head.t}</small>
        </Ring>
      </span>
    </Header>
    <MentorNav cur="week" />

    {/* with a plan running: the tracked lead measures for the week, above the scorecard */}
    <KpiWeek />

    {/* two columns from 1000px up, one below; either way the reading order is the page order */}
    <div className="cols">
      <Section title="Scorecard">
        <Scorecard grid={m.grid} />
      </Section>
      <div>
        <WeekPlan plan={m.plan} />
        <Proposals items={m.props} />
      </div>
    </div>

    <div className="cols">
      <div>
        <ExpCard k={m.k} />
        {m.review.show
          ? <div className="wk-review"><ReviewCard n={m.n} /></div>
          : <p className="pk-tiny wk-rvnext">{m.reviewNext}</p>}
      </div>
      <Section title="More for your week" className="wk-rows">
        <CalRow />
        <Row icon="clipboard" iconTint="var(--green)" title="Money check" subtitle={m.money.text}>
          <label className="wk-sw">
            <span className="wk-sr">Money check</span>
            <Switch checked={m.money.on} onChange={actMoney} />
          </label>
        </Row>
      </Section>
    </div>
  </>
}
