-- Apply before deploying the multiplayer Edge Function and web client.
-- The old public rooms table contains secrets. Remove client access to it.
do $$
begin
  if to_regclass('public.rooms') is not null then
    revoke all on table public.rooms from anon, authenticated;
  end if;
end $$;

create schema if not exists houseparty_private;
revoke all on schema houseparty_private from public, anon, authenticated;

create table if not exists houseparty_private.rooms (
  code text primary key,
  version bigint not null default 0,
  document jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists houseparty_private.rate_limits (
  actor uuid not null,
  bucket bigint not null,
  requests integer not null,
  primary key (actor, bucket)
);
revoke all on all tables in schema houseparty_private from public, anon, authenticated;

create or replace function public.hp_rate_limit(actor_id uuid, cost integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into houseparty_private.rate_limits(actor, bucket, requests)
  values (actor_id, floor(extract(epoch from now()) / 60)::bigint, greatest(1, least(cost, 30)))
  on conflict (actor, bucket) do update set requests = houseparty_private.rate_limits.requests + excluded.requests
  returning requests into n;
  delete from houseparty_private.rate_limits where bucket < floor(extract(epoch from now()) / 60)::bigint - 10;
  return n <= 180;
end $$;

create or replace function public.hp_read_room(room_code text)
returns jsonb language sql security definer set search_path = '' as $$
  select jsonb_build_object('version', version, 'document', document)
  from houseparty_private.rooms where code = room_code and updated_at > now() - interval '24 hours'
$$;

-- expected_version = -1 creates a room. Other writes use compare-and-swap.
create or replace function public.hp_write_room(room_code text, expected_version bigint, new_document jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare old_room jsonb; changed boolean;
begin
  if expected_version = -1 then
    insert into houseparty_private.rooms(code, document) values (room_code, new_document)
    on conflict do nothing;
    changed := found;
    if changed then
      delete from houseparty_private.rooms where updated_at < now() - interval '24 hours';
    end if;
  else
    select document -> 'room' into old_room from houseparty_private.rooms
      where code = room_code and version = expected_version for update;
    if not found then return false; end if;
    update houseparty_private.rooms set document = new_document, version = version + 1, updated_at = now()
      where code = room_code and version = expected_version;
    changed := found;
  end if;
  if changed and (expected_version = -1 or old_room is distinct from new_document -> 'room') then
    -- Notification only. Player views are fetched through the authenticated function.
    perform realtime.send('{}'::jsonb, 'room_changed', 'houseparty:' || room_code, true);
  end if;
  return changed;
end $$;

create or replace function public.hp_can_receive(topic_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from houseparty_private.rooms r
    where topic_name = 'houseparty:' || r.code
      and r.updated_at > now() - interval '24 hours'
      and not coalesce((r.document ->> 'closed')::boolean, false)
      and exists (select 1 from jsonb_array_elements(r.document -> 'room' -> 'players') p
        where p ->> 'id' = (select auth.uid())::text)
  )
$$;

revoke all on function public.hp_rate_limit(uuid, integer) from public, anon, authenticated;
revoke all on function public.hp_read_room(text) from public, anon, authenticated;
revoke all on function public.hp_write_room(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.hp_rate_limit(uuid, integer), public.hp_read_room(text),
  public.hp_write_room(text, bigint, jsonb) to service_role;
revoke all on function public.hp_can_receive(text) from public, anon;
grant execute on function public.hp_can_receive(text) to authenticated;

drop policy if exists "houseparty members receive notifications" on realtime.messages;
create policy "houseparty members receive notifications" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast' and public.hp_can_receive((select realtime.topic())));
