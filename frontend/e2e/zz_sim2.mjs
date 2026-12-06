import { open, done } from './kit.mjs'
const OUT = '/tmp/claude-0/s/316821025117/scratchpad/sim/'
const [name, scheme, width, height] = process.argv.slice(2)
const { page, errors, close } = await open({ port: 5502, route: '/mentor', seed: '3weeks', at: '10:00', scheme, width: +width, height: +height })
await page.evaluate(async () => { const e = await import('/src/peak/engine/index.js'); e.setPerson({body: {age: 22, sex: 'm'}, objectives: ['lean']}) })
await page.waitForTimeout(200)
await page.getByRole('button', {name: 'Build my plan from what the app knows'}).click()
await page.waitForTimeout(700)
const H = await page.evaluate(() => document.querySelector('.sm-part')?.getBoundingClientRect().top + window.scrollY || document.documentElement.scrollHeight)
let i = 0
for (let y = 0; y < H; y += +height - 140) {
  await page.evaluate(v => window.scrollTo(0, v), y)
  await page.waitForTimeout(150)
  await page.screenshot({ path: `${OUT}${name}-${i++}.png` })
}
console.log(name, 'shots', i, 'errors', errors)
await close(); await done()
