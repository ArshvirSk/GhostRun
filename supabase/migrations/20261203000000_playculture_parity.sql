-- PlayCulture Parity Migration: Nearby Public Lobbies, Saved Arenas & Co-Host Delegation

-- 1. Schema additions on public.games
alter table public.games
  add column if not exists is_public boolean not null default false,
  add column if not exists co_host_ids uuid[] not null default '{}';

create index if not exists idx_games_public_lobby
  on public.games (status, is_public)
  where status = 'lobby' and is_public = true;

-- 2. Organiser authorization helper (primary host or promoted co-host)
create or replace function public.is_game_organiser(p_game_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select exists (
    select 1
    from public.games g
    where g.id = p_game_id
      and (
        g.host_id = p_user_id
        or p_user_id = any(coalesce(g.co_host_ids, '{}'))
      )
  );
$$;

revoke all on function public.is_game_organiser(uuid, uuid) from public, anon;
grant execute on function public.is_game_organiser(uuid, uuid) to authenticated;

-- 3. Saved Arenas (reusable host geofences)
create table if not exists public.saved_arenas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 64),
  area_center extensions.geography(Point, 4326) not null,
  area_radius_m integer not null check (area_radius_m between 100 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_arenas_owner on public.saved_arenas (owner_id, created_at desc);

alter table public.saved_arenas enable row level security;

drop policy if exists "saved_arenas_select_own" on public.saved_arenas;
create policy "saved_arenas_select_own" on public.saved_arenas
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "saved_arenas_insert_own" on public.saved_arenas;
create policy "saved_arenas_insert_own" on public.saved_arenas
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "saved_arenas_delete_own" on public.saved_arenas;
create policy "saved_arenas_delete_own" on public.saved_arenas
  for delete to authenticated using (owner_id = auth.uid());

create or replace function public.list_saved_arenas()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', sa.id,
      'name', sa.name,
      'latitude', extensions.st_y(sa.area_center::extensions.geometry),
      'longitude', extensions.st_x(sa.area_center::extensions.geometry),
      'radius_m', sa.area_radius_m,
      'created_at', sa.created_at
    ) order by sa.created_at desc)
    from public.saved_arenas sa
    where sa.owner_id = v_uid
  ), '[]'::jsonb);
end;
$$;

create or replace function public.save_arena(
  p_name text,
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_name text := trim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;
  if char_length(v_clean_name) < 2 or char_length(v_clean_name) > 64 then
    raise exception 'Arena name must be between 2 and 64 characters.';
  end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid coordinates.';
  end if;
  if p_radius_m not between 100 and 5000 then
    raise exception 'Radius must be between 100m and 5000m.';
  end if;

  insert into public.saved_arenas (owner_id, name, area_center, area_radius_m)
  values (
    v_uid,
    v_clean_name,
    extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
    p_radius_m
  )
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'name', v_clean_name,
    'latitude', p_lat,
    'longitude', p_lng,
    'radius_m', p_radius_m
  );
end;
$$;

create or replace function public.delete_saved_arena(p_arena_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;
  delete from public.saved_arenas where id = p_arena_id and owner_id = v_uid;
  return found;
end;
$$;

revoke all on function public.list_saved_arenas() from public, anon;
grant execute on function public.list_saved_arenas() to authenticated;
revoke all on function public.save_arena(text, double precision, double precision, integer) from public, anon;
grant execute on function public.save_arena(text, double precision, double precision, integer) to authenticated;
revoke all on function public.delete_saved_arena(uuid) from public, anon;
grant execute on function public.delete_saved_arena(uuid) to authenticated;

-- 4. Nearby Public Game Discovery RPC (strictly open lobbies, zero secret coordinates)
create or replace function public.list_nearby_public_games(
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 5000
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_user_geog extensions.geography;
  v_safe_radius integer := greatest(250, least(25000, coalesce(p_radius_m, 5000)));
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid coordinates.';
  end if;

  v_user_geog := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'code', g.code,
      'mode_id', g.mode_id,
      'host_name', coalesce(hp.display_name, 'Operative'),
      'area_radius_m', g.area_radius_m,
      'distance_m', round(extensions.st_distance(g.area_center, v_user_geog))::integer,
      'player_count', (
        select count(*)::integer from public.players p
        where p.game_id = g.id and p.status = 'active'
      ),
      'created_at', g.created_at
    ) order by extensions.st_distance(g.area_center, v_user_geog) asc, g.created_at desc)
    from public.games g
    left join public.profiles hp on hp.id = g.host_id
    where g.status = 'lobby'
      and g.is_public = true
      and g.created_at > now() - interval '6 hours'
      and extensions.st_dwithin(g.area_center, v_user_geog, v_safe_radius)
    limit 20
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_nearby_public_games(double precision, double precision, integer) from public, anon;
grant execute on function public.list_nearby_public_games(double precision, double precision, integer) to authenticated;

-- 5. Lobby visibility toggle & Co-Host promotion RPCs
create or replace function public.set_game_visibility(
  p_game_id uuid,
  p_is_public boolean
) returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games%rowtype;
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;
  select * into v_game from public.games where id = p_game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if not public.is_game_organiser(v_game.id, v_uid) then
    raise exception 'Only the host or a co-host can change visibility.';
  end if;
  if v_game.status not in ('lobby', 'target_selection') then
    raise exception 'Visibility can only be changed in the lobby.';
  end if;

  update public.games set is_public = coalesce(p_is_public, false) where id = v_game.id;
  return coalesce(p_is_public, false);
end;
$$;

create or replace function public.toggle_co_host(
  p_game_id uuid,
  p_target_user_id uuid
) returns uuid[]
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_game public.games%rowtype;
  v_next uuid[];
begin
  if v_uid is null then raise exception 'Authentication is required.'; end if;
  select * into v_game from public.games where id = p_game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if v_game.host_id <> v_uid then
    raise exception 'Only the primary host can manage co-hosts.';
  end if;
  if p_target_user_id = v_game.host_id then
    raise exception 'The primary host is already an organiser.';
  end if;
  if not exists (
    select 1 from public.players p
    where p.game_id = v_game.id and p.user_id = p_target_user_id and p.status <> 'left'
  ) then
    raise exception 'Target player must be active in this lobby.';
  end if;

  if p_target_user_id = any(coalesce(v_game.co_host_ids, '{}')) then
    v_next := array_remove(coalesce(v_game.co_host_ids, '{}'), p_target_user_id);
  else
    v_next := array_append(coalesce(v_game.co_host_ids, '{}'), p_target_user_id);
  end if;

  update public.games set co_host_ids = v_next where id = v_game.id;
  return v_next;
end;
$$;

revoke all on function public.set_game_visibility(uuid, boolean) from public, anon;
grant execute on function public.set_game_visibility(uuid, boolean) to authenticated;
revoke all on function public.toggle_co_host(uuid, uuid) from public, anon;
grant execute on function public.toggle_co_host(uuid, uuid) to authenticated;

-- 6. Update create_game to persist is_public from settings
create or replace function public.create_game(
  mode public.game_mode,
  lat double precision,
  lng double precision,
  radius_m integer default 600,
  settings jsonb default '{}'::jsonb
) returns table(game_id uuid, code text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  new_id uuid;
  new_code text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  attempt integer := 0;
  chosen_mode public.game_mode := create_game.mode;
  chosen_settings jsonb := coalesce(create_game.settings, '{}'::jsonb);
  chosen_roles text[] := '{}';
  chosen_modifiers text[] := '{}';
  chosen_params jsonb := coalesce(create_game.settings->'mode_params', '{}'::jsonb);
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  if not exists (select 1 from public.profiles where id = caller_id) then
    raise exception 'Create a profile before creating a game.';
  end if;
  if chosen_mode is null then raise exception 'Choose a game mode.'; end if;
  if create_game.lat not between -90 and 90 or create_game.lng not between -180 and 180 then
    raise exception 'Map centre coordinates are invalid.';
  end if;
  if create_game.radius_m not between 100 and 5000 then
    raise exception 'Area radius must be 100-5000 metres.';
  end if;
  if jsonb_typeof(chosen_params) <> 'object' then
    raise exception 'Mode parameters must be an object.';
  end if;

  if jsonb_typeof(chosen_settings->'roles') = 'array' then
    select coalesce(array_agg(value), '{}') into chosen_roles
    from jsonb_array_elements_text(chosen_settings->'roles') value;
  end if;
  if jsonb_typeof(chosen_settings->'modifiers') = 'array' then
    select coalesce(array_agg(value), '{}') into chosen_modifiers
    from jsonb_array_elements_text(chosen_settings->'modifiers') value;
  end if;

  perform public.assert_mode_config(chosen_mode::text, chosen_roles, chosen_modifiers);

  loop
    attempt := attempt + 1;
    new_code := '';
    for i in 1..4 loop
      new_code := new_code || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;
    exit when not exists (
      select 1 from public.games g
      where g.code = new_code and g.status not in ('ended', 'cancelled')
    );
    if attempt >= 20 then raise exception 'Could not allocate a game code. Try again.'; end if;
  end loop;

  insert into public.games (
    code, host_id, is_public, mode, mode_id, roles, modifiers, mode_params,
    area_center, area_radius_m,
    head_start_s, duration_s, ping_interval_s, tag_radius_m, target_radius_m,
    boundary_grace_s, boundary_penalty, ping_visible_s, ghost_mode
  ) values (
    new_code, caller_id, coalesce((chosen_settings->>'is_public')::boolean, false),
    chosen_mode, chosen_mode::text, chosen_roles, chosen_modifiers, chosen_params,
    extensions.st_setsrid(extensions.st_makepoint(create_game.lng, create_game.lat), 4326)::extensions.geography,
    create_game.radius_m,
    coalesce((chosen_settings->>'head_start_s')::integer, 180),
    coalesce((chosen_settings->>'duration_s')::integer, 2700),
    coalesce((chosen_settings->>'ping_interval_s')::integer, 150),
    coalesce((chosen_settings->>'tag_radius_m')::integer, 20),
    coalesce((chosen_settings->>'target_radius_m')::integer, 25),
    coalesce((chosen_settings->>'boundary_grace_s')::integer, 30),
    coalesce(chosen_settings->>'boundary_penalty', 'warn'),
    coalesce((chosen_settings->>'ping_visible_s')::integer, 10),
    coalesce(chosen_settings->>'ghost_mode', 'haunt')
  ) returning id into new_id;

  insert into public.players (game_id, user_id) values (new_id, caller_id);
  insert into public.events (game_id, type, payload)
    values (new_id, 'player_joined', jsonb_build_object('user_id', caller_id));
  return query select new_id, new_code;
exception
  when check_violation or invalid_text_representation then
    raise exception 'Game settings are invalid. Check the allowed ranges and try again.';
end;
$$;

-- 7. Update organiser-scoped RPCs to allow host or promoted co-hosts
create or replace function public.cancel_game(game_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;

  select * into current_game from public.games g
    where g.id = cancel_game.game_id
    for update;
  if not found then raise exception 'Game not found.'; end if;

  if not public.is_game_organiser(current_game.id, caller_id) then
    raise exception 'Only the host or a co-host can cancel the game.';
  end if;

  if current_game.status in ('ended', 'cancelled') then
    raise exception 'Game has already finished.';
  end if;

  update public.games g set
    status = 'cancelled',
    end_reason = 'host_cancelled',
    ended_at = now()
    where g.id = current_game.id;

  insert into public.events (game_id, type, payload)
  values (
    current_game.id,
    'game_cancelled',
    jsonb_build_object('cancelled_by', caller_id)
  );
end;
$$;

create or replace function public.kick_player(game_id uuid, player_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  target public.players%rowtype;
  game_host uuid;
  game_phase public.game_status;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  select g.host_id, g.status into game_host, game_phase
    from public.games g where g.id = kick_player.game_id for update;
  if game_phase is distinct from 'lobby' or not public.is_game_organiser(kick_player.game_id, caller_id) then
    raise exception 'Only the host or a co-host can remove players from a lobby.';
  end if;
  select * into target from public.players p
    where p.id = kick_player.player_id and p.game_id = kick_player.game_id and p.status <> 'left'
    for update;
  if not found then raise exception 'Player is not in this lobby.'; end if;
  if target.user_id = caller_id then raise exception 'An organiser cannot remove themselves.'; end if;
  if target.user_id = game_host then raise exception 'The primary host cannot be kicked.'; end if;
  update public.players set status = 'left', is_ready = false where id = target.id;
  update public.games set co_host_ids = array_remove(coalesce(co_host_ids, '{}'), target.user_id) where id = kick_player.game_id;
  insert into public.events (game_id, type, payload) values (
    kick_player.game_id,
    'player_left',
    jsonb_build_object('user_id', target.user_id, 'kicked', true)
  );
end;
$$;

create or replace function public.set_extraction_location(
  p_game_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 25
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  new_geog extensions.geography;
  v_radius integer := greatest(10, coalesce(p_radius_m, 25));
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  select * into current_game from public.games g where g.id = p_game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if not public.is_game_organiser(current_game.id, caller_id) then
    raise exception 'Only the host or a co-host can set the extraction location.';
  end if;
  if current_game.status not in ('lobby', 'target_selection') then
    raise exception 'Extraction location can only be set during setup.';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid GPS coordinates.';
  end if;
  new_geog := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography;
  if not extensions.st_dwithin(current_game.area_center, new_geog, current_game.area_radius_m) then
    raise exception 'Extraction location must be inside the play area.';
  end if;
  delete from public.entities e where e.game_id = p_game_id and e.kind = 'extraction';
  insert into public.entities (game_id, kind, geog, state, visible_to)
  values (p_game_id, 'extraction', new_geog, jsonb_build_object('radius_m', v_radius), 'all');
  return jsonb_build_object('success', true, 'latitude', p_lat, 'longitude', p_lng, 'radius_m', v_radius);
end;
$$;

create or replace function public.set_jail_location(
  game_id uuid,
  lat double precision,
  lng double precision,
  radius_m integer default 15
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  jail_geog extensions.geography;
  v_jail_radius_m integer;
  v_jail_id uuid;
begin
  select * into current_game from public.games g where g.id = set_jail_location.game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  if caller_id is not null and not public.is_game_organiser(current_game.id, caller_id) then
    raise exception 'Only the host or a co-host can place the jail.';
  end if;
  if current_game.status not in ('lobby', 'target_selection') then
    raise exception 'The jail can only be placed before the round starts.';
  end if;
  if current_game.mode_id <> 'jailbreak' then
    raise exception 'This game is not in Jailbreak mode.';
  end if;
  if lat is null or lng is null or lat not between -90 and 90 or lng not between -180 and 180 then
    raise exception 'Invalid coordinates for jail location.';
  end if;
  jail_geog := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  if extensions.st_distance(jail_geog, current_game.area_center) > current_game.area_radius_m then
    raise exception 'The jail must be placed inside the play area.';
  end if;
  v_jail_radius_m := coalesce(radius_m, (current_game.mode_params->'jailbreak'->>'jail_radius_m')::integer, 15);
  delete from public.entities e where e.game_id = current_game.id and e.kind = 'jail';
  insert into public.entities (game_id, kind, geog, visible_to, state)
  values (current_game.id, 'jail', jail_geog, 'all', jsonb_build_object('radius_m', v_jail_radius_m))
  returning id into v_jail_id;
  insert into public.events (game_id, type, audience, payload)
  values (current_game.id, 'jail_placed', 'all', jsonb_build_object('jail_id', v_jail_id, 'latitude', lat, 'longitude', lng, 'radius_m', v_jail_radius_m));
  return jsonb_build_object('success', true, 'jail_id', v_jail_id, 'latitude', lat, 'longitude', lng, 'radius_m', v_jail_radius_m);
end;
$$;

create or replace function public.set_target(
  game_id uuid,
  lat double precision,
  lng double precision
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  caller_player public.players%rowtype;
  current_game public.games%rowtype;
  point geography;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  select * into current_game from public.games g where g.id = set_target.game_id for update;
  if not found then raise exception 'Game not found.'; end if;
  select * into caller_player from public.players p
    where p.game_id = set_target.game_id and p.user_id = caller_id and p.status <> 'left';
  if (coalesce(caller_player.team::text, '') <> 'runner' and not public.is_game_organiser(current_game.id, caller_id)) then
    raise exception 'Only runners or an organiser can choose the secret target.';
  end if;
  if current_game.mode <> 'classic_chase' then
    raise exception 'This game mode has no target.';
  end if;
  if current_game.status not in ('lobby', 'target_selection') then
    raise exception 'The target is locked once the round starts.';
  end if;
  if set_target.lat not between -90 and 90 or set_target.lng not between -180 and 180 then
    raise exception 'Target coordinates are invalid.';
  end if;
  point := extensions.st_setsrid(extensions.st_makepoint(set_target.lng, set_target.lat), 4326)::extensions.geography;
  if extensions.st_distance(point, current_game.area_center) > current_game.area_radius_m then
    raise exception 'The target must be inside the play area.';
  end if;
  insert into public.targets (game_id, geog, set_by, set_at)
  values (set_target.game_id, point, coalesce(caller_player.id, (select id from public.players where game_id = set_target.game_id limit 1)), now())
  on conflict on constraint targets_pkey do update
    set geog = excluded.geog, set_by = excluded.set_by, set_at = excluded.set_at;
  insert into public.events (game_id, type, audience) values (set_target.game_id, 'target_set', 'runner');
  return jsonb_build_object('longitude', set_target.lng, 'latitude', set_target.lat);
end;
$$;

-- 8. Organiser-aware start_game
CREATE OR REPLACE FUNCTION public.start_game(game_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
#variable_conflict use_column
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  active_runners integer;
  active_hunters integer;
  field_runners integer;
  field_hunters integer;
  unassigned integer;
  active_total integer;
  safe_zone_count integer;
  missing_consent integer;
  countdown_ends timestamptz;
  live_starts timestamptz;
  round_ends timestamptz;
  chosen_vip_id uuid;
  chosen_agent_id uuid;
  agent_charges integer;
  agent_cooldown integer;
  chosen_carrier_id uuid;
  v_pulse_int integer;
  v_new_mode_params jsonb;
  v_gm_interval integer;
  v_gm_max integer;
begin
  if caller_id is null then
    raise exception 'Authentication is required.';
  end if;

  select * into current_game
    from public.games g
    where g.id = start_game.game_id
    for update;

  if not found then
    raise exception 'Game not found.';
  end if;

  if not public.is_game_organiser(current_game.id, caller_id) then
    raise exception 'Only the host or a co-host can start the round.';
  end if;

  if current_game.status not in ('lobby', 'target_selection') then
    raise exception 'This game has already started.';
  end if;

  -- Target requirement verified below via exists (select 1 from public.targets)

  perform public.assert_mode_config(
    current_game.mode_id, current_game.roles, current_game.modifiers
  );

  -- For Jailbreak mode, jail must be placed before start
  if current_game.mode_id = 'jailbreak' then
    if not exists (select 1 from public.entities e where e.game_id = current_game.id and e.kind = 'jail') then
      raise exception 'Place the jail before starting the round.';
    end if;
  end if;

  -- For Relay Heist mode, extraction point must be placed before start
  if current_game.mode_id = 'relay_heist' then
    if not exists (select 1 from public.entities e where e.game_id = current_game.id and e.kind in ('extraction', 'extraction_point')) then
      raise exception 'Place the extraction point before starting the round.';
    end if;
  end if;

  -- For Ghost Duel mode, enforce correct team assignment for solo player based on variant
  if current_game.mode_id = 'ghost_duel' then
    update public.players
    set team = case when coalesce(current_game.mode_params->'ghost_duel'->>'variant', 'time_trial') = 'mirror_chase' then 'hunter'::public.team_type else 'runner'::public.team_type end
    where players.game_id = current_game.id and players.status = 'active';
  end if;

  select count(*) filter (where p.team = 'runner'),
         count(*) filter (where p.team = 'hunter'),
         count(*) filter (where p.team = 'runner' and not p.is_remote),
         count(*) filter (where p.team = 'hunter' and not p.is_remote),
         count(*) filter (where p.team = 'unassigned'),
         count(*)
    into active_runners, active_hunters, field_runners, field_hunters, unassigned, active_total
    from public.players p
    where p.game_id = current_game.id and p.status = 'active';

  if current_game.mode_id = 'assassin_ring' then
    if active_total < 3 then
      raise exception 'Assassin Ring requires at least 3 players to form a ring.';
    end if;

    update public.players p
      set team = 'solo'
      where p.game_id = current_game.id and p.status = 'active';

    delete from public.ring_assignments ra where ra.game_id = current_game.id;
    delete from public.entities e where e.game_id = current_game.id and e.kind = 'safe_zone';

    select count(*) into safe_zone_count from public.entities e where e.game_id = current_game.id and e.kind = 'safe_zone';
    if safe_zone_count < 2 then
      insert into public.entities (game_id, kind, geog, state, visible_to)
      values
        (current_game.id, 'safe_zone',
         extensions.st_project(current_game.area_center, current_game.area_radius_m * 0.45, radians(0)),
         jsonb_build_object('zone_index', 1, 'radius_m', 20), 'all'),
        (current_game.id, 'safe_zone',
         extensions.st_project(current_game.area_center, current_game.area_radius_m * 0.45, radians(180)),
         jsonb_build_object('zone_index', 2, 'radius_m', 20), 'all');
    end if;

    with shuffled as (
      select p.id,
             row_number() over (order by random()) as rn,
             count(*) over () as total
      from public.players p
      where p.game_id = current_game.id and p.status = 'active'
    ),
    ring as (
      select s1.id as hunter_id,
             s2.id as prey_id
      from shuffled s1
      join shuffled s2 on s2.rn = case when s1.rn = s1.total then 1 else s1.rn + 1 end
    )
    insert into public.ring_assignments (game_id, hunter_player_id, prey_player_id, status)
    select current_game.id, hunter_id, prey_id, 'active'
    from ring;

  elsif current_game.mode_id not in ('haunted_map', 'ghost_duel') then
    if active_runners = 0 or active_hunters = 0 then
      raise exception 'Assign at least one runner and one hunter before starting.';
    end if;
    if unassigned > 0 then
      raise exception 'Every player must choose a team before the round starts.';
    end if;
    -- Operator Role
    if field_runners = 0 then
      raise exception 'Cannot start game with only remote operator on runners team.';
    end if;
    if field_hunters = 0 then
      raise exception 'Cannot start game with only remote operator on hunters team.';
    end if;
  else
    if active_runners = 0 and active_hunters = 0 then
      raise exception 'Assign at least one player before starting.';
    end if;
  end if;

  if current_game.mode_id = 'classic_chase'
     and not exists (select 1 from public.targets t where t.game_id = current_game.id) then
    raise exception 'Runners must save the secret target first.';
  end if;

  select count(*) into missing_consent
    from public.players p
    where p.game_id = current_game.id and p.status = 'active' and p.share_trail is null;
  if missing_consent > 0 then
    raise exception 'Every player must choose whether to share their route before the round starts.';
  end if;

  -- VIP Escort: exactly 1 runner is VIP, other runners become bodyguard
  if 'vip' = any(current_game.roles) then
    select p.id into chosen_vip_id
    from public.players p
    where p.game_id = current_game.id and p.team = 'runner' and p.status = 'active' and not p.is_remote
    order by random()
    limit 1;

    if chosen_vip_id is not null then
      update public.players
      set secret_role = 'vip'
      where id = chosen_vip_id;

      update public.players
      set secret_role = 'bodyguard'
      where players.game_id = current_game.id and players.team = 'runner' and players.status = 'active' and players.id <> chosen_vip_id and not players.is_remote;
    else
      raise exception '%', jsonb_build_object(
        'error', jsonb_build_object(
          'role', 'vip',
          'reason', 'VIP Escort requires at least 2 active field runners (1 VIP + 1 bodyguard).'
        )
      );
    end if;
  end if;

  -- Double Agent assignment (exclude remote operators)
  if 'double_agent' = any(current_game.roles) and current_game.mode_id <> 'assassin_ring' then
    if field_hunters >= 2 then
      select p.id into chosen_agent_id
      from public.players p
      where p.game_id = current_game.id and p.team = 'hunter' and p.status = 'active' and not p.is_remote
      order by random()
      limit 1;

      agent_charges := coalesce((current_game.mode_params->'double_agent'->>'scramble_charges')::int, 1);
      agent_cooldown := coalesce((current_game.mode_params->'double_agent'->>'scramble_cooldown_s')::int, 120);

      update public.players
      set secret_role = 'agent',
          status_detail = jsonb_build_object(
            'scramble_available', true,
            'scramble_charges', agent_charges,
            'scramble_cooldown_s', agent_cooldown,
            'whisper_available', true
          )
      where id = chosen_agent_id;

      insert into public.events (game_id, type, target_player, audience, payload)
      values (
        current_game.id,
        'agent_assigned',
        chosen_agent_id,
        'hunter',
        jsonb_build_object('message', 'You are secretly working as the Double Agent.')
      );
    else
      current_game.roles := array_remove(current_game.roles, 'double_agent');
      update public.games set roles = current_game.roles where id = current_game.id;
      insert into public.events (game_id, type, audience, payload)
      values (
        current_game.id,
        'role_disabled',
        'all',
        jsonb_build_object(
          'role', 'double_agent',
          'reason', 'Double Agent requires at least 2 active field hunters.'
        )
      );
    end if;
  end if;

  -- Territory Pulse setup: spawn 7 sector zones and initialize mode parameters
  if current_game.mode_id = 'territory_pulse' then
    perform public.spawn_territory_zones(current_game.id);
    v_pulse_int := coalesce((current_game.mode_params->'territory_pulse'->>'pulse_interval_s')::int, 90);
    v_new_mode_params := coalesce(current_game.mode_params, '{}'::jsonb);
    v_new_mode_params := jsonb_set(
      v_new_mode_params,
      '{territory_pulse}',
      jsonb_build_object(
        'pulse_interval_s', v_pulse_int,
        'next_pulse_at', clock_timestamp() + make_interval(secs => 10 + current_game.head_start_s + v_pulse_int),
        'scores', jsonb_build_object('runner', 0, 'hunter', 0),
        'dominance_pct', 70,
        'consecutive_dominance', jsonb_build_object('runner', 0, 'hunter', 0)
      )
    );
    update public.games set mode_params = v_new_mode_params where id = current_game.id;
  end if;

  -- AI Game Master setup
  if 'ai_gm' = any(current_game.modifiers) then
    v_gm_interval := coalesce((current_game.mode_params->'ai_gm'->>'event_interval_s')::int, 180);
    v_gm_max := coalesce((current_game.mode_params->'ai_gm'->>'max_events')::int, 12);
    v_new_mode_params := coalesce(current_game.mode_params, '{}'::jsonb);
    v_new_mode_params := jsonb_set(
      v_new_mode_params,
      '{ai_gm}',
      jsonb_build_object(
        'event_interval_s', v_gm_interval,
        'max_events', v_gm_max,
        'event_count', 0,
        'next_event_at', clock_timestamp() + make_interval(secs => 10 + current_game.head_start_s + v_gm_interval),
        'shrink_scale', 1.0,
        'fog_ends_at', null,
        'last_event_type', null,
        'last_title', null,
        'last_narration', null
      )
    );
    update public.games set mode_params = v_new_mode_params where id = current_game.id;
  end if;

  -- Spawn NPC ghosts if in haunted_map or ghost_duel
  if current_game.mode_id in ('haunted_map', 'ghost_duel') then
    perform public.spawn_ghost_npcs(current_game.id);
  end if;

  -- Spawn drops if dead_drops modifier is active
  if 'dead_drops' = any(current_game.modifiers) then
    perform public.spawn_drops(current_game.id);
  end if;

  -- For Relay Heist mode, assign initial carrier with explicit 'status': 'carried'
  if current_game.mode_id = 'relay_heist' then
    select p.id into chosen_carrier_id
    from public.players p
    where p.game_id = current_game.id and p.team = 'runner' and p.status = 'active' and not p.is_remote
    order by random()
    limit 1;

    if chosen_carrier_id is not null then
      delete from public.entities e where e.game_id = current_game.id and e.kind = 'package';

      insert into public.entities (game_id, kind, team, geog, state, visible_to)
      values (
        current_game.id,
        'package',
        'runner',
        extensions.st_project(current_game.area_center, current_game.area_radius_m * 0.2, radians(45)),
        jsonb_build_object(
          'status', 'carried',
          'carrier_player_id', chosen_carrier_id,
          'handoff_pending_to', null,
          'handoff_expires_at', null,
          'cooldown_until', null,
          'next_carrier_ping_at', clock_timestamp() + make_interval(secs => greatest(10, current_game.ping_interval_s * 2 / 3))
        ),
        'runner'
      );

      update public.players
      set status_detail = jsonb_build_object('is_carrier', true)
      where id = chosen_carrier_id;

      insert into public.events (game_id, type, target_player, audience, payload)
      values (
        current_game.id,
        'carrier_assigned',
        chosen_carrier_id,
        'runner',
        jsonb_build_object('message', 'You are carrying the package! Reach the extraction point.')
      );
    end if;
  end if;

  -- If Hot & Cold modifier/mode is active, triple ping interval (capped at 900)
  if 'hot_cold' = any(current_game.modifiers) or current_game.mode_id = 'hot_cold' then
    current_game.ping_interval_s := least(900, current_game.ping_interval_s * 3);
  end if;

  countdown_ends := clock_timestamp() + interval '10 seconds';
  live_starts := countdown_ends + make_interval(secs => current_game.head_start_s);
  round_ends := live_starts + make_interval(secs => current_game.duration_s);

  update public.games g
    set status = 'countdown',
        head_start_at = countdown_ends,
        live_at = live_starts,
        ends_at = round_ends,
        ping_interval_s = current_game.ping_interval_s,
        next_ping_at = live_starts + make_interval(secs => current_game.ping_interval_s),
        ping_seq = 0
    where g.id = current_game.id;

  insert into public.events (game_id, type, payload)
    values (current_game.id, 'game_started', jsonb_build_object('status', 'countdown'));

  return jsonb_build_object(
    'status', 'countdown',
    'head_start_at', countdown_ends,
    'live_at', live_starts,
    'ends_at', round_ends,
    'next_ping_at', live_starts + make_interval(secs => current_game.ping_interval_s)
  );
end;
$function$
;

-- 9. Snapshot is_public & co_host_ids in get_game_state
CREATE OR REPLACE FUNCTION public.get_game_state(game_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
#variable_conflict use_column
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  mine public.players%rowtype;
  v_ghost_duel jsonb;
  v_territory_pulse jsonb;
  v_ai_gm jsonb;
  v_assassin_ring jsonb;
  v_relay_heist jsonb;
  v_vip_escort jsonb;
  v_fog_until timestamptz;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  if not public.is_member(game_id) then raise exception 'You are not a member of this game.'; end if;

  perform public.advance_game(get_game_state.game_id);

  select * into current_game from public.games g where g.id = get_game_state.game_id;
  select * into mine from public.players p where p.game_id = get_game_state.game_id and p.user_id = caller_id;

  -- Ghost duel snapshot
  v_ghost_duel := case
    when current_game.mode_id = 'ghost_duel' then jsonb_build_object(
      'variant', coalesce(current_game.mode_params->'ghost_duel'->>'variant', 'time_trial'),
      'target', (
        select jsonb_build_object(
          'id', e.id,
          'longitude', extensions.st_x(e.geog::extensions.geometry),
          'latitude', extensions.st_y(e.geog::extensions.geometry),
          'radius_m', coalesce((e.state->>'radius_m')::int, 20)
        )
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'target'
        limit 1
      ),
      'ghost', (
        select jsonb_build_object(
          'id', e.id,
          'longitude', extensions.st_x(e.geog::extensions.geometry),
          'latitude', extensions.st_y(e.geog::extensions.geometry),
          'duration_s', coalesce((e.state->>'duration_s')::int, 240),
          'elapsed_s', greatest(0, extract(epoch from (clock_timestamp() - current_game.live_at))::int),
          'total_length_m', coalesce((e.state->>'total_length_m')::real, 0),
          'path_wkt', e.state->>'path_wkt'
        )
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'ghost'
        limit 1
      )
    )
    else null
  end;

  -- Territory pulse snapshot
  v_territory_pulse := case
    when current_game.mode_id = 'territory_pulse' then jsonb_build_object(
      'pulse_seq', coalesce((current_game.mode_params->'territory_pulse'->>'pulse_seq')::int, 0),
      'pulse_interval_s', coalesce((current_game.mode_params->'territory_pulse'->>'pulse_interval_s')::int, 90),
      'next_pulse_at', current_game.mode_params->'territory_pulse'->>'next_pulse_at',
      'last_pulse_at', current_game.mode_params->'territory_pulse'->>'last_pulse_at',
      'scores', coalesce(current_game.mode_params->'territory_pulse'->'scores', jsonb_build_object('runner', 0, 'hunter', 0)),
      'dominance_pct', coalesce((current_game.mode_params->'territory_pulse'->>'dominance_pct')::int, 70),
      'zones', (
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'id', e.id,
            'name', coalesce(e.state->>'name', 'Sector'),
            'zone_index', coalesce((e.state->>'zone_index')::int, 0),
            'latitude', extensions.st_y(e.geog::extensions.geometry),
            'longitude', extensions.st_x(e.geog::extensions.geometry),
            'radius_m', coalesce((e.state->>'radius_m')::int, 60),
            'controller', e.state->>'controller',
            'contender', e.state->>'contender',
            'contender_pulses', coalesce((e.state->>'contender_pulses')::int, 0)
          ) order by (e.state->>'zone_index')::int asc
        ), '[]'::jsonb)
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'zone'
      )
    )
    else null
  end;

  -- AI GM snapshot
  v_fog_until := (current_game.mode_params->'ai_gm'->>'fog_active_until')::timestamptz;
  v_ai_gm := case
    when 'ai_gm' = any(current_game.modifiers) then jsonb_build_object(
      'is_active', true,
      'event_count', coalesce((current_game.mode_params->'ai_gm'->>'event_count')::int, 0),
      'max_events', coalesce((current_game.mode_params->'ai_gm'->>'max_events')::int, 12),
      'event_interval_s', coalesce((current_game.mode_params->'ai_gm'->>'event_interval_s')::int, 180),
      'last_event_type', current_game.mode_params->'ai_gm'->>'last_event_type',
      'last_title', current_game.mode_params->'ai_gm'->>'last_title',
      'last_narration', current_game.mode_params->'ai_gm'->>'last_narration',
      'last_event_at', current_game.mode_params->'ai_gm'->>'last_event_at',
      'next_event_at', current_game.mode_params->'ai_gm'->>'next_event_at',
      'fog_active', (v_fog_until is not null and v_fog_until > clock_timestamp()),
      'fog_ends_at', current_game.mode_params->'ai_gm'->>'fog_active_until'
    )
    else null
  end;

  -- Assassin ring snapshot
  v_assassin_ring := case
    when current_game.mode_id = 'assassin_ring' then jsonb_build_object(
      'my_prey', (
        select jsonb_build_object(
          'player_id', prey_p.id,
          'display_name', prey_pr.display_name,
          'color', prey_pr.color,
          'status', prey_p.status
        )
        from public.ring_assignments ra
        join public.players prey_p on prey_p.id = ra.prey_player_id
        join public.profiles prey_pr on prey_pr.id = prey_p.user_id
        where ra.game_id = current_game.id
          and ra.hunter_player_id = mine.id
          and ra.status = 'active'
      ),
      'hunter_proximity', (
        select case
          when hunter_pp.geog is null or my_pp.geog is null then 'none'
          when extensions.st_dwithin(hunter_pp.geog, my_pp.geog, 40) then 'close'
          when extensions.st_dwithin(hunter_pp.geog, my_pp.geog, 100) then 'near'
          else 'none'
        end
        from public.ring_assignments ra
        join public.player_positions hunter_pp on hunter_pp.player_id = ra.hunter_player_id
        left join public.player_positions my_pp on my_pp.player_id = mine.id
        where ra.game_id = current_game.id
          and ra.prey_player_id = mine.id
          and ra.status = 'active'
      ),
      'safe_zones', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', e.id,
          'zone_index', coalesce((e.state->>'zone_index')::int, 1),
          'longitude', extensions.st_x(e.geog::extensions.geometry),
          'latitude', extensions.st_y(e.geog::extensions.geometry),
          'radius_m', coalesce((e.state->>'radius_m')::int, 20)
        ))
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'safe_zone'
      ), '[]'::jsonb),
      'in_safe_zone', exists (
        select 1 from public.entities e
        join public.player_positions pp on pp.player_id = mine.id
        where e.game_id = current_game.id and e.kind = 'safe_zone'
          and extensions.st_dwithin(e.geog, pp.geog, coalesce((e.state->>'radius_m')::int, 20))
      ),
      'active_survivors', (
        select count(*) from public.players where game_id = current_game.id and status = 'active'
      )
    )
    else null
  end;

  -- Relay heist snapshot
  v_relay_heist := case
    when current_game.mode_id = 'relay_heist' then jsonb_build_object(
      'extraction', (
        select jsonb_build_object(
          'id', e.id,
          'latitude', extensions.st_y(e.geog::extensions.geometry),
          'longitude', extensions.st_x(e.geog::extensions.geometry),
          'radius_m', coalesce((e.state->>'radius_m')::int, 25)
        )
        from public.entities e
        where e.game_id = current_game.id and e.kind in ('extraction', 'extraction_point')
        limit 1
      ),
      'package', (
        select case
          when (e.state->>'status') = 'dropped' then
            jsonb_build_object(
              'status', 'dropped',
              'longitude', extensions.st_x(e.geog::extensions.geometry),
              'latitude', extensions.st_y(e.geog::extensions.geometry),
              'dropped_at', e.state->>'dropped_at',
              'securing_hunter_id', e.state->>'securing_hunter_id',
              'securing_started_at', e.state->>'securing_started_at'
            )
          when (e.state->>'status') = 'carried' and (e.state->>'handoff_pending_to') is not null then
            jsonb_build_object(
              'status', 'carried',
              'longitude', extensions.st_x(e.geog::extensions.geometry),
              'latitude', extensions.st_y(e.geog::extensions.geometry),
              'handoff_pending_to', e.state->>'handoff_pending_to',
              'handoff_expires_at', e.state->>'handoff_expires_at'
            )
          else
            jsonb_build_object(
              'status', 'carried'
            )
        end
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'package'
        limit 1
      ),
      'is_carrier', exists (
        select 1 from public.entities e
        where e.game_id = current_game.id and e.kind = 'package'
          and (e.state->>'carrier_player_id') = mine.id::text
          and (e.state->>'status') = 'carried'
      ),
      'handoff_pending_from', (
        select e.state->>'carrier_player_id'
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'package'
          and (e.state->>'handoff_pending_to') = mine.id::text
          and (e.state->>'handoff_expires_at')::timestamptz > clock_timestamp()
        limit 1
      )
    )
    else null
  end;

  -- VIP escort snapshot
  v_vip_escort := case
    when 'vip' = any(current_game.roles) then jsonb_build_object(
      'is_active', true,
      'vip_player_id', case
        when mine.team = 'runner' or current_game.status in ('ended', 'cancelled') then (
          select p.id from public.players p
          where p.game_id = current_game.id and p.team = 'runner' and p.secret_role = 'vip' and p.status = 'active'
          limit 1
        )
        else null
      end
    )
    else null
  end;

  return jsonb_build_object(
    'server_time', clock_timestamp(),
    'ghost_duel', v_ghost_duel,
    'territory_pulse', v_territory_pulse,
    'ai_gm', v_ai_gm,
    'assassin_ring', v_assassin_ring,
    'relay_heist', v_relay_heist,
    'vip_escort', v_vip_escort,
    'safety', jsonb_build_object(
      'is_paused', (current_game.status = 'paused'),
      'paused_at', current_game.mode_params->'safety'->>'paused_at',
      'paused_by', current_game.mode_params->'safety'->>'paused_by',
      'paused_by_name', (
        select pr.display_name from public.profiles pr
        where pr.id = (current_game.mode_params->'safety'->>'paused_by')::uuid
      ),
      'pause_reason', current_game.mode_params->'safety'->>'pause_reason',
      'pause_timeout_at', current_game.mode_params->'safety'->>'pause_timeout_at',
      'pre_pause_status', current_game.mode_params->'safety'->>'pre_pause_status',
      'vote_count', coalesce((current_game.mode_params->'safety'->>'vote_count')::int, 0),
      'votes_required', coalesce((current_game.mode_params->'safety'->>'votes_required')::int, 0),
      'pause_votes', coalesce(current_game.mode_params->'safety'->'pause_votes', '{}'::jsonb),
      'curfew_at', current_game.mode_params->'safety'->>'curfew_at',
      'is_night', (
        extract(hour from clock_timestamp() at time zone 'UTC') in (20, 21, 22, 23, 0, 1, 2, 3, 4, 5)
      ),
      'vehicle_warning', coalesce((mine.status_detail->>'vehicle_warning')::boolean, false)
    ),
    'game', jsonb_build_object(
      'id', current_game.id,
      'code', current_game.code,
      'host_id', current_game.host_id,
      'co_host_ids', current_game.co_host_ids,
      'is_public', current_game.is_public,
      'mode', current_game.mode,
      'mode_id', current_game.mode_id,
      'status', current_game.status,
      'area', jsonb_build_object(
        'latitude', extensions.st_y(current_game.area_center::extensions.geometry),
        'longitude', extensions.st_x(current_game.area_center::extensions.geometry),
        'radius_m', public.effective_radius_m(current_game.id),
        'base_radius_m', current_game.area_radius_m,
        'zone_stage', current_game.zone_stage,
        'zone_stage_count', array_length(public.zone_stage_values(current_game.id), 1),
        'shrinking', ('shrinking_zone' = any(current_game.modifiers) or (current_game.mode_params->'ai_gm'->>'shrink_scale') is not null)
      ),
      'ai_gm', v_ai_gm,
      'target_set', exists (select 1 from public.targets t where t.game_id = current_game.id),
      'ping_visible_s', current_game.ping_visible_s,
      'ghost_mode', current_game.ghost_mode,
      'roles', current_game.roles,
      'modifiers', current_game.modifiers,
      'duration_s', current_game.duration_s,
      'head_start_s', current_game.head_start_s,
      'ping_interval_s', current_game.ping_interval_s,
      'tag_radius_m', current_game.tag_radius_m,
      'target_radius_m', current_game.target_radius_m,
      'boundary_grace_s', current_game.boundary_grace_s,
      'boundary_penalty', current_game.boundary_penalty,
      'created_at', current_game.created_at,
      'head_start_at', current_game.head_start_at,
      'live_at', current_game.live_at,
      'ends_at', current_game.ends_at,
      'ended_at', current_game.ended_at,
      'winner', current_game.winner,
      'end_reason', current_game.end_reason,
      'ping_seq', current_game.ping_seq,
      'zone_announced', current_game.zone_announced,
      'rematch_game_id', current_game.rematch_game_id,
      'mode_params', current_game.mode_params,
      'next_ping_at', current_game.next_ping_at,
      'jail', (
        select jsonb_build_object(
          'id', e.id,
          'latitude', extensions.st_y(e.geog::extensions.geometry),
          'longitude', extensions.st_x(e.geog::extensions.geometry),
          'radius_m', coalesce((e.state->>'radius_m')::int, 15)
        )
        from public.entities e
        where e.game_id = current_game.id and e.kind = 'jail'
        limit 1
      ),
      'jail_rules', case
        when current_game.mode_id = 'jailbreak' then jsonb_build_object(
          'auto_release_s', coalesce((current_game.mode_params->'jailbreak'->>'auto_release_s')::int, 300),
          'release_hold_s', coalesce((current_game.mode_params->'jailbreak'->>'release_hold_s')::int, 10),
          'release_radius_m', coalesce((current_game.mode_params->'jailbreak'->>'release_radius_m')::int, 10)
        )
        else null
      end,
      'relay_heist', v_relay_heist,
      'vip_escort', v_vip_escort
    ),
    'my_player_id', mine.id,
    'my_team', mine.team,
    'my_position', (
      select jsonb_build_object(
        'player_id', pp.player_id,
        'longitude', extensions.st_x(pp.geog::extensions.geometry),
        'latitude', extensions.st_y(pp.geog::extensions.geometry),
        'accuracy_m', pp.accuracy_m,
        'heading', pp.heading,
        'speed_mps', pp.speed_mps,
        'recorded_at', pp.recorded_at,
        'in_bounds', extensions.st_dwithin(pp.geog, current_game.area_center, public.effective_radius_m(current_game.id)),
        'noise', pp.noise
      )
      from public.player_positions pp
      where pp.player_id = mine.id
    ),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'user_id', p.user_id,
        'display_name', pr.display_name,
        'color', pr.color,
        'team', p.team,
        'status', p.status,
        'is_ready', p.is_ready,
        'is_remote', p.is_remote,
        'secret_role', case
          when current_game.status in ('ended', 'cancelled') or p.id = mine.id then p.secret_role
          when 'vip' = any(current_game.roles) and mine.team = 'runner' and p.team = 'runner' then p.secret_role
          else null
        end
      ) order by p.joined_at asc)
      from public.players p
      join public.profiles pr on pr.id = p.user_id
      where p.game_id = current_game.id
        and p.status <> 'left'
    ), '[]'::jsonb),
    'target', case
      when (mine.team = 'runner' or current_game.status in ('ended', 'cancelled')) then (
        select jsonb_build_object(
          'latitude', extensions.st_y(t.geog::extensions.geometry),
          'longitude', extensions.st_x(t.geog::extensions.geometry),
          'radius_m', coalesce(current_game.target_radius_m, 25)
        )
        from public.targets t
        where t.game_id = current_game.id
        limit 1
      )
      else null
    end,
    'operator', jsonb_build_object(
      'is_operator', coalesce(mine.is_remote, false),
      'team', mine.team,
      'scan_cooldown_s', coalesce((
        select greatest(0, ceil(extract(epoch from (
          (pr.cooldowns->>'operator_scan')::timestamptz + interval '90 seconds' - clock_timestamp()
        ))))::int
        from public.player_resources pr
        where pr.player_id = mine.id
      ), 0)
    ),
    'scan_envelope', (
      select jsonb_build_object(
        'id', e.id,
        'latitude', extensions.st_y(e.geog::extensions.geometry),
        'longitude', extensions.st_x(e.geog::extensions.geometry),
        'radius_m', coalesce((e.state->>'radius_m')::int, 150),
        'expires_at', e.state->>'expires_at'
      )
      from public.entities e
      where e.game_id = current_game.id
        and e.kind = 'scan_envelope'
        and (e.visible_to = 'all' or e.visible_to = mine.team::text or e.team = mine.team::text)
        and (e.state->>'expires_at')::timestamptz > clock_timestamp()
      order by e.updated_at desc
      limit 1
    ),
    'markers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'label', e.state->>'label',
        'latitude', extensions.st_y(e.geog::extensions.geometry),
        'longitude', extensions.st_x(e.geog::extensions.geometry),
        'placed_at', e.updated_at
      ) order by e.updated_at asc)
      from public.entities e
      where e.game_id = current_game.id
        and e.kind = 'marker'
        and (e.visible_to = 'all' or e.visible_to = mine.team::text or e.team = mine.team::text)
    ), '[]'::jsonb),
    'teammates', case
      when mine.team = 'solo' then '[]'::jsonb
      else coalesce((
        select jsonb_agg(jsonb_build_object(
          'player_id', p.id,
          'user_id', p.user_id,
          'display_name', pr.display_name,
          'color', pr.color,
          'status', p.status,
          'is_remote', p.is_remote,
          'longitude', extensions.st_x(pp.geog::extensions.geometry),
          'latitude', extensions.st_y(pp.geog::extensions.geometry),
          'accuracy_m', pp.accuracy_m,
          'heading', pp.heading,
          'speed_mps', pp.speed_mps,
          'recorded_at', pp.recorded_at
        ))
        from public.players p
        join public.profiles pr on pr.id = p.user_id
        left join public.player_positions pp on pp.player_id = p.id
        where p.game_id = current_game.id
          and p.team = mine.team
          and p.id <> mine.id
          and p.status <> 'left'
      ), '[]'::jsonb)
    end,
    'pings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pi.id,
        'seq', pi.seq,
        'player_id', pi.player_id,
        'longitude', extensions.st_x(pi.geog::extensions.geometry),
        'latitude', extensions.st_y(pi.geog::extensions.geometry),
        'accuracy_m', pi.accuracy_m,
        'position_age_s', pi.position_age_s,
        'reason', pi.reason,
        'released_at', pi.released_at
      ) order by pi.seq desc)
      from public.pings pi
      where pi.game_id = current_game.id
        and (
          current_game.status in ('ended', 'cancelled')
          or pi.released_at > clock_timestamp() - make_interval(secs => current_game.ping_visible_s)
        )
    ), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ev.id,
        'type', ev.type,
        'payload', ev.payload,
        'created_at', ev.created_at
      ) order by ev.id desc)
      from public.events ev
      where ev.game_id = current_game.id
        and (
          ev.audience = 'all'
          or (ev.audience = 'team' and ev.target_player in (
            select p2.id from public.players p2 where p2.game_id = current_game.id and p2.team = mine.team
          ))
          or (ev.audience in ('runner', 'hunter') and ev.audience = mine.team::text)
          or (ev.target_player = mine.id)
        )
    ), '[]'::jsonb)
  );
end;
$function$
;
