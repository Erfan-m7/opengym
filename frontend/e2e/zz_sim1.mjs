import { open, done } from './kit.mjs'
const OUT = '/tmp/claude-0/s/316821025117/scratchpad/sim/'
for (const [name, o] of [['m390', {scheme: 'dark'}], ['d1280', {scheme: 'light', width: 1280, height: 900}]]) {
  const { page, errors, close } = await open({ port: 5502, route: '/mentor', seed: '3weeks', at: '10:00', ...o })
  await page.evaluate(async () => { const e = await import('/src/peak/engine/index.js'); e.setPerson({body: {age: 22, sex: 'm'}}) })
  await page.waitForTimeout(200)
  await page.getByRole('button', {name: 'Build my plan from what the app knows'}).click()
  await page.waitForTimeout(700)
  console.log(name, 'hash', await page.evaluate(() => location.hash), 'h1', await page.locator('h1').first().textContent())
  await page.screenshot({ path: OUT + name + '-rehearsal.png', fullPage: true })
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  console.log(name, 'overflow', ov, 'errors', errors)
  if (name === 'm390') {
    const txt = await page.evaluate(() => document.querySelector('.sm-reh')?.innerText || 'NO REHEARSAL')
    console.log(txt.slice(0, 3500))
    await page.getByRole('button', {name: 'Start', exact: true}).click()
    await page.waitForTimeout(700)
    console.log('after start hash', await page.evaluate(() => location.hash))
    const st = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('peak-system-v1')); return {status: s.engine.status, draft: s.engine.draft, trainAt: s.char.trainAt, targets: s.targets, bed: s.profile.bed} })
    console.log('state', JSON.stringify(st))
    await page.screenshot({ path: OUT + name + '-today.png', fullPage: true })
    console.log((await page.evaluate(() => document.body.innerText)).slice(0, 600))
  }
  await close()
}
await done()
