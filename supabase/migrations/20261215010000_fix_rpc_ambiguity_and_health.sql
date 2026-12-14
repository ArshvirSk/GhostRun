-- Resolves three live RPC issues uncovered by the RLS verification suite:
-- 1. Drop legacy 1-arg rematch_game(uuid) overload so PostgREST unambiguously resolves rematch_game(uuid, boolean).
-- 2. Qualify subqueries in set_target(uuid, double precision, double precision) so PL/pgSQL does not hit ambiguous "game_id".
-- 3. Allow submit_tracking_health during both 'lobby' and 'target_selection' pre-game phases.

DROP FUNCTION IF EXISTS public.rematch_game(uuid);

REVOKE ALL ON FUNCTION public.rematch_game(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.rematch_game(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_target(
  game_id uuid,
  lat double precision,
  lng double precision
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  caller_id uuid := auth.uid();
  caller_player public.players%rowtype;
  current_game public.games%rowtype;
  point geography;
BEGIN
  IF caller_id IS NULL THEN RAISE EXCEPTION 'Authentication is required.'; END IF;
  SELECT * INTO current_game FROM public.games g WHERE g.id = set_target.game_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Game not found.'; END IF;

  SELECT * INTO caller_player FROM public.players p
    WHERE p.game_id = set_target.game_id AND p.user_id = caller_id AND p.status <> 'left';

  IF (coalesce(caller_player.team::text, '') <> 'runner' AND NOT public.is_game_organiser(current_game.id, caller_id)) THEN
    RAISE EXCEPTION 'Only runners or an organiser can choose the secret target.';
  END IF;
  IF current_game.mode <> 'classic_chase' THEN
    RAISE EXCEPTION 'This game mode has no target.';
  END IF;
  IF current_game.status NOT IN ('lobby', 'target_selection') THEN
    RAISE EXCEPTION 'The target is locked once the round starts.';
  END IF;
  IF set_target.lat NOT BETWEEN -90 AND 90 OR set_target.lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Target coordinates are invalid.';
  END IF;

  point := extensions.st_setsrid(extensions.st_makepoint(set_target.lng, set_target.lat), 4326)::extensions.geography;
  IF extensions.st_distance(point, current_game.area_center) > current_game.area_radius_m THEN
    RAISE EXCEPTION 'The target must be inside the play area.';
  END IF;

  INSERT INTO public.targets (game_id, geog, set_by, set_at)
  VALUES (
    set_target.game_id,
    point,
    coalesce(caller_player.id, (SELECT p2.id FROM public.players p2 WHERE p2.game_id = set_target.game_id LIMIT 1)),
    now()
  )
  ON CONFLICT ON CONSTRAINT targets_pkey DO UPDATE
    SET geog = excluded.geog, set_by = excluded.set_by, set_at = excluded.set_at;

  INSERT INTO public.events (game_id, type, audience) VALUES (set_target.game_id, 'target_set', 'runner');
  RETURN jsonb_build_object('longitude', set_target.lng, 'latitude', set_target.lat);
END;
$$;

REVOKE ALL ON FUNCTION public.set_target(uuid, double precision, double precision) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_target(uuid, double precision, double precision) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_tracking_health(
  game_id uuid,
  health text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  caller_id uuid := auth.uid();
  game_rec record;
  player_rec record;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.';
  END IF;

  IF health NOT IN ('healthy', 'warning', 'degraded') THEN
    RAISE EXCEPTION 'Invalid tracking health state: %', health;
  END IF;

  SELECT status INTO game_rec FROM public.games WHERE id = submit_tracking_health.game_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Game not found.';
  END IF;

  IF game_rec.status NOT IN ('lobby', 'target_selection') THEN
    RAISE EXCEPTION 'Tracking health can only be updated before the round starts.';
  END IF;

  SELECT id INTO player_rec FROM public.players p
  WHERE p.game_id = submit_tracking_health.game_id AND p.user_id = caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not a player in this game.';
  END IF;

  UPDATE public.players
  SET tracking_health = submit_tracking_health.health
  WHERE id = player_rec.id;

  RETURN jsonb_build_object(
    'success', true,
    'tracking_health', health
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_tracking_health(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_tracking_health(uuid, text) TO authenticated;

-- 4. Make auto-generated profile handles collision-safe when two players share a codename.
CREATE OR REPLACE FUNCTION public.standardize_profile_codename()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  base_handle text;
  candidate_handle text;
BEGIN
  IF NEW.display_name IS NOT NULL THEN
    NEW.display_name := upper(regexp_replace(trim(NEW.display_name), '\s+', ' ', 'g'));
  END IF;

  IF NEW.tagline IS NOT NULL THEN
    NEW.tagline := upper(trim(NEW.tagline));
  ELSE
    NEW.tagline := upper(substr(replace(NEW.id::text, '-', ''), 1, 4));
  END IF;

  IF NEW.handle IS NULL AND NEW.display_name IS NOT NULL THEN
    base_handle := lower(regexp_replace(trim(NEW.display_name), '[^a-zA-Z0-9]+', '_', 'g'));
    base_handle := regexp_replace(base_handle, '^_+|_+$', '', 'g');
    IF base_handle = '' THEN
      base_handle := 'operative';
    END IF;
    candidate_handle := base_handle;
    IF EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.handle = candidate_handle::citext AND p.id <> NEW.id
    ) THEN
      candidate_handle := base_handle || '_' || lower(NEW.tagline);
      IF EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.handle = candidate_handle::citext AND p.id <> NEW.id
      ) THEN
        candidate_handle := base_handle || '_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
      END IF;
    END IF;
    NEW.handle := candidate_handle::citext;
  END IF;

  RETURN NEW;
END;
$$;
