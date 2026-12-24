import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('push recipients, webhook and device ownership', { skip: !process.env.PUSH_TEST_PGLITE }, async () => {
  const { PGlite } = await import(process.env.PUSH_TEST_PGLITE)
  const db = new PGlite()
  const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('request.jwt.claim.sub')::uuid $$;
      grant usage on schema auth to authenticated;
      create table auth.users (id uuid primary key, email text);
      create table profiles (id uuid primary key, last_activity timestamptz);
      create table games (id int, game_thread int, name text);
      create table characters (id uuid, game int, player uuid, accepted boolean, state text, name text, portrait text);
      create table subscriptions (user_id uuid, game int, notification boolean, email boolean);
      create table posts (id int, owner uuid, owner_type text, thread int, moderated boolean, audience uuid[], content text);
      create schema vault;
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('notify3_secret', 'secret'), ('notify3_url', 'https://example.invalid');
      create schema net;
      create table requests (headers jsonb, body jsonb);
      create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns void language sql as $$
        insert into public.requests values ($2, $3)
      $$;
      insert into games values (1, 10);
      insert into profiles select lpad(i::text, 32, '0')::uuid, null from generate_series(1, 6) i;
      update profiles set last_activity = now() where id = '${id(4)}';
      insert into auth.users select id, 'test@example.org' from profiles;
      insert into subscriptions select id, 1, true, id <> '${id(3)}' from profiles;
      insert into characters select id, 1, id, id <> '${id(5)}', case when id = '${id(6)}' then 'deleted' else 'alive' end from profiles;
      insert into characters values ('${id(7)}', 1, '${id(2)}', true, 'alive');
    `)
    const migration = await readFile(new URL('../supabase/migrations/20261224121614_web_push.sql', import.meta.url), 'utf8')
    await db.exec(`
      create function old_notify() returns trigger language plpgsql as $$ begin return new; end $$;
      create trigger notify after insert on posts for each row execute function old_notify();
      create function get_notification_data(int) returns int language sql as $$ select 42 $$;
    `)
    await db.exec(migration)
    await db.exec(await readFile(new URL('../supabase/migrations/20261224130610_push_game_visibility.sql', import.meta.url), 'utf8'))
    const rows = async sql => (await db.query(sql)).rows
    assert.equal((await rows('select get_notification_data(1) as value'))[0].value, 42)
    assert.equal((await rows("select 1 from pg_trigger where tgname = 'notify'")).length, 1)
    await db.exec(`insert into posts values (9, '${id(1)}', 'character', 10, false, null)`)
    assert.equal((await rows('select * from requests')).length, 0)
    await db.exec('update subscriptions set web_push = true')
    await db.exec(`insert into posts values (1, '${id(1)}', 'character', 10, false, null), (2, '${id(1)}', 'user', 10, false, null)`)
    const recipients = async () => (await rows("select get_push_notification(1, 'secret') as message"))[0].message?.recipients || []
    await assert.rejects(db.exec("select get_push_notification(1, 'wrong')"), /Invalid webhook credential/)
    const requests = await rows('select * from requests')
    assert.equal(requests.length, 1)
    assert.equal(requests[0].headers['x-notify-secret'], 'secret')
    assert.equal(requests[0].body.post_id, 1)
    assert.deepEqual((await recipients()).sort(), [id(2), id(3), id(4)])
    await db.exec(`update posts set audience = array['${id(3)}']::uuid[]`)
    assert.deepEqual(await recipients(), [id(3)])
    await db.exec('update posts set thread = 11')
    assert.deepEqual(await recipients(), [])
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${id(1)}'`)
    await assert.rejects(db.exec("select get_push_notification(1, 'secret')"), /permission denied/)

    await db.exec("insert into push_devices(endpoint, p256dh, auth) values ('https://example.invalid', repeat('a',87), repeat('b',22))")
    assert.equal((await rows('select * from push_devices'))[0].user_id, id(1))
    const device = (await rows('select id from push_devices'))[0].id
    const view = (tab, game, seq) => db.query('select set_push_game_view($1, $2, $3, $4)', [device, id(tab), game, seq])
    const views = async () => (await rows('select game_views from push_devices'))[0].game_views
    await view(8, 67, 1)
    await view(9, 67, 1)
    await view(8, null, 3)
    await view(8, 67, 2)
    assert.equal((await views())[id(8)].game, null)
    assert.equal((await views())[id(9)].game, 67)
    await assert.rejects(db.exec(`update push_devices set user_id = '${id(2)}'`), /row-level security/)
    await db.exec(`set request.jwt.claim.sub = '${id(2)}'`)
    assert.deepEqual(await rows('select * from push_devices'), [])
    assert.deepEqual(await rows('delete from push_devices returning id'), [])
    await view(9, null, 2)
    await db.exec(`set request.jwt.claim.sub = '${id(1)}'`)
    assert.equal((await views())[id(9)].game, 67)
  } finally {
    await db.close()
  }
})
