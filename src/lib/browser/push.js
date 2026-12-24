import { watchGameVisibility } from './game-visibility.js'
import { supabase } from '@lib/database-browser'

// The application server public key is part of the browser subscription.
const preview = location.hostname.endsWith('.pages.dev') && import.meta.env.PUBLIC_SUPABASE_URL === 'https://zwclrcefxleqmzhhfcte.supabase.co'
const publicKey = import.meta.env.PUBLIC_VAPID_KEY || (preview ? 'BLv4pmkuECi7R4bMOSCUOEc-qlRTAJqAYl8YV7QmfVHbMAP0Mu6MWVYAXYq2JHkedf1zyT8k5_S_NUOHOJ56rK4' : '')
const deviceKey = 'andor-push-device'
export const pushConfigured = Boolean(publicKey)
export const pushSupported = window.isSecureContext && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator

async function currentSubscription () {
  const registration = await navigator.serviceWorker.getRegistration('/')
  if (registration?.active?.scriptURL === new URL('/push-worker.js', location.origin).href) {
    return registration.pushManager.getSubscription()
  }
}

export async function deviceEnabled (userId) {
  if (!pushSupported || Notification.permission !== 'granted') return false
  const device = JSON.parse(localStorage.getItem(deviceKey))
  if (device?.userId !== userId) return false
  const subscription = await currentSubscription()
  if (!subscription) return false
  const { data, error } = await supabase.from('push_devices').select('endpoint').eq('id', device.id).maybeSingle()
  if (error) throw error
  return subscription.endpoint === data?.endpoint
}

export async function enablePush (userId) {
  if (await Notification.requestPermission() !== 'granted') return false
  const registration = await navigator.serviceWorker.register('/push-worker.js')
  await navigator.serviceWorker.ready
  const previous = await registration.pushManager.getSubscription()
  if (previous) {
    if (await deviceEnabled(userId)) return true
    await previous.unsubscribe()
  }
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  const { endpoint, keys } = subscription.toJSON()
  const { data, error } = await supabase.from('push_devices').upsert({ user_id: userId, endpoint, ...keys }, { onConflict: 'endpoint' }).select('id').single()
  if (error) {
    await subscription.unsubscribe()
    throw error
  }
  localStorage.setItem(deviceKey, JSON.stringify({ userId, id: data.id }))
  return true
}

// A shared browser may change accounts after a session expires without an explicit logout.
export async function disconnectPush (currentUserId) {
  try {
    await disablePush(currentUserId)
  } catch {
    console.warn('Push device cleanup failed')
  }
}

export async function disablePush (currentUserId) {
  const device = JSON.parse(localStorage.getItem(deviceKey))
  if (!device || device.userId === currentUserId) return
  const subscription = pushSupported && await currentSubscription()
  const unsubscribe = subscription ? subscription.unsubscribe() : Promise.resolve()
  const [, { error }] = await Promise.all([unsubscribe, supabase.from('push_devices').delete().eq('id', device.id)])
  if (error) throw error
  localStorage.removeItem(deviceKey)
}

export function pushError () {
  window.showError(Notification.permission === 'denied' ? 'Povol oznámení pro Andor v nastavení prohlížeče.' : 'Nastavení oznámení se nepodařilo změnit.')
}

// Use keepalive for the final update when navigating away or closing a tab.
export function trackPushGame (userId, gameId) {
  const tabId = crypto.randomUUID()
  let seq = 0
  let token
  let stop
  function publish (visible) {
    const device = JSON.parse(localStorage.getItem(deviceKey))
    if (!token || device?.userId !== userId) return
    fetch(`${import.meta.env.PUBLIC_SUPABASE_URL}/rest/v1/rpc/set_push_game_view`, {
      method: 'POST',
      keepalive: !visible,
      headers: { apikey: import.meta.env.PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: device.id, tab_id: tabId, game_id: visible ? gameId : null, seq: ++seq })
    }).catch(() => {}) // A failed update is retried by the next heartbeat.
  }
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    token = session?.user.id === userId ? session.access_token : null
    if (token && !stop) stop = watchGameVisibility(publish)
  })
  return () => {
    data.subscription.unsubscribe()
    stop?.()
  }
}
