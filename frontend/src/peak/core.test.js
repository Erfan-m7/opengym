import { it, expect } from 'vitest'
it('loads', async () => {
  const core = await import('./core.js')
  expect(Object.keys(core).length).toBeGreaterThan(50)
  console.log(Object.keys(core).sort().join(' '))
})
