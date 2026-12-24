import { supabase } from '@lib/database-browser'

const publicKey = import.meta.env.PUBLIC_VAPID_KEY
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
