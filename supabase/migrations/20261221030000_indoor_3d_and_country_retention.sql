-- Track 1 & 3 Wiring: Indoor 3D Floor Tag Gatekeeper, Opt-In Leaderboard Country Code, and 7-Day Radio Voice Retention

-- 1. Indoor Z-axis floor state on player_positions + safe RPC
alter table public.player_positions
  add column if not exists floor_level integer;

create or replace function public.set_player_floor(
  p_game_id uuid,
  p_floor_level integer
) returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_caller_id uuid := auth.uid();
  v_player public.players%rowtype;
  v_clamped integer := greatest(-3, least(20, coalesce(p_floor_level, 0)));
begin
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_player
  from public.players p
  where p.game_id = p_game_id and p.user_id = v_caller_id and p.status = 'active';

  if not found then
    raise exception 'Active player not found in game';
  end if;

  update public.player_positions
  set floor_level = v_clamped,
      updated_at = now()
  where player_id = v_player.id;

  return v_clamped;
end;
$$;

grant execute on function public.set_player_floor(uuid, integer) to authenticated;

-- 2. Enforce indoor same-floor gate inside attempt_tag when mode_params.indoor_3d.enabled = true
create or replace function public.attempt_tag(game_id uuid)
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
  target_id uuid;
  target_distance double precision;
  v_my_prey_id uuid;
  v_already_frozen boolean;
  v_indoor_3d boolean := false;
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
  if not found or (now() - my_pos.recorded_at > interval '20 seconds' and now() - my_pos.updated_at > interval '20 seconds') then
    return jsonb_build_object('success', false, 'reason', 'stale_position');
  end if;

  v_indoor_3d := coalesce((current_game.mode_params->'indoor_3d'->>'enabled')::boolean, false);

  -- Safe zone check
  if exists (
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
        and extensions.st_dwithin(e.geog, pp.geog, coalesce((e.state->>'radius_m')::int, 20))
    ) then
      return jsonb_build_object('success', false, 'reason', 'in_safe_zone');
    end if;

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

    if target_id is null then
      update public.players p set last_tag_attempt_at = now() where p.id = me.id;
      return jsonb_build_object('success', false, 'reason', 'no_target');
    end if;
  else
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

    if target_id is null then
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

      update public.players p set last_tag_attempt_at = now() where p.id = me.id;
      return jsonb_build_object('success', false, 'reason', 'no_target');
    end if;
  end if;

  return public.apply_tag(current_game.id, me.id, target_id, target_distance);
end;
$$;

revoke all on function public.attempt_tag(uuid) from public, anon;
grant execute on function public.attempt_tag(uuid) to authenticated;

-- 3. Opt-in Country Code on Profiles & Web Leaderboards
alter table public.profiles
  add column if not exists country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$');

create or replace function public.update_my_country_code(p_country_code text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_clean text := upper(nullif(trim(coalesce(p_country_code, '')), ''));
begin
  if v_caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if v_clean is not null and v_clean !~ '^[A-Z]{2}$' then
    raise exception 'Country code must be 2 uppercase ISO letters (e.g. US, IN) or null';
  end if;

  update public.profiles
  set country_code = v_clean
  where id = v_caller_id;

  return v_clean;
end;
$$;

grant execute on function public.update_my_country_code(text) to authenticated;

create or replace function public.get_public_web_leaderboards(
  p_season text default null,
  p_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_season text := coalesce(nullif(trim(p_season), ''), to_char(now(), 'YYYY-MM'));
  v_mode text := nullif(lower(trim(coalesce(p_mode, ''))), '');
  v_entries jsonb := '[]'::jsonb;
begin
  with eligible_scores as (
    select
      rs.user_id,
      rs.echo,
      rs.y,
      rs.role,
      rs.mode_id,
      row_number() over (partition by rs.user_id order by rs.echo desc) as rnk
    from public.round_scores rs
    join public.profiles pr on pr.id = rs.user_id
    where to_char(rs.ended_at, 'YYYY-MM') = v_season
      and rs.counted = true
      and coalesce(pr.share_echo, false) = true
      and rs.ended_at <= (now() - interval '6 hours')
      and (v_mode is null or v_mode = 'all' or rs.mode_id = v_mode)
  ),
  latest_name_consent as (
    select distinct on (user_id)
      user_id,
      granted
    from public.consents
    where consent_type = 'leaderboard_name'
    order by user_id, created_at desc
  ),
  agg as (
    select
      es.user_id,
      pr.handle,
      pr.country_code,
      coalesce(c.granted, false) as public_name_ok,
      round(coalesce(sum(es.echo) filter (where es.rnk <= 12), 0)) as season_echo,
      count(es.echo) as rounds_counted,
      round(coalesce(avg(es.echo) filter (where es.rnk <= 12), 0)::numeric, 1) as avg_best
    from eligible_scores es
    join public.profiles pr on pr.id = es.user_id
    left join latest_name_consent c on c.user_id = es.user_id
    group by es.user_id, pr.handle, pr.country_code, c.granted
  ),
  ranked as (
    select
      dense_rank() over (order by season_echo desc, rounds_counted desc) as rank,
      case when public_name_ok and nullif(trim(handle), '') is not null then '@' || trim(handle) else 'Anonymous Operative' end as operative,
      case when public_name_ok then country_code else null end as country_code,
      season_echo,
      rounds_counted,
      case
        when avg_best >= 85 then 'Revenant'
        when avg_best >= 70 then 'Phantom'
        when avg_best >= 55 then 'Wraith'
        when avg_best >= 40 then 'Shade'
        else 'Whisper'
      end as tier
    from agg
    where season_echo > 0
    order by rank asc
    limit 50
  )
  select coalesce(jsonb_agg(row_to_json(ranked)), '[]'::jsonb)
  into v_entries
  from ranked;

  return jsonb_build_object(
    'season', v_season,
    'mode', coalesce(v_mode, 'all'),
    'delay_hours', 6,
    'entries', v_entries,
    'updated_at', now()
  );
end;
$$;

grant execute on function public.get_public_web_leaderboards(text, text) to anon, authenticated;

-- 4. Extend cleanup_old_games() with 7-day Team Radio text & radio-voice storage retention
create or replace function public.cleanup_old_games()
returns jsonb
language plpgsql
security definer
set search_path = public, storage, extensions
as $$
declare
  cutoff timestamptz := now() - interval '30 days';
  ghost_cutoff timestamptz := now() - interval '90 days';
  radio_cutoff timestamptz := now() - interval '7 days';
  games_count int := 0;
  ghosts_count int := 0;
  radio_msgs_count int := 0;
  radio_blobs_count int := 0;
begin
  with deleted_games as (
    delete from public.games
    where status = 'ended' and ended_at < cutoff
    returning id
  )
  select count(*) into games_count from deleted_games;

  with deleted_ghosts as (
    delete from public.ghost_library
    where created_at < ghost_cutoff
    returning id
  )
  select count(*) into ghosts_count from deleted_ghosts;

  with deleted_msgs as (
    delete from public.team_messages
    where created_at < radio_cutoff
    returning id
  )
  select count(*) into radio_msgs_count from deleted_msgs;

  with deleted_blobs as (
    delete from storage.objects
    where bucket_id = 'radio-voice' and created_at < radio_cutoff
    returning id
  )
  select count(*) into radio_blobs_count from deleted_blobs;

  return jsonb_build_object(
    'deleted_games', games_count,
    'deleted_ghosts', ghosts_count,
    'deleted_radio_messages', radio_msgs_count,
    'deleted_radio_voice_objects', radio_blobs_count,
    'cleaned_at', now()
  );
end;
$$;
