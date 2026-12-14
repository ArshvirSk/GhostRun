-- Migration: 20261215000000_fix_outbreak_catalogue_parity.sql
-- Align mode_catalogue() for outbreak_horde (min_players=3 and shipping parameter keys)
-- and keep classic_chase compatible_modifiers free of CLIENT_DENY_LIST items (qr_tagging).

create or replace function public.mode_catalogue()
returns jsonb
language sql immutable
set search_path = public, extensions
as $$
  select jsonb_build_array(
    jsonb_build_object(
      'id', 'pinpoint', 'layer', 'base', 'name', 'Pinpoint',
      'teams', jsonb_build_array('solo', 'team_a', 'team_b'), 'min_players', 1,
      'compatible_roles', jsonb_build_array('operator'),
      'compatible_modifiers', jsonb_build_array(
        'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', jsonb_build_object(
        'radius_meters', 500,
        'photo_source', 'scout_and_swap',
        'total_rounds', 3,
        'round_duration_s', 180
      )
    ),
    jsonb_build_object(
      'id', 'outbreak_horde', 'layer', 'base', 'name', 'Outbreak Horde',
      'teams', jsonb_build_array('human', 'zombie'), 'min_players', 3,
      'compatible_roles', jsonb_build_array('operator', 'vip'),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'dead_drops', 'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', jsonb_build_object(
        'initial_health_s', 360,
        'antidote_boost_hp', 65,
        'drift_velocity_mps', 0.6,
        'ranged_health', false,
        'recharge_speed_s', 40,
        'zombie_lottery', false,
        'powerups_enabled', false
      )
    ),
    jsonb_build_object(
      'id', 'classic_chase', 'layer', 'base', 'name', 'Classic Chase',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 2,
      'compatible_roles', jsonb_build_array('double_agent', 'vip', 'operator'),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'dead_drops', 'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', '{}'::jsonb
    ),
    jsonb_build_object(
      'id', 'tag_hunt', 'layer', 'base', 'name', 'Tag Hunt',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 2,
      'compatible_roles', jsonb_build_array('double_agent', 'operator'),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'dead_drops', 'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', '{}'::jsonb
    ),
    jsonb_build_object(
      'id', 'ghost_duel', 'layer', 'base', 'name', 'Ghost Duel',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 1,
      'compatible_roles', jsonb_build_array(),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', jsonb_build_object('variant', 'time_trial')
    ),
    jsonb_build_object(
      'id', 'jailbreak', 'layer', 'base', 'name', 'Jailbreak',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 5,
      'compatible_roles', jsonb_build_array('double_agent', 'operator'),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'dead_drops', 'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', jsonb_build_object('jail_radius_m', 15, 'auto_release_s', 300, 'release_hold_s', 10, 'release_radius_m', 10)
    ),
    jsonb_build_object(
      'id', 'assassin_ring', 'layer', 'base', 'name', 'Assassin Ring',
      'teams', jsonb_build_array('solo'), 'min_players', 3,
      'compatible_roles', jsonb_build_array(),
      'compatible_modifiers', jsonb_build_array('noise_meter', 'dead_drops', 'shrinking_zone', 'ai_gm'),
      'parameters', '{}'::jsonb
    ),
    jsonb_build_object(
      'id', 'relay_heist', 'layer', 'base', 'name', 'Relay Heist',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 3,
      'compatible_roles', jsonb_build_array('double_agent', 'operator'),
      'compatible_modifiers', jsonb_build_array(
        'noise_meter', 'dead_drops', 'hot_cold', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', '{}'::jsonb
    ),
    jsonb_build_object(
      'id', 'territory_pulse', 'layer', 'base', 'name', 'Territory Pulse',
      'teams', jsonb_build_array('runner', 'hunter'), 'min_players', 2,
      'compatible_roles', jsonb_build_array('operator'),
      'compatible_modifiers', jsonb_build_array(
        'dead_drops', 'shrinking_zone', 'ai_gm'
      ),
      'parameters', jsonb_build_object(
        'pulse_interval_s', 90,
        'zone_radius_m', 60,
        'zone_count', 7,
        'dominance_pct', 70
      )
    )
  );
$$;

revoke all on function public.mode_catalogue() from public, anon;
grant execute on function public.mode_catalogue() to authenticated;
