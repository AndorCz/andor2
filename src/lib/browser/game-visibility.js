// Clear the view before the browser freezes a hidden tab. The server expires
// abandoned views after 30 seconds if the tab crashes or loses connectivity.
export function watchGameVisibility (publish) {
  let timer
  function update () {
    clearInterval(timer)
    const visible = document.visibilityState === 'visible'
    publish(visible)
    if (visible) timer = setInterval(() => publish(true), 15000)
  }
  function hide () {
    clearInterval(timer)
    publish(false)
  }
  document.addEventListener('visibilitychange', update)
  window.addEventListener('pagehide', hide)
  window.addEventListener('pageshow', update)
  update()
  return () => {
    document.removeEventListener('visibilitychange', update)
    window.removeEventListener('pagehide', hide)
    window.removeEventListener('pageshow', update)
    hide()
  }
}
