import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendEmail } from '../_shared/resend.ts'
import { sendPush } from './push.ts'

type Recipient = { user_id: string, notification: boolean, email: boolean, email_address: string | null }

type GameNotification = {
  recipients: Recipient[]
  content: string
  audience: string[] | null
  character: { id: string, name: string, portrait: string | null, game: { id: number, name: string } }
}

export async function notify (req: Request) {
  const secret = Deno.env.get('NOTIFY2_SECRET')
  if (!secret || req.headers.get('x-notify-secret') !== secret) return new Response('Unauthorized', { status: 401 })
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  try {
    const { record } = await req.json()
    if (!Number.isInteger(record?.id)) return new Response('Invalid record', { status: 400 })
    if (record.owner_type !== 'character') return new Response('Skipped')

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data, error } = await supabase.rpc('get_game_notification', { post_id: record.id })
    if (error) throw error
    if (!data?.recipients.length) return new Response('No users to notify')
    const { recipients, character, content, audience }: GameNotification = data

    const emailList = recipients.flatMap(user => user.email && user.email_address ? [user.email_address] : [])
    const pushUsers = recipients.filter(user => user.notification).map(user => user.user_id)
    const icon = character.portrait ? `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/portraits/${character.id}.jpg?hash=${encodeURIComponent(character.portrait)}` : 'https://andor2.cz/default_char.jpg'
    const subject = `${character.game.name}: Nový příspěvek ve hře`
    const htmlBody = `<div style='background-color: #2b2827; color: #c4b6ab; padding: 20px' bgcolor='#2b2827'>
      <table width='100%'>
        <tr>
          <td style='padding-right: 10px; width: 100px;' valign='top'><img src='${icon}' style='width: 100px' /></td>
          <td style='color: #c4b6ab; background-color: #33302f' bgcolor='#33302f' valign='top'>
            <div style='padding: 5px 15px; border-bottom: 1px #2b2827 solid'>
              <span style='font-size: 16px; color: #968ebd; font-weight: bold;'>${character.name}</span>
              ${audience ? ' (soukromý příspěvek)' : ''}
            </div>
            <div style='padding: 15px; font-size: 16px'>${content}</div>
          </td>
        </tr>
      </table>
      <p>
        <a href='https://andor2.cz/game/${character.game.id}?tab=game&tool=post' style='display: block; width: 150px; font-size: 20px; font-weight: bold; padding: 10px 20px; border-radius: 8px; text-align: center; color: #c4b6ab; background-color: #634b41; text-decoration: none; margin: auto;'>Otevřít hru</a>
      </p>
    </div>`
    const textBody = `${character.name}${audience ? ' (soukromý příspěvek)' : ''}\n\n${content}\n\nOtevřít hru: https://andor2.cz/game/${character.game.id}?tab=game&tool=post`
    const message = { gameId: character.game.id, title: character.game.name, body: `Nový příspěvek od postavy ${character.name}`, icon }
    const [email, push] = await Promise.allSettled([
      emailList.length ? sendEmail(supabase, { to: emailList, subject, html: htmlBody, text: textBody }, `notify/${record.id}`) : null,
      sendPush(supabase, pushUsers, message)
    ])
    if (push.status === 'rejected') console.error('Push delivery failed')
    if (email.status === 'rejected') console.error('Email delivery failed')
    if (email.status === 'rejected' || push.status === 'rejected') return new Response('Delivery failed', { status: 502 })
    return new Response('Notifications processed')
  } catch {
    console.error('Notification processing failed')
    return new Response('Notification processing failed', { status: 500 })
  }
}
