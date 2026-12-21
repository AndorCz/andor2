<script>
  import { showSuccess } from '@lib/toasts'
  import { onDestroy } from 'svelte'
  import { supabase, handleError } from '@lib/database-browser'
  import EditableLong from '@components/common/EditableLong.svelte'
  import TextareaExpandable from '@components/common/TextareaExpandable.svelte'

  let { user, game = $bindable(), isStoryteller } = $props()

  let generation = $state(null)
  const generating = $derived(!!generation)
  onDestroy(() => generation?.abort())

  async function generate () {
    const previousStory = game.story
    const controller = new AbortController()
    generation = controller
    try {
      const response = await fetch('/api/game/generateStory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId: game.id, prompt: game.prompt }),
        signal: controller.signal
      })
      if (!response.ok) { throw new Error() }

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      game.story = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        game.story += value
      }
      if (!game.story || controller.signal.aborted) { throw new Error() }
    } catch {
      game.story = previousStory
      if (!controller.signal.aborted) { window.showError('Generování podkladů selhalo') }
      return
    } finally {
      generation = null
    }
    await updateGameInfo()
  }

  function cancel () {
    generation.abort()
    showSuccess('Generování zrušeno')
  }

  async function updateGameInfo () {
    const newData = { notes: game.notes, prompt: game.prompt, story: game.story }
    const { error } = await supabase.from('games').update(newData).eq('id', game.id)
    if (error) { return handleError(error) }
    showSuccess('Uloženo')
  }
</script>

<main>
  <h2>Poznámky</h2>
  <EditableLong allowHtml placeholder='Poznámky a zápisky ke hře, záznamy o hraní, plány apod.' {user} bind:value={game.notes} onSave={() => updateGameInfo(false)} canEdit={isStoryteller} />

  <h2>AI generování podkladů</h2>
  <div class='generate'>
    <TextareaExpandable minHeight={50} placeholder='Zde popiš co chceš od AI napsat. Pokud pole nevyplníš, vygenerují se kompletní podklady dle naší šablony.' bind:value={game.prompt} {user} />
    {#if generating}
      <button onclick={cancel}>Zrušit</button>
    {:else}
      <button onclick={generate} loading={generating}>Generovat</button>
    {/if}
  </div>
  <EditableLong allowHtml placeholder='Výstup generovaných podkladů' {user} bind:value={game.story} onSave={() => updateGameInfo(false)} canEdit={isStoryteller} loading={generating} />
</main>

<style>
  h2 {
    margin-top: 50px;
  }
  .generate {
    position: relative;
    margin-bottom: 20px;
  }
    .generate button {
      position: absolute;
      bottom: 0px;
      right: 0px;
    }
</style>
