-- Never replace an active email webhook with an unconfigured one.
do $$
begin
  if exists (select 1 from pg_trigger where tgrelid = 'public.posts'::regclass and tgname = 'notify')
    and (select count(distinct name) from vault.decrypted_secrets
         where name in ('notify2_url', 'notify2_secret') and nullif(decrypted_secret, '') is not null) <> 2 then
    raise exception 'Set notify2_url and notify2_secret in Vault before replacing the notify webhook';
  end if;
end;
$$;

create table public.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 10 and 2048 and endpoint like 'https://%'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$')
);
create index push_devices_user on public.push_devices(user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.push_devices to authenticated;
grant select, delete on public.push_devices to service_role;
create policy "Manage own push devices" on public.push_devices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.get_notification_data(post_id int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', s.user_id, 'notification', s.notification, 'email', s.email,
    'email_address', case when s.email then u.email end
  )), '[]'::jsonb)
  from public.posts p
  join public.characters author on author.id = p.owner
  join public.games g on g.id = author.game and g.game_thread = p.thread
  join public.subscriptions s on s.game = g.id
  join public.profiles pr on pr.id = s.user_id
  join auth.users u on u.id = s.user_id
  where p.id = post_id and p.owner_type = 'character' and not p.moderated
    and s.user_id <> author.player and (s.email or s.notification)
    and (pr.last_activity is null or pr.last_activity < now() - interval '5 minutes')
    and exists (
      select 1 from public.characters c
      where c.game = g.id and c.player = s.user_id and c.accepted and c.state <> 'deleted'
        and (p.audience is null or c.id = any(p.audience))
    )
$$;
revoke all on function public.get_notification_data(int) from public, anon, authenticated;
grant execute on function public.get_notification_data(int) to service_role;

-- Read the post and its audience in the same snapshot, even after an edit.
create or replace function public.get_game_notification(post_id int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'recipients', public.get_notification_data(p.id),
    'content', p.content, 'audience', p.audience,
    'character', jsonb_build_object('id', c.id, 'name', c.name, 'portrait', c.portrait,
      'game', jsonb_build_object('id', g.id, 'name', g.name))
  )
  from public.posts p
  join public.characters c on c.id = p.owner
  join public.games g on g.id = c.game and g.game_thread = p.thread
  where p.id = post_id and p.owner_type = 'character' and not p.moderated
$$;
revoke all on function public.get_game_notification(int) from public, anon, authenticated;
grant execute on function public.get_game_notification(int) to service_role;

-- Set notify2_url and notify2_secret in Vault before migrating.
create or replace function public.notify_game_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  secret text;
  target text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify2_secret';
  select decrypted_secret into target from vault.decrypted_secrets where name = 'notify2_url';
  if nullif(secret, '') is null or nullif(target, '') is null then
    raise warning 'Missing notify2 configuration, skipping notification';
    return new;
  end if;
  perform net.http_post(
    url := target,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret),
    body := jsonb_build_object('record', jsonb_build_object('id', new.id, 'owner_type', new.owner_type)),
    timeout_milliseconds := 15000
  );
  return new;
end;
$$;
revoke all on function public.notify_game_post() from public, anon, authenticated;
drop trigger if exists notify on public.posts;
create trigger notify after insert on public.posts for each row
when (new.owner_type = 'character') execute function public.notify_game_post();
