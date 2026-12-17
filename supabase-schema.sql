-- Slick Lough competition schema. Idempotent, run in the Supabase SQL editor.

-- Tables

create table if not exists participants (
  username    text primary key,
  gender      text check (gender in ('F', 'M')),
  atelier     boolean default false not null, -- workshop attended → ×2 lottery points
  blacklisted boolean default false not null, -- excluded from lottery draws
  created_at  timestamptz default now() not null
);

-- Anti-flood cap
create or replace function enforce_participant_limit() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select count(*) from participants) >= 200 then
    raise exception 'Limite de 200 participants atteinte';
  end if;
  return new;
end $$;

drop trigger if exists participants_limit on participants;
create trigger participants_limit before insert on participants
  for each row execute function enforce_participant_limit();

-- Bouldering problems: points are split among everyone who topped
create table if not exists blocs (
  id        serial primary key,
  name      text not null,
  color     text not null default '',
  points    integer not null default 1000,
  photo_url text
);

create table if not exists results_trail (
  participant_username text primary key references participants(username) on delete cascade,
  position             integer check (position > 0),
  updated_at           timestamptz default now() not null
);

create table if not exists results_mario_kart (
  participant_username text primary key references participants(username) on delete cascade,
  position             integer check (position > 0),
  updated_at           timestamptz default now() not null
);

-- One row per participant × problem
create table if not exists results_blocs (
  participant_username text    references participants(username) on delete cascade,
  bloc_id              integer references blocs(id) on delete cascade,
  topped               boolean not null default false,
  primary key (participant_username, bloc_id)
);

-- Computed on demand by staff. vitesse = trail + mk, sportif = trail + blocs,
-- technique = mk + blocs, super_combine = all three
create table if not exists combined_rankings (
  category             text not null check (category in ('vitesse', 'sportif', 'technique', 'super_combine')),
  participant_username text not null references participants(username) on delete cascade,
  rank_value           numeric not null,
  position             integer not null,
  computed_at          timestamptz default now() not null,
  primary key (category, participant_username)
);

-- Manual blocs ranking, replaces the computed one when non-empty
create table if not exists blocs_override (
  participant_username text primary key references participants(username) on delete cascade,
  position             integer not null check (position > 0)
);

create table if not exists mk_registrations (
  participant_username text primary key references participants(username) on delete cascade,
  registered_at timestamptz default now() not null
);

-- MK bracket. id format: "W-{round}-{match_num}" | "L-{round}-{match_num}" | "F"
create table if not exists mk_matches (
  id         text primary key,
  bracket    text not null,          -- 'winners' | 'losers' | 'final'
  round      integer not null,
  match_num  integer not null,
  players    jsonb default '[]',     -- ["J1","J2",null,...] — null = TBD slot
  results    jsonb default '{}',     -- {"J1":1,"J2":2,...}
  status     text default 'pending', -- 'pending' | 'completed'
  advance_to text,                   -- match id for the qualifiers (null after final)
  drop_to    text                    -- match id for the eliminated (null = out)
);

-- Fills the first null slot across match_ids, in order, unless the player is
-- already there. The row lock keeps two referees validating at once from
-- overwriting each other.
create or replace function mk_fill_player(match_ids text[], player text)
returns text language plpgsql set search_path = public as $$
declare mid text; arr jsonb; idx integer;
begin
  if exists (select 1 from mk_matches where id = any(match_ids) and players ? player) then
    return null;
  end if;
  foreach mid in array match_ids loop
    select players into arr from mk_matches where id = mid for update;
    if arr is null then continue; end if;
    select (ord - 1)::int into idx
      from jsonb_array_elements(arr) with ordinality as t(elem, ord)
      where elem = 'null'::jsonb
      order by ord limit 1;
    if idx is not null then
      update mk_matches set players = jsonb_set(arr, array[idx::text], to_jsonb(player))
        where id = mid;
      return mid;
    end if;
  end loop;
  return null;
end $$;

create table if not exists lottery_winners (
  category        text primary key, -- 'trail','mk','blocs','vitesse','sportif','technique','super_combine'
  winner_username text
);

-- Keys: mk_phase, mk_format, gender_correction, lottery
create table if not exists competition_config (
  key   text primary key,
  value text not null
);

-- One shared Auth account per role (admin/arbitre/participant@slicklough.internal,
-- created in the dashboard), with the role in user_metadata
create or replace function current_app_role() returns text
language sql stable set search_path = public as $$
  select coalesce(auth.jwt() -> 'user_metadata' ->> 'role', 'anon')
$$;

-- Set by the admin's lock buttons
create table if not exists role_locks (
  role   text primary key check (role in ('participant', 'arbitre')),
  locked boolean not null default false
);
insert into role_locks (role, locked) values ('participant', false), ('arbitre', false)
  on conflict (role) do nothing;

create or replace function role_is_locked(r text) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select locked from role_locks where role = r), false)
$$;

-- Admin, or arbitre when unlocked
create or replace function is_staff() returns boolean
language sql stable set search_path = public as $$
  select current_app_role() = 'admin'
      or (current_app_role() = 'arbitre' and not role_is_locked('arbitre'))
$$;

-- Staff, or participant when unlocked
create or replace function can_write() returns boolean
language sql stable set search_path = public as $$
  select is_staff()
      or (current_app_role() = 'participant' and not role_is_locked('participant'))
$$;

-- Realtime
do $$ declare t text; begin
  foreach t in array array[
    'participants', 'results_trail', 'results_mario_kart', 'results_blocs',
    'blocs_override', 'combined_rankings', 'lottery_winners', 'competition_config',
    'mk_registrations', 'mk_matches', 'role_locks'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- RLS: anyone can read
do $$ declare t text; begin
  foreach t in array array[
    'participants', 'blocs', 'results_trail', 'results_mario_kart', 'results_blocs',
    'blocs_override', 'combined_rankings', 'lottery_winners', 'competition_config',
    'mk_registrations', 'mk_matches', 'role_locks'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', 'public read ' || t, t);
    execute format('create policy %I on %I for select using (true)', 'public read ' || t, t);
  end loop;
end $$;

-- Writes: results and MK registration for everyone logged in, the rest for staff
do $$ declare t text; begin
  foreach t in array array['results_trail', 'results_mario_kart', 'results_blocs', 'mk_registrations'] loop
    execute format('drop policy if exists %I on %I', 'role write ' || t, t);
    execute format('create policy %I on %I for all using (can_write()) with check (can_write())', 'role write ' || t, t);
  end loop;
  foreach t in array array['blocs', 'blocs_override', 'mk_matches', 'combined_rankings', 'competition_config'] loop
    execute format('drop policy if exists %I on %I', 'role write ' || t, t);
    execute format('create policy %I on %I for all using (is_staff()) with check (is_staff())', 'role write ' || t, t);
  end loop;
end $$;

drop policy if exists "role insert participants" on participants;
create policy "role insert participants" on participants for insert with check (can_write());
drop policy if exists "role update participants" on participants;
create policy "role update participants" on participants for update using (can_write()) with check (can_write());
drop policy if exists "admin delete participants" on participants;
create policy "admin delete participants" on participants for delete using (current_app_role() = 'admin');

drop policy if exists "role write lottery_winners" on lottery_winners;
create policy "role write lottery_winners" on lottery_winners for all
  using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

drop policy if exists "admin write role_locks" on role_locks;
create policy "admin write role_locks" on role_locks for all
  using (current_app_role() = 'admin') with check (current_app_role() = 'admin');

-- RLS can't protect a single column: a non-admin change to blacklisted is
-- silently reverted, the rest of the update goes through
create or replace function protect_blacklisted() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_app_role() <> 'admin' and new.blacklisted is distinct from old.blacklisted then
    new.blacklisted := old.blacklisted;
  end if;
  return new;
end $$;

drop trigger if exists participants_protect_blacklisted on participants;
create trigger participants_protect_blacklisted before update on participants
  for each row execute function protect_blacklisted();

-- Problem photos: public read, staff write
insert into storage.buckets (id, name, public) values ('blocs-photos', 'blocs-photos', true)
  on conflict (id) do nothing;

drop policy if exists "upload blocs-photos" on storage.objects;
drop policy if exists "delete blocs-photos" on storage.objects;
drop policy if exists "public read blocs-photos" on storage.objects;
create policy "public read blocs-photos" on storage.objects for select
  using (bucket_id = 'blocs-photos');
drop policy if exists "staff write blocs-photos" on storage.objects;
create policy "staff write blocs-photos" on storage.objects for all
  using (bucket_id = 'blocs-photos' and public.is_staff())
  with check (bucket_id = 'blocs-photos' and public.is_staff());

-- Sample problems, only on an empty table
do $$ begin
  if not exists (select 1 from blocs limit 1) then
    insert into blocs (name, color, points) values
      ('Problem 1', 'Yellow',      1000),
      ('Problem 2', 'Orange',      1000),
      ('Problem 3', 'Light green', 1000),
      ('Problem 4', 'Red',         1000),
      ('Problem 5', 'Dark green',  1000),
      ('Problem 6', 'Purple',      1000),
      ('Problem 7', 'Black',       1000);
  end if;
end $$;
