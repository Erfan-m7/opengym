// Shared review kit. Usage: const kit = require('<this folder>/kit.js');
//   const {page, close} = await kit.open({seed: 'fresh'|'3weeks', width: 390, height: 844, scheme: 'light'|'dark'});
//   await kit.go(page, 'today');  // views: today, character, areas, sleep, train, fuel, focus, mood, limits, looks, verdicts, protocol
//   await kit.shot(page, '/abs/path.png', {full: true});
//   page.errors -> array of console/page errors collected so far.
const {chromium} = require('playwright');
const path = require('path');
// the test harness built by src/build.py (HARNESS=harness-dev.html); override with PEAK_HARNESS
const HARNESS = process.env.PEAK_HARNESS || ['src', 'peak'].map(d => path.join(__dirname, '..', d, 'harness-dev.html')).find(f => require('fs').existsSync(f)) || path.join(__dirname, '..', 'src', 'harness-dev.html');
const URL = 'file://' + HARNESS;
let browser;
let OFF = 0;  // seed days are relative to the page's (possibly shifted) today
function k(n) { const x = new Date(); x.setDate(x.getDate() + OFF - n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
function threeWeeks() {   // a realistic, imperfect 22-year-old: weekend late nights, protein misses, Fri drinks, lifts Mon/Wed/Fri
  const s = {v: 3, updated: Date.now(), setup: true, started: k(21), profile: {kg: 70, cm: 180, bed: '23:00', wake: '07:00'},
    areas: ['sleep', 'train', 'fuel'], goals: {}, plans: {}, log: {}, once: ['bp'], w: {}, sleep: {}, lifts: {}, ex: {}, goal: 'Bench 60 kg for 8 by March', reviewed: ''};
  for (let i = 1; i <= 21; i++) { const d = new Date(); d.setDate(d.getDate() + OFF - i); const dow = d.getDay(), wkend = dow === 0 || dow === 6, key = k(i);
    s.sleep[key] = {b: wkend ? '01:10' : (i % 4 ? '23:15' : '23:50'), w: wkend ? '09:20' : '07:05'};
    s.w[key] = +(70.2 + (21 - i) * 0.03 + ((i * 7) % 5) * 0.08).toFixed(1);
    const lift = [1, 3, 5].includes(dow);
    s.log[key] = {mood: wkend ? 4 : (i % 5 ? 3 : 2), energy: wkend ? 3 : (s.sleep[key].b === '23:50' ? 2 : 4), train: lift ? 'lift' : (dow === 6 ? 'sport' : 'rest'),
      steps: lift ? 3 : 2, protein: i % 3 ? 1 : 2, veg: i % 2 ? 1 : 2, crea: i % 3 ? 1 : 0, caf: i % 4 ? 1 : 2, phone: i % 3 ? 1 : 0, drinks: dow === 5 ? 6 : (dow === 6 ? 3 : 0)};
    if (lift) s.lifts[key] = {squat: {ex: 'Back squat', kg: 55 + Math.floor((21 - i) / 4) * 2.5, reps: 8, sets: 3}, push: {ex: 'Bench press', kg: 45, reps: 8, sets: 3}, pull: {ex: 'Pull-up', kg: 0, reps: 6 + Math.floor((21 - i) / 7), sets: 3}};
  }
  return s;
}
async function open(o = {}) {
  browser = browser || await chromium.launch();
  const ctx = await browser.newContext({viewport: {width: o.width || 390, height: o.height || 844}, colorScheme: o.scheme || 'light', deviceScaleFactor: 1});
  const page = await ctx.newPage(); page.errors = [];
  page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); }); page.on('pageerror', e => page.errors.push('PAGEERR ' + e.message));
  if (o.at) { const [h, m] = o.at.split(':').map(Number), d = new Date(); if (o.dayOffset) d.setDate(d.getDate() + o.dayOffset); d.setHours(h, m, 0, 0); await page.clock.setFixedTime(d); }
  await page.goto(URL);
  if (o.seed === 'v14') { const f = JSON.parse(require('fs').readFileSync(__dirname + '/fixture-v14.json', 'utf8')); await page.evaluate(s => localStorage.setItem('peak-system-v1', JSON.stringify(s)), f); await page.reload(); }
  if (o.seed === '3weeks') { await page.evaluate(s => localStorage.setItem('peak-system-v1', JSON.stringify(s)), (OFF = o.dayOffset || 0, threeWeeks())); OFF = 0; await page.reload(); }
  await page.waitForTimeout(300);
  return {page, close: () => ctx.close()};
}
async function go(page, view) { await page.goto(URL + '#' + view); await page.reload(); await page.waitForTimeout(250); }
async function shot(page, file, o = {}) { await page.screenshot({path: file, fullPage: !!o.full}); return file; }
async function done() { if (browser) await browser.close(); browser = null; }
module.exports = {open, go, shot, done, URL, threeWeeks};
