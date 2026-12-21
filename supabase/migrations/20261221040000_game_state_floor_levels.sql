-- Expose player_positions.floor_level in get_game_state(my_position & teammates)
-- Built cleanly atop canonical 20261203000000_playculture_parity get_game_state schema.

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
        'noise', pp.noise,
        'floor_level', pp.floor_level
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
          'recorded_at', pp.recorded_at,
          'floor_level', pp.floor_level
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
$function$;
