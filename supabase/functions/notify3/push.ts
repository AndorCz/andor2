import webPush from 'npm:web-push@3.6.7'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

type Device = { id: string, endpoint: string, p256dh: string, auth: string }
type Message = { gameId: number, title: string, body: string, icon: string }

// Endpoints come from users. Never forward a signed request to arbitrary hosts or redirects.
export function isPushEndpoint (endpoint: string) {
  const url = new URL(endpoint)
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname) ||
      url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com'))
}

export async function deliver (device: Device, message: Message, vapidDetails: { publicKey: string, privateKey: string, subject: string }) {
  const { endpoint, p256dh, auth } = device
  if (!isPushEndpoint(endpoint)) throw new Error('Unsupported push provider')
  const { headers, body } = webPush.generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
    vapidDetails, TTL: 3600, topic: `game-${message.gameId}`
  })
  const response = await fetch(endpoint, { method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(8000) })
  await response.body?.cancel()
  if (response.status === 404 || response.status === 410) return device.id
  if (!response.ok) throw new Error('Push rejected')
}

export async function sendPush (supabase: SupabaseClient, users: string[], message: Message) {
  if (!users.length) return
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY')
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY')
  if (!publicKey || !privateKey) throw new Error('Missing VAPID keys')
  const { data, error } = await supabase.from('push_devices').select('id, endpoint, p256dh, auth, game_views').in('user_id', users)
  if (error) throw error
  const now = Date.now() / 1000
  const targets = data.filter(device => !Object.values<{ game: number, until: number }>(device.game_views).some(view => view?.game === message.gameId && view.until > now))
  const results = await Promise.allSettled(targets.map(device => deliver(device, message, { publicKey, privateKey, subject: 'mailto:info@andor2.cz' })))
  const expired = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
  if (expired.length) {
    const { error } = await supabase.from('push_devices').delete().in('id', expired)
    if (error) throw error
  }
  if (results.some(result => result.status === 'rejected')) throw new Error('Push delivery failed')
}
