-- ============================================================================
-- BLE-Witnessed Tag Fallback for Online Matches (Outdoor & Indoor)
-- Allows attempt_tag(game_id, p_ble_witness) to accept close-range phone-to-phone
-- BLE proximity proof when GPS is stale or drifted, while preserving cooldowns,
-- safe zones, freeze guards, indoor floor gates, and anti-spoof distance bounds.
-- ============================================================================

drop function if exists public.attempt_tag(uuid);
drop function if exists public.attempt_tag(uuid, jsonb);

create or replace function public.attempt_tag(
  game_id uuid,
  p_ble_witness jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  caller_id uuid := auth.uid();
  current_game public.games%rowtype;
  me public.players%rowtype;
  my_pos public.player_positions%rowtype;
  v_has_my_pos boolean := false;
  v_my_pos_fresh boolean := false;
  target_id uuid;
  target_distance double precision;
  v_my_prey_id uuid;
  v_already_frozen boolean;
  v_indoor_3d boolean := false;
  v_ble_valid boolean := false;
  v_ble_target_id uuid;
  v_ble_distance_m double precision;
  v_ble_rssi integer;
  v_ble_floor integer;
  v_hunter_floor integer;
begin
  if caller_id is null then raise exception 'Authentication is required.'; end if;

  select * into me from public.players p
    where p.game_id = attempt_tag.game_id
      and p.user_id = caller_id
      and p.status = 'active'
    for update;
  if not found then raise exception 'You are not an active player in this game.'; end if;
  if coalesce(me.is_remote, false) then
    raise exception 'Remote operators cannot tag runners.';
  end if;

  perform public.advance_game(attempt_tag.game_id);

  select * into current_game from public.games g
    where g.id = attempt_tag.game_id
    for update;
  if not found then raise exception 'Game not found.'; end if;
  if current_game.status <> 'live' then
    raise exception 'Tagging is only available while the round is live.';
  end if;

  if current_game.mode_id <> 'assassin_ring' and me.team <> 'hunter' then
    raise exception 'Only hunters can tag runners.';
  end if;

  if me.last_tag_attempt_at is not null
     and now() - me.last_tag_attempt_at < interval '8 seconds' then
    return jsonb_build_object('success', false, 'reason', 'cooldown');
  end if;

  select * into my_pos from public.player_positions pp where pp.player_id = me.id;
  v_has_my_pos := found;
  v_my_pos_fresh := v_has_my_pos
    and (my_pos.recorded_at > now() - interval '20 seconds'
         or my_pos.updated_at > now() - interval '20 seconds');

  -- Validate optional BLE proximity witness payload
  if p_ble_witness is not null then
    begin
      v_ble_target_id := nullif(trim(coalesce(p_ble_witness->>'target_player_id', '')), '')::uuid;
      v_ble_distance_m := (p_ble_witness->>'distance_m')::double precision;
      v_ble_rssi := (p_ble_witness->>'rssi')::integer;
      v_ble_floor := (p_ble_witness->>'floor_level')::integer;

      if v_ble_target_id is not null
         and v_ble_distance_m is not null
         and v_ble_distance_m > 0
         and v_ble_distance_m <= least(18.0::double precision, current_game.tag_radius_m::double precision)
         and (v_ble_rssi is null or (v_ble_rssi >= -95 and v_ble_rssi <= -20)) then
        v_ble_valid := true;
      end if;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        v_ble_valid := false;
    end;
  end if;

  if not v_my_pos_fresh and not v_ble_valid then
    return jsonb_build_object('success', false, 'reason', 'stale_position');
  end if;

  v_indoor_3d := coalesce((current_game.mode_params->'indoor_3d'->>'enabled')::boolean, false);
  v_hunter_floor := case
    when v_has_my_pos and my_pos.floor_level is not null then my_pos.floor_level
    else v_ble_floor
  end;

  -- Safe zone check (only when recent hunter position is known)
  if v_has_my_pos
     and (my_pos.recorded_at > now() - interval '2 minutes'
          or my_pos.updated_at > now() - interval '2 minutes')
     and exists (
       select 1 from public.entities e
       where e.game_id = current_game.id and e.kind = 'safe_zone'
         and extensions.st_dwithin(e.geog, my_pos.geog, coalesce((e.state->>'radius_m')::int, 20))
     ) then
    return jsonb_build_object('success', false, 'reason', 'in_safe_zone');
  end if;

  if current_game.mode_id = 'assassin_ring' then
    select ra.prey_player_id into v_my_prey_id
    from public.ring_assignments ra
    where ra.game_id = current_game.id and ra.hunter_player_id = me.id and ra.status = 'active';

    if v_my_prey_id is null then
      return jsonb_build_object('success', false, 'reason', 'no_prey_assigned');
    end if;

    if exists (
      select 1 from public.entities e
      join public.player_positions pp on pp.player_id = v_my_prey_id
      where e.game_id = current_game.id and e.kind = 'safe_zone'
        and (pp.recorded_at > now() - interval '2 minutes' or pp.updated_at > now() - interval '2 minutes')
        and extensions.st_dwithin(e.geog, pp.geog, coalesce((e.state->>'radius_m')::int, 20))
    ) then
      return jsonb_build_object('success', false, 'reason', 'in_safe_zone');
    end if;

    if v_my_pos_fresh then
      select p.id, extensions.st_distance(pp.geog, my_pos.geog)
        into target_id, target_distance
      from public.players p
      join public.player_positions pp on pp.player_id = p.id
      where p.id = v_my_prey_id
        and p.game_id = current_game.id
        and p.status = 'active'
        and not coalesce(p.is_remote, false)
        and (pp.recorded_at > now() - interval '20 seconds' or pp.updated_at > now() - interval '20 seconds')
        and (not v_indoor_3d or my_pos.floor_level is null or pp.floor_level is null or my_pos.floor_level = pp.floor_level)
        and extensions.st_distance(pp.geog, my_pos.geog)
            <= current_game.tag_radius_m + least(
                 10::double precision,
                 (coalesce(my_pos.accuracy_m, 0)::double precision
                  + coalesce(pp.accuracy_m, 0)::double precision) / 2
               );
    end if;

    if target_id is null and v_ble_valid and v_ble_target_id = v_my_prey_id then
      select p.id, least(v_ble_distance_m, current_game.tag_radius_m::double precision)
        into target_id, target_distance
      from public.players p
      left join public.player_positions pp on pp.player_id = p.id
      where p.id = v_my_prey_id
        and p.game_id = current_game.id
        and p.status = 'active'
        and not coalesce(p.is_remote, false)
        and (
          not v_indoor_3d
          or v_hunter_floor is null
          or pp.floor_level is null
          or v_hunter_floor = pp.floor_level
        )
        and (
          not v_has_my_pos
          or pp.geog is null
          or pp.updated_at < now() - interval '60 seconds'
          or my_pos.updated_at < now() - interval '60 seconds'
          or extensions.st_distance(pp.geog, my_pos.geog)
             <= greatest(120::double precision, coalesce(current_game.area_radius_m, 200)::double precision * 0.5)
        );
    end if;

    if target_id is null then
      update public.players p set last_tag_attempt_at = now() where p.id = me.id;
      return jsonb_build_object('success', false, 'reason', 'no_target');
    end if;
  else
    if v_my_pos_fresh then
      select p.id, extensions.st_distance(pp.geog, my_pos.geog)
        into target_id, target_distance
      from public.players p
      join public.player_positions pp on pp.player_id = p.id
      where p.game_id = current_game.id
        and p.team = 'runner'
        and p.status = 'active'
        and not coalesce(p.is_remote, false)
        and (p.status_detail->>'frozen_until' is null or (p.status_detail->>'frozen_until')::timestamptz <= now())
        and (p.status_detail->>'incapacitated_until' is null or (p.status_detail->>'incapacitated_until')::timestamptz <= now())
        and (pp.recorded_at > now() - interval '20 seconds' or pp.updated_at > now() - interval '20 seconds')
        and (not v_indoor_3d or my_pos.floor_level is null or pp.floor_level is null or my_pos.floor_level = pp.floor_level)
        and extensions.st_distance(pp.geog, my_pos.geog)
            <= current_game.tag_radius_m + least(
                 10::double precision,
                 (coalesce(my_pos.accuracy_m, 0)::double precision
                  + coalesce(pp.accuracy_m, 0)::double precision) / 2
               )
      order by extensions.st_distance(pp.geog, my_pos.geog) asc
      limit 1;
    end if;

    if target_id is null and v_ble_valid then
      -- Confirm target is not frozen/incapacitated or inside safe zone before BLE fallback
      if exists (
        select 1 from public.players p
        where p.id = v_ble_target_id
          and p.game_id = current_game.id
          and p.team = 'runner'
          and p.status = 'active'
          and (
            (p.status_detail->>'frozen_until')::timestamptz > now()
            or (p.status_detail->>'incapacitated_until')::timestamptz > now()
          )
      ) then
        return jsonb_build_object('success', false, 'reason', 'already_frozen');
      end if;

      if exists (
        select 1 from public.entities e
        join public.player_positions pp on pp.player_id = v_ble_target_id
        where e.game_id = current_game.id and e.kind = 'safe_zone'
          and (pp.recorded_at > now() - interval '2 minutes' or pp.updated_at > now() - interval '2 minutes')
          and extensions.st_dwithin(e.geog, pp.geog, coalesce((e.state->>'radius_m')::int, 20))
      ) then
        return jsonb_build_object('success', false, 'reason', 'in_safe_zone');
      end if;

      select p.id, least(v_ble_distance_m, current_game.tag_radius_m::double precision)
        into target_id, target_distance
      from public.players p
      left join public.player_positions pp on pp.player_id = p.id
      where p.id = v_ble_target_id
        and p.game_id = current_game.id
        and p.team = 'runner'
        and p.status = 'active'
        and not coalesce(p.is_remote, false)
        and (
          not v_indoor_3d
          or v_hunter_floor is null
          or pp.floor_level is null
          or v_hunter_floor = pp.floor_level
        )
        and (
          not v_has_my_pos
          or pp.geog is null
          or pp.updated_at < now() - interval '60 seconds'
          or my_pos.updated_at < now() - interval '60 seconds'
          or extensions.st_distance(pp.geog, my_pos.geog)
             <= greatest(120::double precision, coalesce(current_game.area_radius_m, 200)::double precision * 0.5)
        );
    end if;

    if target_id is null then
      if v_my_pos_fresh then
        select exists (
          select 1
          from public.players p
          join public.player_positions pp on pp.player_id = p.id
          where p.game_id = current_game.id
            and p.team = 'runner'
            and p.status = 'active'
            and not coalesce(p.is_remote, false)
            and (
              (p.status_detail->>'frozen_until')::timestamptz > now()
              or (p.status_detail->>'incapacitated_until')::timestamptz > now()
            )
            and (pp.recorded_at > now() - interval '20 seconds' or pp.updated_at > now() - interval '20 seconds')
            and extensions.st_distance(pp.geog, my_pos.geog)
                <= current_game.tag_radius_m + least(
                     10::double precision,
                     (coalesce(my_pos.accuracy_m, 0)::double precision
                      + coalesce(pp.accuracy_m, 0)::double precision) / 2
                   )
        ) into v_already_frozen;

        if v_already_frozen then
          return jsonb_build_object('success', false, 'reason', 'already_frozen');
        end if;
      end if;

      update public.players p set last_tag_attempt_at = now() where p.id = me.id;
      return jsonb_build_object('success', false, 'reason', 'no_target');
    end if;
  end if;

  return public.apply_tag(current_game.id, me.id, target_id, target_distance);
end;
$$;

revoke all on function public.attempt_tag(uuid, jsonb) from public, anon;
grant execute on function public.attempt_tag(uuid, jsonb) to authenticated;
