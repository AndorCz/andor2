import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

test('notifications replace the same game and open only a local game thread', async () => {
  const handlers = {}
  const notifications = []
  const opened = []
  const self = {
    addEventListener: (name, handler) => { handlers[name] = handler },
    registration: { showNotification: (title, options) => notifications.push({ title, ...options }) },
    clients: { openWindow: url => opened.push(url) }
  }
  runInNewContext(await readFile(new URL('../public/push-worker.js', import.meta.url), 'utf8'), { self })
  const waitUntil = promise => promise
  for (const gameId of [1, 1, 2]) {
    handlers.push({ data: { json: () => ({ gameId, title: 'Hra', body: 'Příspěvek' }) }, waitUntil })
  }
  assert.deepEqual(notifications.map(n => n.tag), ['game-1', 'game-1', 'game-2'])
  for (const data of [notifications[0].data, { gameId: 'https://example.org' }]) {
    handlers.notificationclick({ notification: { data, close () {} }, waitUntil })
  }
  assert.deepEqual(opened, ['/game/1?tab=game&tool=post'])
})
