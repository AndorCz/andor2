<script>
  import { onMount } from 'svelte'
  import { pushConfigured, pushSupported, deviceEnabled, enablePush, disablePush, pushError } from '@lib/browser/push'

  const { userId } = $props()
  let enabled = $state(false)
  let busy = $state(true)

  onMount(() => {
    if (pushConfigured && pushSupported) {
      deviceEnabled(userId).then(value => { enabled = value }).catch(pushError).finally(() => { busy = false })
    }
  })

  async function toggle () {
    busy = true
    try {
      if (enabled) {
        await disablePush()
        enabled = false
      } else {
        enabled = await enablePush(userId)
        if (!enabled) pushError()
      }
    } catch {
      pushError()
    } finally {
      busy = false
    }
  }
</script>

{#if pushConfigured}
  <h2>Oznámení na tomto zařízení</h2>
  {#if pushSupported}
    <p>Zvonečkem u každé hry si vybereš, odkud chceš dostávat oznámení. Výběr her platí pro všechna připojená zařízení.</p>
    <button onclick={toggle} disabled={busy}>{enabled ? 'Vypnout oznámení na tomto zařízení' : 'Zapnout oznámení na tomto zařízení'}</button>
  {:else}
    <p>Tento prohlížeč oznámení nepodporuje. Na iPhonu nebo iPadu přidej Andor na plochu a otevři ho odtud.</p>
  {/if}
{/if}
