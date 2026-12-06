import { open, done } from './kit.mjs'
import { threeWeeks } from '../src/peak/testing/fixture.js'
const OUT = '/tmp/claude-0/s/316821025117/scratchpad/sim/'
// (b) a plan that blocks: work that runs past bedtime
{
  const { page, errors, close } = await open({ port: 5502, route: '/mentor', seed: '3weeks', at: '10:00' })
  await page.evaluate(async () => { const e = await import('/src/peak/engine/index.js'); e.setPerson({body: {age: 22, sex: 'm'}, work: {kind: 'fixed', days: [1, 2, 3, 4, 5], start: '09:00', end: '23:45', commute: 0}}) })
  await page.getByRole('button', {name: 'Build my plan from what the app knows'}).click()
  await page.waitForTimeout(700)
  const start = page.getByRole('button', {name: 'Start', exact: true})
  console.log('B hash', await page.evaluate(() => location.hash), 'start disabled', await start.isDisabled())
  console.log('B blocked sentence:', await page.locator('.sm-blocked').first().textContent())
  console.log('B ready:', (await page.locator('.sm-ready').innerText()).replace(/\n/g, ' | '))
  console.log('B flags:', (await page.locator('#found').innerText()).replace(/\n/g, ' | ').slice(0, 900))
  console.log('B tuned:', (await page.locator('#tuned').innerText()).replace(/\n/g, ' | ').slice(0, 600))
  const r = await page.evaluate(async () => { const e = await import('/src/peak/engine/index.js'); return {go: e.goLive(), status: e.engineStatus()} })
  console.log('B goLive()', JSON.stringify(r))
  await page.screenshot({ path: OUT + 'blocked-0.png' })
  await page.evaluate(() => document.querySelector('#found').scrollIntoView())
  await page.waitForTimeout(150)
  await page.screenshot({ path: OUT + 'blocked-1.png' })
  console.log('B errors', errors)
  await close()
}
// (b2) the literal case: a live definition with training inside work hours, stored as-is
{
  const s = threeWeeks()
  const { page, errors, close } = await open({ port: 5502, route: '/today', seed: s, at: '10:00' })
  const out = await page.evaluate(async () => {
    const e = await import('/src/peak/engine/index.js'), st = await import('/src/peak/store.js')
    e.setPerson({body: {age: 22, sex: 'm', cm: 180, kg: 70}, objectives: ['lean'], training: {daysPerWeek: 3}})
    e.draft(); e.goLive()
    st.state.engine.config = JSON.parse(JSON.stringify(st.state.engine.config))
    st.state.engine.config.train.at = '12:00'          // inside work hours, written past the schema
    st.save()
    const stored = st.state.engine.config.train.at, read = e.config().train.at
    const pure = e.simulate(st.state.engine.config, e.person(), null).flags.filter(f => f.level === 'block').map(f => f.text)
    return {stored, read, pure}
  })
  console.log('B2', JSON.stringify(out))
  await page.evaluate(() => { location.hash = '#/system/simulate' })
  await page.waitForTimeout(600)
  console.log('B2 page flags:', (await page.locator('#found').innerText()).replace(/\n/g, ' | ').slice(0, 300))
  // (c) a proposal gets its before and after
  const c = await page.evaluate(async () => {
    const e = await import('/src/peak/engine/index.js'), st = await import('/src/peak/store.js')
    const id = e.propose({source: 'mentor', title: 'Later nights', ops: [{path: 'sleep.bed', to: '00:30'}]})
    const at0 = st.state.engine.changes.find(x => x.id === id).sim
    await new Promise(r => setTimeout(r, 50))
    const sim = JSON.parse(localStorage.getItem('peak-system-v1')).engine.changes.find(x => x.id === id).sim
    return {id, at0, before: sim && sim.before, moved: sim && sim.after.moved, appear: sim && sim.after.appear}
  })
  console.log('C', JSON.stringify(c))
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + 'live-0.png' })
  await page.evaluate(() => document.querySelector('#drift').scrollIntoView())
  await page.waitForTimeout(150)
  await page.screenshot({ path: OUT + 'live-1.png' })
  console.log('LIVE drift:', (await page.locator('#drift').innerText()).replace(/\n/g, ' | ').slice(0, 1200))
  await page.getByRole('button', {name: 'Run the weekly review'}).click()
  await page.waitForTimeout(500)
  console.log('after review:', (await page.locator('#drift .sm-acts').innerText()).replace(/\n/g, ' | '), '| toast:', await page.evaluate(() => document.querySelector('.toast')?.innerText || ''))
  console.log('errors', errors)
  await close()
}
await done()
