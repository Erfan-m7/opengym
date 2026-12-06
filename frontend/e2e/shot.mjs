#!/usr/bin/env node
// Screenshot one route and print console errors.
//   node e2e/shot.mjs --port 5173 --route /today --seed 3weeks --out /tmp/today.png [--light] [--full] [--at 08:30] [--signed-in] [--width 1280]
import { open, done } from './kit.mjs'

const a = process.argv.slice(2)
const flag = n => a.includes('--' + n)
const val = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d }

const { page, errors, close } = await open({
  port: +val('port', 5173), route: val('route', '/today'), seed: val('seed', 'fresh'),
  scheme: flag('light') ? 'light' : 'dark', at: val('at'), signedIn: flag('signed-in'),
  width: +val('width', 390), height: +val('height', 844),
})
const out = val('out')
if (out) await page.screenshot({ path: out, fullPage: flag('full') })
console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors')
await close()
await done()
process.exit(errors.length ? 1 : 0)
