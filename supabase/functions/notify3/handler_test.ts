import assert from 'node:assert/strict'
import webPush from 'npm:web-push@3.6.7'
import { notify } from './handler.ts'
import { isPushEndpoint } from './push.ts'

Deno.test('accepts only HTTPS push services', () => {
  for (const host of ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-pn1p.notify.windows.com']) {
    assert.ok(isPushEndpoint(`https://${host}/test`))
  }
  for (const endpoint of ['http://fcm.googleapis.com', 'https://fcm.googleapis.com.example.org', 'https://127.0.0.1', 'https://web.push.apple.com:8080', 'https://example.org@web.push.apple.com']) {
    assert.equal(isPushEndpoint(endpoint), false)
  }
})

Deno.test('authenticates webhook, skips email, signs push and removes only expired devices', async () => {
  const keys = webPush.generateVAPIDKeys()
  const env = {
    SUPABASE_URL: 'https://example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'test',
    VAPID_PRIVATE_KEY: keys.privateKey,
    VAPID_PUBLIC_KEY: keys.publicKey
  }
  const originalFetch = globalThis.fetch
  const previous = new Map(Object.keys(env).map(key => [key, Deno.env.get(key)]))
  const calls: string[] = []
  try {
    for (const [key, value] of Object.entries(env)) Deno.env.set(key, value)
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input)
      calls.push(url.pathname)
      if (url.pathname === '/rest/v1/rpc/get_push_notification') {
        assert.deepEqual(JSON.parse(String(init?.body)), { post_id: 1, webhook_secret: 'test-secret' })
        return Response.json({ recipients: ['a'], characterName: 'Hero', gameId: 1, title: 'Game' })
      }
      if (url.pathname === '/rest/v1/push_devices') {
        if (init?.method === 'DELETE') {
          assert.equal(url.searchParams.get('id'), 'in.(expired)')
          return new Response(null, { status: 204 })
        }
        assert.equal(url.searchParams.get('user_id'), 'in.(a)')
        const now = Date.now() / 1000
        return Response.json(['expired', 'live', 'visible'].map(id => ({
          game_views: {
            same: { game: 1, until: id === 'visible' ? now + 30 : now - 1 },
            other: { game: 2, until: now + 30 }
          },
          id, endpoint: `https://fcm.googleapis.com/${id}`, p256dh: webPush.generateVAPIDKeys().publicKey, auth: 'a'.repeat(22)
        })))
      }
      assert.equal(url.host, 'fcm.googleapis.com')
      assert.equal(init?.redirect, 'error')
      const headers = new Headers(init?.headers)
      assert.match(headers.get('Authorization')!, /^vapid /)
      assert.equal(headers.get('Content-Encoding'), 'aes128gcm')
      assert.equal(headers.get('Topic'), 'game-1')
      return new Response(null, { status: url.pathname === '/expired' ? 410 : 201 })
    }
    assert.equal((await notify(new Request(env.SUPABASE_URL))).status, 401)
    assert.equal(calls.length, 0)
    const result = await notify(new Request(env.SUPABASE_URL, {
      method: 'POST',
      headers: { 'x-notify-secret': 'test-secret' },
      body: JSON.stringify({ post_id: 1 })
    }))
    assert.equal(result.status, 200, await result.text())
    assert.ok(!calls.includes('/visible'))
    assert.ok(!calls.includes('/emails/batch') && calls.includes('/live') && calls.includes('/expired'))
    assert.equal(calls.filter(path => path === '/rest/v1/push_devices').length, 2)
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
})
