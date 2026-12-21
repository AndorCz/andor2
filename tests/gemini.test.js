import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  envFile: false,
  resolve: { alias: { '@lib': resolve('src/lib') } },
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  plugins: [{ name: 'stub-images', load: id => id.endsWith('/server/replicate.js') ? 'export function generateImage () { throw new Error() }' : null }]
})
after(() => vite.close())
const story = await vite.ssrLoadModule('/src/pages/api/game/generateStory.js')
const concept = await vite.ssrLoadModule('/src/pages/api/solo/generateConcept.js')

test('Google keys stay out of source and only the server client reads the Gemini secret', () => {
  for (const file of readdirSync('src', { recursive: true })) {
    if (!/\.(js|ts|astro|svelte)$/.test(file)) continue
    const source = readFileSync(resolve('src', file), 'utf8')
    assert.ok(!/AIza[\w-]{35}|PUBLIC_GEMINI/.test(source), file)
    if (file !== 'lib/solo/server-gemini.js') { assert.ok(!source.includes('PRIVATE_GEMINI'), file) }
  }
})

test('Gemini generation has no debug GET and requires login', async () => {
  for (const route of [story, concept]) {
    assert.equal(route.GET, undefined)
    assert.equal((await route.POST({ locals: {} })).status, 401)
  }
})

function request (data) {
  return new Request('https://example.com/', { method: 'POST', body: JSON.stringify(data) })
}

test('the signed-in user must own the concept regardless of the supplied author', async () => {
  const filters = {}
  const query = {
    update () { return this },
    eq (name, value) { filters[name] = value; return this },
    select () { return this },
    maybeSingle () { return { data: null } }
  }
  const locals = { user: { id: 'visitor' }, supabase: { from: () => query } }
  const response = await concept.POST({ locals, request: request({ id: 7, name: 'Game', author: 'owner' }) })
  assert.equal(response.status, 403)
  assert.deepEqual(filters, { id: 7, author: 'visitor' })
})

const key = 'server-only-test-secret'
function generate (allowed) {
  const supabase = {
    rpc (name, params) {
      assert.equal(name, 'is_storyteller')
      assert.deepEqual(params, { game_id: 7 })
      return { data: allowed }
    },
    from () {
      return {
        select () { return this },
        eq () { return this },
        data: [],
        single () { return { data: { name: 'Andor' } } }
      }
    }
  }
  const locals = { user: { id: 'user' }, supabase, runtime: { env: { PRIVATE_GEMINI: key } } }
  return story.POST({ locals, request: request({ gameId: 7, prompt: '100% český příběh' }) })
}

test('only a storyteller can stream text and the key stays on the server', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new Headers(options.headers).get('x-goog-api-key'), key)
    assert.match(options.body, /100% český příběh/)
    const body = ['Pří', 'běh'].map(text => 'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) + '\n\n').join('')
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
  })
  assert.equal((await generate(false)).status, 403)
  assert.equal(fetch.mock.callCount(), 0)
  const response = await generate(true)
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'Příběh')
  assert.equal(fetch.mock.callCount(), 1)
})

test('upstream errors never echo credentials to the browser', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error(key) })
  const response = await generate(true)
  if (response.ok) {
    await assert.rejects(response.text(), /Generování podkladů selhalo/)
  } else {
    assert.equal(response.status, 502)
    assert.ok(!(await response.text()).includes(key))
  }
})

test('the Gemini client requires a private key and sanitizes non-streaming errors', async () => {
  const { getAI, generateContent } = await vite.ssrLoadModule('/src/lib/solo/server-gemini.js')
  assert.throws(() => getAI({ PUBLIC_GEMINI: key }), /není nakonfigurováno/)
  const ai = { models: { generateContent: async () => { throw new Error(key) } } }
  await assert.rejects(generateContent(ai, {}), { message: 'Generování obsahu pomocí Gemini selhalo' })
})
