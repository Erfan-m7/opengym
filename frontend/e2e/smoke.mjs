#!/usr/bin/env node
// Smoke run: load every route in a real browser with seeded data and fail on any console error,
// error screen, empty page or sideways overflow.
//
//   npm run build && node e2e/smoke.mjs            serves dist/ itself on a free port
//   node e2e/smoke.mjs --port 5173                 use a server that is already running
//   node e2e/smoke.mjs --out /tmp/shots            also save a screenshot per case
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { open, done } from './kit.mjs'

const a = process.argv.slice(2)
const val = (n, d) => { const i = a.indexOf('--' + n); return i >= 0 ? a[i + 1] : d }
const out = val('out')
if (out) mkdirSync(out, { recursive: true })

// the eight core areas, then the ten newer ones (one page serves all eighteen)
const AREAS = ['sleep', 'train', 'fuel', 'focus', 'mood', 'people', 'limits', 'looks',
  'health', 'learning', 'comms', 'ai', 'career', 'money', 'home', 'community', 'direction', 'leisure']
const ROUTES = [
  '/today',
  '/mentor', '/mentor/profile', '/mentor/week',
  '/system', '/system/gym', '/system/gym/workout',
  '/system/simulate', '/system/character', '/system/areas', '/system/playbook',
  ...AREAS.map(id => '/area/' + id),
  '/system/know', '/system/know/claims', '/settings',
]
// Where the pages lived before the three tabs: each old path has to land on the new one.
const MOVED = {
  '/week': '/mentor/week', '/gym': '/system/gym', '/gym/workout': '/system/gym/workout',
  '/know': '/system/know', '/know/claims': '/system/know/claims', '/nowhere': '/today',
}
// Each route in the common case, then the variations on a few routes that differ most.
const CASES = [
  ...ROUTES.map(route => ({ route, seed: '3weeks' })),
  ...ROUTES.map(route => ({ route, seed: '3weeks', scheme: 'light', width: 1280, height: 900 })),
  ...['/today', '/mentor', '/mentor/week', '/system/gym', '/system', '/system/simulate', '/area/looks', '/area/people', '/system/know/claims', '/settings']
    .map(route => ({ route, seed: 'fresh' })),
  ...['/today', '/mentor', '/system/simulate', '/area/looks', '/area/people', '/system/know/claims', '/settings']
    .map(route => ({ route, seed: '3weeks', signedIn: true })),
  ...Object.entries(MOVED).map(([route, lands]) => ({ route, lands, seed: '3weeks' })),
]

let server, port = +val('port', 0)
if (!port) {
  port = 4317
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://localhost:${port}/`); break } catch { await new Promise(r => setTimeout(r, 200)) }
  }
}

const name = c => [c.route.slice(1).replace(/\//g, '_'), c.seed, c.scheme || 'dark', c.width || 390, c.signedIn ? 'in' : 'guest'].join('-')
let failed = 0
for (const c of CASES) {
  const problems = []
  let page, errors, close
  try {
    ({ page, errors, close } = await open({ port, ...c }))
    const info = await page.evaluate(() => ({
      hash: location.hash,
      text: (document.querySelector('#app') || document.body).innerText.trim(),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }))
    if (info.hash !== '#' + (c.lands || c.route)) problems.push(`landed on ${info.hash}`)
    if (info.text.length < 40) problems.push('page is nearly empty')
    if (/Something went wrong/.test(info.text)) problems.push('error screen')
    if (info.overflow > 1) problems.push(`overflows sideways by ${info.overflow}px`)
    if (errors.length) problems.push(...errors.map(e => 'console: ' + e.slice(0, 300)))
    if (out) await page.screenshot({ path: `${out}/${name(c)}.png`, fullPage: true })
  } catch (e) {
    problems.push('threw: ' + e.message.split('\n')[0])
  }
  if (close) await close()
  if (problems.length) { failed++; console.log('FAIL ' + name(c) + '\n  ' + problems.join('\n  ')) }
}
await done()
if (server) server.kill()
console.log(`${CASES.length - failed} of ${CASES.length} cases passed`)
process.exit(failed ? 1 : 0)
