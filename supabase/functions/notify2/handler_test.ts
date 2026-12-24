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

Deno.test('authenticates webhook, sends separate emails, signs push and removes only expired devices', async () => {
  const keys = webPush.generateVAPIDKeys()
  const env = {
    NOTIFY2_SECRET: 'test-secret',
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
      if (url.pathname === '/rest/v1/rpc/get_game_notification') return Response.json({
        recipients: [
          { user_id: 'a', notification: true, email: true, email_address: 'a@example.org' },
          { user_id: 'b', notification: false, email: true, email_address: 'b@example.org' }
        ],
        content: 'Test',
        character: { id: 'hero', name: 'Hero', game: { id: 1, name: 'Game' } }
      })
      if (url.pathname === '/rest/v1/resend_api_key') return Response.json([{ api_key: 'test' }])
      if (url.pathname === '/emails/batch') {
        const emails = JSON.parse(String(init?.body))
        assert.deepEqual(emails.map((mail: { to: string[] }) => mail.to), [['a@example.org'], ['b@example.org']])
        return Response.json({})
      }
      if (url.pathname === '/rest/v1/push_devices') {
        if (init?.method === 'DELETE') {
          assert.equal(url.searchParams.get('id'), 'in.(expired)')
          return new Response(null, { status: 204 })
        }
        assert.equal(url.searchParams.get('user_id'), 'in.(a)')
        return Response.json(['expired', 'live'].map(id => ({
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
      headers: { 'x-notify-secret': env.NOTIFY2_SECRET },
      body: JSON.stringify({ record: { id: 1, owner_type: 'character' } })
    }))
    assert.equal(result.status, 200, await result.text())
    assert.ok(calls.includes('/emails/batch') && calls.includes('/live') && calls.includes('/expired'))
    assert.equal(calls.filter(path => path === '/rest/v1/push_devices').length, 2)
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
})
