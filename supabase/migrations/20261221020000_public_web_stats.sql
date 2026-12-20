-- Track 3: Privacy-Safe Public Web Telemetry, Leaderboards & Delayed TV Spectator RPCs

-- 1. Aggregate non-PII global telemetry for ghostrun homepage & billboard
create or replace function public.get_public_web_stats()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_operatives bigint := 0;
  v_rounds bigint := 0;
  v_trail_segments bigint := 0;
  v_modes jsonb := '[]'::jsonb;
begin
  select count(*) into v_operatives from public.profiles;

  select count(*) into v_rounds
  from public.games
  where status <> 'cancelled';

  select count(*) into v_trail_segments from public.trail_points;

  select coalesce(jsonb_agg(row_to_json(m)), '[]'::jsonb)
  into v_modes
  from (
    select
      mode::text as mode_id,
      count(*) as rounds
    from public.games
    where status <> 'cancelled'
    group by mode::text
    order by rounds desc
    limit 9
  ) m;

  return jsonb_build_object(
    'total_operatives', v_operatives,
    'total_rounds', v_rounds,
    'estimated_distance_km', greatest(12, round((v_trail_segments * 0.018)::numeric, 1)),
    'modes_breakdown', v_modes,
    'updated_at', now()
  );
end;
$$;

grant execute on function public.get_public_web_stats() to anon, authenticated;

-- 2. Public seasonal leaderboards enforcing 6-hour delay & opt-in C5 masking (zero coords/PII)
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
      coalesce(c.granted, false) as public_name_ok,
      round(coalesce(sum(es.echo) filter (where es.rnk <= 12), 0)) as season_echo,
      count(es.echo) as rounds_counted,
      round(coalesce(avg(es.echo) filter (where es.rnk <= 12), 0)::numeric, 1) as avg_best
    from eligible_scores es
    join public.profiles pr on pr.id = es.user_id
    left join latest_name_consent c on c.user_id = es.user_id
    group by es.user_id, pr.handle, c.granted
  ),
  ranked as (
    select
      dense_rank() over (order by season_echo desc, rounds_counted desc) as rank,
      case when public_name_ok and nullif(trim(handle), '') is not null then '@' || trim(handle) else 'Anonymous Operative' end as operative,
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

-- 3. Delayed Spectator / HQ Browser TV Feed (strict >=60s lag, zero live coordinates)
create or replace function public.get_public_tv_spectator(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Z0-9]', '', 'g'));
  v_game record;
  v_total_players integer := 0;
  v_active_runners integer := 0;
  v_active_hunters integer := 0;
  v_tagged_count integer := 0;
  v_events jsonb := '[]'::jsonb;
begin
  if char_length(v_code) <> 4 then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 4-character lobby code.');
  end if;

  select * into v_game
  from public.games
  where code = v_code
  order by created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Match not found for code ' || v_code);
  end if;

  select
    count(*),
    count(*) filter (where team = 'runner' and status = 'active'),
    count(*) filter (where team = 'hunter' and status = 'active'),
    count(*) filter (where status = 'tagged')
  into v_total_players, v_active_runners, v_active_hunters, v_tagged_count
  from public.players
  where game_id = v_game.id and status <> 'left';

  -- Enforce 60-second anti-stream-sniping delay on spectator feed events
  select coalesce(jsonb_agg(row_to_json(ev)), '[]'::jsonb)
  into v_events
  from (
    select
      e.id,
      e.type,
      e.created_at
    from public.events e
    where e.game_id = v_game.id
      and e.audience in ('all', 'public')
      and e.created_at <= (now() - interval '60 seconds')
    order by e.created_at desc
    limit 12
  ) ev;

  return jsonb_build_object(
    'ok', true,
    'code', v_game.code,
    'mode', v_game.mode::text,
    'status', v_game.status::text,
    'winner', v_game.winner,
    'area_radius_m', v_game.area_radius_m,
    'delay_seconds', 60,
    'roster', jsonb_build_object(
      'total', v_total_players,
      'runners_active', v_active_runners,
      'hunters_active', v_active_hunters,
      'tagged', v_tagged_count
    ),
    'delayed_events', v_events,
    'updated_at', now()
  );
end;
$$;

grant execute on function public.get_public_tv_spectator(text) to anon, authenticated;
