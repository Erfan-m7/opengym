// Browser kit for checking the app by eye and by script (Playwright + Chromium).
//
//   import { open } from './kit.mjs'
//   const { page, errors, close } = await open({ port: 5173, route: '/today', seed: '3weeks' })
//
// Options
//   port       dev or preview server port (default 5173)
//   route      hash route to open, e.g. '/system/simulate'
//   seed       'fresh' (default) | '3weeks' | a state object to store as-is
//   scheme     'dark' (default) | 'light'  → state.prefs.theme
//   at         'HH:MM' freezes the clock at that local time today
//   dayOffset  shift "today" by this many days (with `at`)
//   signedIn   true stubs the API as a signed-in profile on a server with Claude
//   aiReply    object, or (requestBody, n) => object: what the stubbed Claude answers (as JSON text)
//   width, height  viewport (default 390 × 844)
import { createRequire } from 'node:module'
import { threeWeeks } from '../src/peak/testing/fixture.js'

// require() so a globally installed Playwright resolves too (ESM import only looks in node_modules)
const { chromium } = createRequire(import.meta.url)('playwright')

let browser

export async function open(o = {}) {
  browser = browser || await chromium.launch()
  const ctx = await browser.newContext({
    viewport: { width: o.width || 390, height: o.height || 844 },
    deviceScaleFactor: o.scale || 1,
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', e => errors.push('PAGEERR ' + e.message))

  if (o.at) {
    const [h, m] = o.at.split(':').map(Number)
    const d = new Date()
    if (o.dayOffset) d.setDate(d.getDate() + o.dayOffset)
    d.setHours(h, m, 0, 0)
    await page.clock.setFixedTime(d)
  }

  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
  let aiCalls = 0
  await page.route('**/api/**', (route, req) => {
    const path = new URL(req.url()).pathname
    if (!o.signedIn) {
      if (path === '/api/config') return json(route, { name: 'Peak System', inviteOnly: false, ai: false })
      return json(route, { error: 'not signed in', code: 'not_granted' }, 401)
    }
    if (path === '/api/config') return json(route, { name: 'Peak System', inviteOnly: false, ai: true })
    if (path === '/api/me') return json(route, { user: { id: 'u1', name: 'Test' } })
    if (path === '/api/data') return json(route, req.method() === 'GET' ? { state: null } : { ok: true })
    if (path === '/api/ai/limits') {
      return json(route, {
        tools: true, maxTools: 8, maxPromptBytes: 262144,
        images: { mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxInputBytes: 2097152, maxCount: 6 },
        tiers: ['fast', 'complex'], daily: { limit: 200, used: 0 },
      })
    }
    if (path === '/api/ai/messages') {
      const body = req.postDataJSON()
      const reply = typeof o.aiReply === 'function' ? o.aiReply(body, aiCalls++) : (o.aiReply || {})
      return json(route, { content: [{ type: 'text', text: JSON.stringify(reply) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } })
    }
    return json(route, { ok: true })
  })

  const base = `http://localhost:${o.port || 5173}/`
  await page.goto(base)
  const seed = o.seed === '3weeks' ? threeWeeks(o.dayOffset || 0) : (o.seed && typeof o.seed === 'object' ? o.seed : null)
  await page.evaluate(({ seed, scheme, signedIn }) => {
    localStorage.clear()
    if (signedIn) localStorage.setItem('peak_user', JSON.stringify({ id: 'u1', name: 'Test' }))
    else localStorage.setItem('peak_guest', '1')
    const s = seed || null
    if (s) {
      s.prefs = Object.assign({ theme: 'dark', accent: 'lime', body: 'male' }, s.prefs, scheme ? { theme: scheme } : null)
      localStorage.setItem('peak-system-v1', JSON.stringify(s))
    } else if (scheme) {
      localStorage.setItem('peak-system-v1', JSON.stringify({ prefs: { theme: scheme, accent: 'lime', body: 'male' } }))
    }
  }, { seed, scheme: o.scheme || null, signedIn: !!o.signedIn })
  await go(page, o.route || '/today', o.port)
  return { page, errors, close: () => ctx.close() }
}

export async function go(page, route, port) {
  const base = new URL(page.url()).origin + '/'
  await page.goto(base + '#' + route)
  await page.reload()
  await page.waitForTimeout(600)
}

export async function done() {
  if (browser) await browser.close()
  browser = null
}
