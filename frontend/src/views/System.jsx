// System overview (legacy vSystem): the whole picture from his own last 7 days.
// Every number and sentence comes from vSystemModel(); this file lays it out. Which sections
// show, and in what order, is data (state.layout.system, peak/mentor/layout.js).
import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/Header.jsx'
import Icon from '../components/Icon.jsx'
import { Button, TextField } from '../components/ui.jsx'
import Rich from '../components/peak/Rich.jsx'
import Setup from '../components/peak/Setup.jsx'
import { Facts } from '../components/peak/Vis.jsx'
import { GoalBar, useArrive } from '../components/peak/Shared.jsx'
import { LinkMap, LinkRows } from '../components/peak/Links.jsx'
import SysNav from '../components/peak/system/SysNav.jsx'
import Arrange from '../components/peak/mentor/Arrange.jsx'
import { Sec, DayBars, Radar, ScoreLine } from '../components/peak/system/Parts.jsx'
import { usePeak, hm } from '../peak/core.js'
import { vSystemModel, actSeasonEdit, actSeasonCancel, actSeason } from '../peak/system.js'
import { systemModules, halves } from '../peak/mentor/layout.js'
import { ROUTES, areaPath } from '../lib/nav.js'
import '../styles/system.css'

// score colour (sg good, sf fair, sl low) and experiment status → the shared status letters
const SCORE_C = { sg: 'w', sf: 'l', sl: 'l' }
const EXP_C = { running: 'p', worked: 'w', worse: 'a', nochange: 's', unclear: 's' }

const RHYTHM_LEGEND = [['e', 'Energy'], ['m', 'Mood'], ['s', 'Sleep']]

function ScoreCard({ score }) {
  const s = score.series
  return (
    <section className="card sy-score" aria-label="System summary">
      <div className="sy-score-t">
        <span className="pk-tiny">System score</span>
        <span className="pk-tiny">{score.deltaTxt}</span>
      </div>
      <div className="sy-score-v"><b className="num">{score.txt}</b><small>/100</small></div>
      {s.length > 1 && (
        <ScoreLine series={s} label={`System score over the last 14 days: ${s[0].v} then, ${s[s.length - 1].v} now`} />
      )}
    </section>
  )
}

function SeasonCard({ season }) {
  const submit = e => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    actSeason({ name: f.get('name'), p0: f.get('p0'), p1: f.get('p1'), p2: f.get('p2') })
  }
  return (
    <section className="card sy-season" aria-label="Current season">
      <span className="pk-tiny">Current season</span>
      {season.editing ? (
        <form className="sy-form" onSubmit={submit}>
          <TextField id="sn" name="name" maxLength={40} defaultValue={season.form.name} aria-label="Season name" autoFocus />
          {season.form.prio.map((p, i) => (
            <TextField key={i} id={'sp' + i} name={'p' + i} maxLength={60} defaultValue={p}
              placeholder={'Priority ' + (i + 1)} aria-label={'Priority ' + (i + 1)} />
          ))}
          <div className="sy-acts">
            <Button variant="primary" size="sm" type="submit">Save</Button>
            <Button variant="ghost" size="sm" type="button" onClick={actSeasonCancel}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <b className="t-head">{season.name}</b>
          <span className="small muted">{season.span}</span>
          {season.prio.length > 0 && (
            <ol className="sy-prio">{season.prio.map((p, i) => <li key={i}>{p}</li>)}</ol>
          )}
          <div className="sy-acts">
            <Button variant="tinted" size="sm" type="button" onClick={actSeasonEdit}>{season.editLabel}</Button>
          </div>
        </>
      )}
    </section>
  )
}

function Domain({ d }) {
  const has = d.s !== null
  return (
    <Link className={'sy-dom' + (has ? '' : ' na')} to={areaPath(d.area)}>
      <span className="pk-tiny">{d.t}</span>
      {has ? (
        <>
          <span className="sy-dv">
            <b className="num">{d.s}</b><small>/100</small>
            <span className={'pk-ts ' + SCORE_C[d.cls]}>{d.word}</span>
          </span>
          <GoalBar m={{ p: d.s / 100 }} st={{ c: SCORE_C[d.cls] }} />
          <span className="small muted">{d.m}</span>
        </>
      ) : (
        <span className="small muted">{d.m}</span>
      )}
    </Link>
  )
}

function Experiments({ exps }) {
  return (
    <Sec title="Experiments"
      note={exps.running ? '1 running' : <Link className="sy-more" to={ROUTES.week}>Start one<Icon name="arrow" /></Link>}>
      {exps.rows.length ? (
        <div className="sect-b">
          {exps.rows.map((x, i) => (
            <div className="sy-xr" key={x.id + i}>
              <div className="sy-xm">
                <b>{x.t}</b>
                <span className="small muted">{x.hyp}</span>
              </div>
              <div className="sy-xs">
                <span className={'pk-pill ' + EXP_C[x.status]}>{x.statusTxt}</span>
                <span className="small"><span className="muted">{x.metric}</span> <b className="num">{x.result}</b></span>
              </div>
            </div>
          ))}
          <p className="pk-tiny sy-xf">{exps.summary}</p>
        </div>
      ) : (
        <p className="pk-note">One change for 7 days, measured against your previous two weeks.</p>
      )}
    </Sec>
  )
}

function Since({ since }) {
  const row = r => (
    <tr key={r.t}>
      <th scope="row">{r.t}</th>
      <td className="muted">{r.a}</td>
      <td>{r.b}</td>
      <td className={r.up ? 'up' : r.down ? 'dn' : ''}>{r.d}</td>
    </tr>
  )
  return (
    <Sec title="Since you started" note="First 2 weeks vs last 2">
      <div className="card">
        <table className="sy-snt">
          <thead>
            <tr><th scope="col"><span className="sy-vh">Measure</span></th><th scope="col">Then</th><th scope="col">Now</th><th scope="col">Change</th></tr>
          </thead>
          <tbody>
            {since.rows.map(row)}
            {since.lifts.length > 0 && <tr className="sub"><th scope="colgroup" colSpan={4}>Estimated max</th></tr>}
            {since.lifts.map(row)}
          </tbody>
        </table>
        {since.kept.length > 0 && <p className="pk-tiny sy-kept">Kept from experiments: {since.kept.join(', ')}.</p>}
      </div>
    </Sec>
  )
}

export default function System() {
  usePeak()
  useArrive()
  const m = vSystemModel()
  if (!m) return <Setup />

  const rhythmLabel = 'Energy, mood and sleep for the last 7 days. ' + m.rhythm.map(r =>
    `${r.day}: energy ${r.energy ?? 'not logged'}, mood ${r.mood ?? 'not logged'}, sleep ${r.sleep ? hm(r.sleep) : 'not logged'}`).join('. ')

  // The sections, by module id; one that has nothing to show renders nothing.
  const SECTIONS = {
    score: () => <ScoreCard score={m.score} />,
    season: () => <SeasonCard season={m.season} />,
    map: () => (
      <Sec title="Human system" note="Last 7 days" className="sy-m-map">
        <div className={'card sy-map' + (m.map.model ? '' : ' empty')}>
          {m.map.model && <LinkMap L0={m.L0} model={m.map.model} />}
          <Rich as="p" className="pk-tiny sy-cap" html={m.map.cap} />
        </div>
      </Sec>
    ),
    domains: () => (
      <section className="sect sy-sec sy-m-domains" aria-label="Scores by area">
        <div className="sy-doms">{m.domains.map(d => <Domain key={d.id} d={d} />)}</div>
      </section>
    ),
    experiments: () => (
      <>
        {m.links.length > 0 && (
          <Sec title="Links in your data" note="Goes with, not causes">
            <div className="card"><LinkRows rows={m.links} /></div>
          </Sec>
        )}
        <Experiments exps={m.exps} />
      </>
    ),
    rhythm: () => (
      <Sec title="Energy rhythm" note="7 days">
        <div className="card">
          <DayBars tall label={rhythmLabel} legend={RHYTHM_LEGEND}
            cols={m.rhythm.map(r => ({ key: r.d, day: r.day, bars: [{ cls: 'e', pct: r.e }, { cls: 'm', pct: r.m }, { cls: 's', pct: r.s }] }))} />
        </div>
      </Sec>
    ),
    sleep: () => (
      <Sec title="Sleep" note="7 days">
        {m.sleep ? (
          <>
            <Facts trio items={[[m.sleep.avg, '', 'Average'], [m.sleep.bedtime, '', 'Typical bedtime'], [m.sleep.spread, '', 'Bedtime spread']]} />
            <div className="card">
              <DayBars
                label={'Hours slept, last 7 nights. ' + m.sleep.bars.map(b => `${b.day}: ${b.h ? hm(b.h) : 'not logged'}`).join('. ')}
                legend={[['', '7 hours or more'], ['lo', 'Under 7 hours']]}
                cols={m.sleep.bars.map(b => ({ key: b.d, day: b.day, bars: [{ cls: b.lo ? 'lo' : '', pct: b.pct }] }))} />
            </div>
          </>
        ) : (
          <p className="pk-note">Tick Wake up and In bed on Today to see your week of sleep.</p>
        )}
      </Sec>
    ),
    since: () => m.since && <Since since={m.since} />,
    momentum: () => (
      <Sec title="Momentum" note={m.momentum.label}>
        {m.momentum.spark ? (
          <div className="card">
            <ScoreLine series={m.momentum.series} h={130} axes
              label={`System score by week over ${m.momentum.label}: ${m.momentum.series.map(p => p.v).join(', ')}`} />
          </div>
        ) : (
          <p className="pk-note">The line starts after your second week.</p>
        )}
      </Sec>
    ),
    radar: () => (
      <Sec title="Balance">
        {m.radar
          ? <div className="card"><Radar model={m.radar} /></div>
          : <p className="pk-note">Needs three areas with a week of data.</p>}
      </Sec>
    ),
  }
  const section = id => <Fragment key={id}>{SECTIONS[id]()}</Fragment>
  // two columns on a wide screen; either way the reading order is the stored order
  const [left, right] = halves(systemModules())

  return <>
    <Header title="System" subtitle="Your last 7 days" />
    <SysNav cur="system" />

    <div className="cols sy-cols">
      <div>{left.map(section)}</div>
      <div>
        {right.map(section)}
        <details className="card sy-more-d">
          <summary>How scores work</summary>
          <p className="small muted">
            Each score uses only what you logged in the last 7 days. Sleep: hours toward 8 and nights in bed on time.
            Energy and Mind: your 1 to 5 answers. Movement: sessions toward 3. Nutrition: protein days. Focus: focus
            blocks and caffeine timing. Connection: days with people toward 4. Limits: the 10-a-week, 4-a-day
            guideline. A score needs 3 days of data. The system score is their average. Links compare your days with
            and without a habit, within weekdays and within weekends; they show what goes together, not what causes
            what.
          </p>
        </details>
      </div>
    </div>
    <Arrange lists={['system', 'nav']} />
  </>
}
