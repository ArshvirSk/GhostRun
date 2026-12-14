import { supabase } from './supabase';
import {
  NearbyPublicGame,
  SavedArena,
  normalizeNearbyPublicGames,
  normalizeSavedArenas,
  validateSavedArenaInput,
} from './publicDiscoveryCore';

export type { NearbyPublicGame, SavedArena } from './publicDiscoveryCore';
export { formatDistanceAway, formatLobbyAge } from './publicDiscoveryCore';

/**
 * Fetches nearby open lobbies (`is_public = true`, status = 'lobby') ordered by distance.
 */
export async function fetchNearbyPublicGames(
  lat: number,
  lng: number,
  radiusM: number = 5000,
): Promise<{ games: NearbyPublicGame[]; error: string | null }> {
  if (!supabase) {
    return { games: [], error: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase.rpc('list_nearby_public_games', {
    p_lat: lat,
    p_lng: lng,
    p_radius_m: radiusM,
  });

  if (error) {
    return { games: [], error: error.message };
  }

  return { games: normalizeNearbyPublicGames(data), error: null };
}

/**
 * Updates lobby visibility (`Private` vs `Nearby Public`) for an organiser (host or co-host).
 */
export async function setGameVisibilityOnServer(
  gameId: string,
  isPublic: boolean,
): Promise<{ isPublic: boolean; error: string | null }> {
  if (!supabase) {
    return { isPublic: false, error: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase.rpc('set_game_visibility', {
    p_game_id: gameId,
    p_is_public: isPublic,
  });

  if (error) {
    return { isPublic: !isPublic, error: error.message };
  }

  return { isPublic: Boolean(data), error: null };
}

/**
 * Promotes or demotes a lobby player as co-host (primary host only).
 */
export async function toggleCoHostOnServer(
  gameId: string,
  targetUserId: string,
): Promise<{ coHostIds: string[] | null; error: string | null }> {
  if (!supabase) {
    return { coHostIds: null, error: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase.rpc('toggle_co_host', {
    p_game_id: gameId,
    p_target_user_id: targetUserId,
  });

  if (error) {
    return { coHostIds: null, error: error.message };
  }

  const ids = Array.isArray(data) ? data.filter((v): v is string => typeof v === 'string') : [];
  return { coHostIds: ids, error: null };
}

/**
 * Lists the signed-in user's saved reusable arenas.
 */
export async function listSavedArenasFromServer(): Promise<{
  arenas: SavedArena[];
  error: string | null;
}> {
  if (!supabase) {
    return { arenas: [], error: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase.rpc('list_saved_arenas');
  if (error) {
    return { arenas: [], error: error.message };
  }

  return { arenas: normalizeSavedArenas(data), error: null };
}

/**
 * Saves a reusable geofence arena for the signed-in user.
 */
export async function saveArenaToServer(
  name: string,
  lat: number,
  lng: number,
  radiusM: number,
): Promise<{ arena: SavedArena | null; error: string | null }> {
  if (!supabase) {
    return { arena: null, error: 'Supabase is not configured.' };
  }

  const check = validateSavedArenaInput(name, lat, lng, radiusM);
  if (!check.ok) {
    return { arena: null, error: check.error };
  }

  const { data, error } = await supabase.rpc('save_arena', {
    p_name: check.name,
    p_lat: check.lat,
    p_lng: check.lng,
    p_radius_m: check.radiusM,
  });

  if (error) {
    return { arena: null, error: error.message };
  }

  const normalized = normalizeSavedArenas([data]);
  return { arena: normalized[0] ?? null, error: null };
}

/**
 * Deletes one saved arena owned by the signed-in user.
 */
export async function deleteSavedArenaFromServer(
  arenaId: string,
): Promise<{ ok: boolean; error: string | null }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  const { data, error } = await supabase.rpc('delete_saved_arena', {
    p_arena_id: arenaId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  return { ok: Boolean(data), error: null };
}
