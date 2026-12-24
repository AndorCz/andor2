import { test } from 'node:test'
import assert from 'node:assert/strict'
import { watchGameVisibility } from '../src/lib/browser/game-visibility.js'

test('only visible tabs renew, hide and navigation clear the game, and restored tabs resume', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  globalThis.document = new EventTarget()
  globalThis.window = new EventTarget()
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  const updates = []
  document.visibilityState = 'visible'
  const stop = watchGameVisibility(visible => updates.push(visible))
  t.mock.timers.tick(15000)
  document.visibilityState = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(45000)
  assert.deepEqual(updates, [true, true, false])
  document.visibilityState = 'visible'
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pagehide'))
  window.dispatchEvent(new Event('pageshow'))
  stop()
  window.dispatchEvent(new Event('pageshow'))
  t.mock.timers.tick(30000)
  assert.deepEqual(updates.slice(3), [true, false, true, false])
})
