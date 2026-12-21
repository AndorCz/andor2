import { gatherCodex } from '@lib/common/context'
import { getAI } from '@lib/solo/server-gemini'
import { assistantParams } from '@lib/solo/solo'

export const POST = async ({ request, locals }) => {
  if (!locals.user?.id) { return new Response(null, { status: 401 }) }
  const { gameId, prompt } = await request.json().catch(() => null) || {}
  if (!Number.isSafeInteger(gameId) || (prompt != null && typeof prompt !== 'string')) { return new Response(null, { status: 400 }) }

  const { supabase } = locals
  const { data: isStoryteller, error } = await supabase.rpc('is_storyteller', { game_id: gameId })
  if (error || isStoryteller !== true) { return new Response(null, { status: 403 }) }

  try {
    const { data: game } = await supabase.from('games').select('name, annotation').eq('id', gameId).single()
    if (!game) { return new Response(null, { status: 404 }) }
    const codex = await gatherCodex(supabase, gameId)

    const basePrompt = `Jsi pomocník vypravěče pro TTRPG (tabletop role-playing) hru hranou online přes textové příspěvky, v českém jazyce.
      Tvá úloha je pro vypravěče napsat podklady pro hru, formátované pomocí HTML 5 značek (důležité!), ale bez CSS stylů. Ne markdown. Pouze text, žádné obrázky a styly.
      Hra kterou připravujeme se jmenuje "${game.name}"
      Základní popis hry zní: "${game.annotation || ''}"
      ${codex}
      ---
    `

    let finalPrompt
    if (prompt) {
      finalPrompt = basePrompt + `Toto je zadání od vypravěče, pro přípravu podkladů:
        ${prompt}`
    } else {
      finalPrompt = basePrompt + `Sepiš strukturovaně pět kategorií podkladů:
        1. Místo: Kde se hra odehrává? Kdy? Vypiš na jeden řádek stručně tyto dvě faktické informace. Na další řádek přidej jednu větu kterou shrneš (či vymyslíš) aktuální setting a druhou větu o čem v kampani půjde.
        2. Frakce: Popiš jaké frakce operují v dané lokaci a jaký je mezi nimi vztah. Kdo kontroluje jaké území, jaké mají cíle, plány a problémy.
        3. Postavy: Popiš stručně 10 nejdůležitějších (nehráčských) postav příběhu. Začni nejvlivnějšími postavami a postupně pokračuj i na ty se kterými se hráči dostanou snáze do kontaktu. Na všech by měly být kladné i záporné vlastnosti. O každé postavě napiš stručně následující: Jak postava vypadá, jaké je národnosti, etnika, kultury, jak se odívá. K jaké frakci náleží, jaký má charakter, společenskou úlohu, stáří, vliv. Jak se jmenuje a kdo má pro ní případně jaké přezdívky. Zvol zajímavé (ale uvěřitelné) jméno, dobře zapamatovatelná, dobře sedící k charakteru a kultuře postavy. Její stručnou historii. Jaké má cíle a problémy. Jaké jsou její nejdůležitější vztahy.
        4. Lokace: Popiš stručně 10 nejdůležitějších lokací příběhu. Základny frakcí, důležitá veřejná místa, útočiště, domovy, podniky, shromaždiště, apod. O každé lokaci napiš stručně následující: Oficiální název a případné alternativní názvy. Jak lokace vypadá, v jakém je stavu a kdo v ní bývá k nalezení (běžní občané, postavy, zvířata etc.). Kdo má případně lokaci pod kontrolou - frakce, postava.
        5. Příběh: Navrhni tři body příběhu kterých se může vypravěč chytit. Úvod: Kde příběh začne, co dostane hráčské postavy dohromady a donutí je spolupracovat. Nastol ústřední konflikt, úkol, záhadu - ideálně vše zmíněné. Střed: K čemu se musí hráči dopracovat? Jaké obtíže budou muset překonat? Jaké nové problémy se objeví? Jaké nové prostředky budou moci získat? Jak vede problém či záhada hlouběji než si dosud mysleli? Závěr: Jaké je rozuzlení záhady a uspokojivý cíl příběhu? K jakému bodu se musí ultimátně dostat pro zdárné zakončení kampaně? Buď konkrétní: Urči jaké postavy, předměty a lokace budou jakým způsobem důležité pro posun příběhu.
      `
    }

    const ai = getAI(locals.runtime.env)
    const config = { safetySettings: assistantParams.config.safetySettings, abortSignal: request.signal }
    const chunks = await ai.models.generateContentStream({ model: 'gemini-2.5-flash', contents: finalPrompt, config })
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async pull (controller) {
        try {
          const { value, done } = await chunks.next()
          if (done) { return controller.close() }
          if (value.text) { controller.enqueue(encoder.encode(value.text)) }
        } catch {
          controller.error(new Error('Generování podkladů selhalo'))
        }
      },
      cancel () { return chunks.return() }
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  } catch {
    return new Response(null, { status: 502 })
  }
}
