set local lock_timeout = '2s';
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

-- Legacy subscriptions.notification can already be true without a Web Push opt-in.
alter table public.subscriptions add column web_push boolean not null default false;

create function public.get_push_notification(post_id int, webhook_secret text) returns jsonb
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
        join public.profiles pr on pr.id = s.user_id
        join public.characters c on c.game = s.game and c.player = s.user_id
        where s.game = g.id and s.web_push and s.user_id <> author.player
          and (pr.last_activity is null or pr.last_activity < now() - interval '5 minutes')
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

-- Independent of the existing notify trigger and notify2 email delivery.
create function public.notify3() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  secret text;
  target text;
begin
  if not exists (
    select 1 from public.games g join public.subscriptions s on s.game = g.id
    where g.game_thread = new.thread and s.web_push
  ) then
    return new;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify3_secret';
  select decrypted_secret into target from vault.decrypted_secrets where name = 'notify3_url';
  if nullif(secret, '') is null or nullif(target, '') is null then
    return new;
  end if;
  perform net.http_post(
    url := target,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', secret),
    body := jsonb_build_object('post_id', new.id),
    timeout_milliseconds := 15000
  );
  return new;
exception when others then
  -- Push delivery must never roll back a game post.
  raise warning 'notify3 queue failed (%)', sqlstate;
  return new;
end;
$$;
revoke all on function public.notify3() from public, anon, authenticated;
create trigger notify3 after insert on public.posts for each row
when (new.owner_type = 'character' and not new.moderated) execute function public.notify3();
