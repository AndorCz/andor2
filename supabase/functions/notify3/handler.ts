import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendPush } from './push.ts'

export async function notify (req: Request) {
  const secret = req.headers.get('x-notify-secret')
  if (!secret) return new Response('Unauthorized', { status: 401 })
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  try {
    const { post_id: postId } = await req.json()
    if (!Number.isInteger(postId)) return new Response('Invalid post', { status: 400 })
    const url = Deno.env.get('SUPABASE_URL')!
    const supabase = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data, error } = await supabase.rpc('get_push_notification', { post_id: postId, webhook_secret: secret })
    if (error?.code === '42501') return new Response('Unauthorized', { status: 401 })
    if (error) throw error
    if (!data?.recipients?.length) return new Response('No users to notify')

    const { recipients, gameId, title, characterId, characterName, portrait } = data
    const icon = portrait ? `${url}/storage/v1/object/public/portraits/${characterId}.jpg?hash=${encodeURIComponent(portrait)}` : '/default_char.jpg'
    await sendPush(supabase, recipients, { gameId, title, body: `Nový příspěvek od postavy ${characterName}`, icon })
    return new Response('Notifications processed')
  } catch {
    console.error('Push delivery failed')
    return new Response('Push delivery failed', { status: 500 })
  }
}
