set local lock_timeout = '2s';
alter table public.push_devices add column game_views jsonb not null default '{}'
  check (jsonb_typeof(game_views) = 'object' and length(game_views::text) <= 32768);

-- Each tab renews its own short lease. A sequence number prevents a late heartbeat
-- from overwriting a newer hide event. Expired entries disappear on the next update.
create function public.set_push_game_view(device_id uuid, tab_id uuid, game_id int, seq bigint)
returns void language sql security invoker set search_path = '' as $$
  update public.push_devices d
  set game_views = coalesce((
    select jsonb_object_agg(key, value) from jsonb_each(d.game_views)
    where value->'until' > to_jsonb(extract(epoch from now()))
  ), '{}'::jsonb) || jsonb_build_object(tab_id::text, jsonb_build_object(
    'game', game_id, 'seq', seq, 'until', extract(epoch from now()) + 30
  ))
  where d.id = device_id and d.user_id = (select auth.uid())
    and coalesce(d.game_views->(tab_id::text)->'seq', '0'::jsonb) < to_jsonb(seq)
$$;
revoke all on function public.set_push_game_view(uuid, uuid, int, bigint) from public, anon;
grant execute on function public.set_push_game_view(uuid, uuid, int, bigint) to authenticated;

create or replace function public.get_push_notification(post_id int, webhook_secret text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from vault.decrypted_secrets where name = 'notify3_secret'
      and decrypted_secret = nullif(webhook_secret, '')
  ) then
    raise insufficient_privilege using message = 'Invalid webhook credential';
  end if;
  return (
    select jsonb_build_object(
      'gameId', g.id, 'title', g.name, 'characterId', author.id,
      'characterName', author.name, 'portrait', author.portrait,
      'recipients', (
        select jsonb_agg(distinct s.user_id)
        from public.subscriptions s
        join public.characters c on c.game = s.game and c.player = s.user_id
        where s.game = g.id and s.web_push and s.user_id <> author.player
          and c.accepted and c.state <> 'deleted'
          and (p.audience is null or c.id = any(p.audience))
      )
    )
    from public.posts p
    join public.characters author on author.id = p.owner
    join public.games g on g.id = author.game and g.game_thread = p.thread
    where p.id = post_id and p.owner_type = 'character' and not p.moderated
  );
end;
$$;
revoke all on function public.get_push_notification(int, text) from public, anon, authenticated;
grant execute on function public.get_push_notification(int, text) to service_role;
