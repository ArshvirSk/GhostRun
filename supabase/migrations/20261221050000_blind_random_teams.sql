-- Blind Random Teams (host/co-host secret randomization + hunter count)
-- Keeps players' team assignments hidden ('unassigned') in the lobby until start_game() deals roles at launch.

create or replace function public.set_blind_random_teams(
  p_game_id uuid,
  p_enabled boolean,
  p_hunter_count integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  active_total integer;
  v_clamped_hunters integer;
  v_mode text;
  v_mode_params jsonb;
begin
  if caller_id is null then
    raise exception 'Authentication is required.';
  end if;

  select * into current_game
    from public.games g
    where g.id = p_game_id
    for update;

  if not found then
    raise exception 'Game not found.';
  end if;

  if not public.is_game_organiser(current_game.id, caller_id) then
    raise exception 'Only the host or a co-host can configure secret random teams.';
  end if;

  if current_game.status not in ('lobby', 'target_selection') then
    raise exception 'Team randomization can only change before the round starts.';
  end if;

  if current_game.mode_id in ('ghost_duel', 'assassin_ring') then
    raise exception 'Solo modes do not use team assignment.';
  end if;

  select count(*)
    into active_total
    from public.players p
    where p.game_id = current_game.id and p.status = 'active';

  if active_total >= 2 then
    v_clamped_hunters := greatest(1, least(active_total - 1, coalesce(p_hunter_count, 1)));
  else
    v_clamped_hunters := greatest(1, least(10, coalesce(p_hunter_count, 1)));
  end if;

  v_mode := case when coalesce(p_enabled, false) then 'blind_random' else 'manual' end;

  v_mode_params := jsonb_set(
    coalesce(current_game.mode_params, '{}'::jsonb),
    '{team_assignment}',
    jsonb_build_object(
      'mode', v_mode,
      'hunter_count', v_clamped_hunters
    ),
    true
  );

  update public.games
    set mode_params = v_mode_params
    where id = current_game.id;

  if v_mode = 'blind_random' then
    update public.players
      set team = 'unassigned'::public.team_type
      where game_id = current_game.id
        and status = 'active'
        and team <> 'unassigned'::public.team_type;
  end if;

  insert into public.events (game_id, type, payload)
  values (
    current_game.id,
    'blind_teams_configured',
    jsonb_build_object(
      'mode', v_mode,
      'hunter_count', v_clamped_hunters
    )
  );

  return jsonb_build_object(
    'mode', v_mode,
    'hunter_count', v_clamped_hunters
  );
end;
$$;

revoke all on function public.set_blind_random_teams(uuid, boolean, integer) from public, anon;
grant execute on function public.set_blind_random_teams(uuid, boolean, integer) to authenticated;

-- Organiser-aware & blind-random-guarded set_team
create or replace function public.set_team(game_id uuid, player_id uuid, team public.team_type)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  target public.players%rowtype;
  current_status public.game_status;
  caller_is_organiser boolean;
  team_assignment_mode text;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;
  select * into target from public.players p
    where p.id = set_team.player_id and p.game_id = set_team.game_id for update;
  if not found or target.status = 'left' then raise exception 'Player is not in this game.'; end if;

  select g.status,
         public.is_game_organiser(g.id, caller_id),
         coalesce(g.mode_params->'team_assignment'->>'mode', 'manual')
    into current_status, caller_is_organiser, team_assignment_mode
    from public.games g where g.id = set_team.game_id;

  if current_status is distinct from 'lobby' then
    raise exception 'Teams can only change in the lobby.';
  end if;
  if caller_id <> target.user_id and not coalesce(caller_is_organiser, false) then
    raise exception 'Only the player or a lobby admin can change this team.';
  end if;
  if team_assignment_mode = 'blind_random' then
    raise exception 'Teams are locked in Secret Random mode until launch.';
  end if;
  if set_team.team not in ('runner', 'hunter', 'unassigned') then
    raise exception 'Choose runner, hunter, or unassigned.';
  end if;

  update public.players
    set team = set_team.team,
        is_ready = case when set_team.team = 'unassigned' then false else is_ready end
    where id = set_team.player_id;

  insert into public.events (game_id, type, payload) values (
    set_team.game_id,
    'team_changed',
    jsonb_build_object('player_id', set_team.player_id, 'team', set_team.team)
  );
end;
$$;

-- Update start_game to atomically deal Blind Random teams at launch
create or replace function public.start_game(game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = 'public', 'extensions'
as $function$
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
  v_blind_hunters integer;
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

  perform public.assert_mode_config(
    current_game.mode_id, current_game.roles, current_game.modifiers
  );

  if current_game.mode_id = 'jailbreak' then
    if not exists (select 1 from public.entities e where e.game_id = current_game.id and e.kind = 'jail') then
      raise exception 'Place the jail before starting the round.';
    end if;
  end if;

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

  -- Blind Random Teams: secretly assign hunters & runners atomically at launch
  if coalesce(current_game.mode_params->'team_assignment'->>'mode', 'manual') = 'blind_random'
     and current_game.mode_id not in ('assassin_ring', 'ghost_duel', 'haunted_map') then
    select count(*)
      into active_total
      from public.players p
      where p.game_id = current_game.id and p.status = 'active';

    if active_total < 2 then
      raise exception 'Secret Random teams require at least 2 active players to start.';
    end if;

    v_blind_hunters := greatest(
      1,
      least(
        active_total - 1,
        coalesce((current_game.mode_params->'team_assignment'->>'hunter_count')::int, 1)
      )
    );

    with dealt as (
      select p.id,
             row_number() over (order by p.is_remote asc, random()) as deal_pos
      from public.players p
      where p.game_id = current_game.id and p.status = 'active'
    )
    update public.players p
    set team = case
          when d.deal_pos <= v_blind_hunters then 'hunter'::public.team_type
          else 'runner'::public.team_type
        end
    from dealt d
    where p.id = d.id;

    insert into public.events (game_id, type, payload)
    values (
      current_game.id,
      'blind_teams_dealt',
      jsonb_build_object(
        'hunter_count', v_blind_hunters,
        'runner_count', active_total - v_blind_hunters
      )
    );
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

  elsif current_game.mode_id = 'pinpoint' and active_total = 1 then
    if unassigned > 0 then
      raise exception 'Every player must choose a team before the round starts.';
    end if;
    if (field_runners + field_hunters) = 0 then
      raise exception 'Cannot start Pinpoint with only a remote operator.';
    end if;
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
$function$;
