self.addEventListener('push', event => {
  const { gameId, title, body, icon } = event.data.json()
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon,
    badge: '/icon_192.png',
    tag: `game-${gameId}`,
    data: { gameId }
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const { gameId } = event.notification.data
  if (Number.isInteger(gameId)) event.waitUntil(self.clients.openWindow(`/game/${gameId}?tab=game&tool=post`))
})
