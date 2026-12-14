export interface NearbyPublicGame {
  id: string;
  code: string;
  mode_id: string;
  host_name: string;
  area_radius_m: number;
  distance_m: number;
  player_count: number;
  created_at: string;
}

export interface SavedArena {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_m: number;
  created_at?: string;
}

/**
 * Formats an integer meter distance into compact tactical copy (e.g. "120m away", "1.4km away").
 */
export function formatDistanceAway(distanceM: number): string {
  const safe = Number.isFinite(distanceM) ? Math.max(0, Math.round(distanceM)) : 0;
  if (safe >= 1000) {
    return `${(safe / 1000).toFixed(1)}km away`;
  }
  return `${safe}m away`;
}

/**
 * Formats relative lobby age in minutes/hours for public lobby discovery cards.
 */
export function formatLobbyAge(createdAtIso: string, nowMs: number = Date.now()): string {
  const parsed = Date.parse(createdAtIso);
  if (!Number.isFinite(parsed)) return 'Just opened';
  const diffMin = Math.max(0, Math.floor((nowMs - parsed) / 60_000));
  if (diffMin < 1) return 'Just opened';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  return `${diffHours}h ago`;
}

/**
 * Normalizes and filters nearby public games by valid 4+ char code and distance order.
 */
export function normalizeNearbyPublicGames(raw: unknown): NearbyPublicGame[] {
  if (!Array.isArray(raw)) return [];

  const cleaned: NearbyPublicGame[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id : '';
    const code = typeof row.code === 'string' ? row.code.trim().toUpperCase() : '';
    const modeId = typeof row.mode_id === 'string' ? row.mode_id : 'classic_chase';
    if (!id || code.length < 4) continue;

    cleaned.push({
      id,
      code,
      mode_id: modeId,
      host_name:
        typeof row.host_name === 'string' && row.host_name.trim().length > 0
          ? row.host_name.trim()
          : 'Operative',
      area_radius_m:
        typeof row.area_radius_m === 'number' && Number.isFinite(row.area_radius_m)
          ? Math.round(row.area_radius_m)
          : 500,
      distance_m:
        typeof row.distance_m === 'number' && Number.isFinite(row.distance_m)
          ? Math.max(0, Math.round(row.distance_m))
          : 0,
      player_count:
        typeof row.player_count === 'number' && Number.isFinite(row.player_count)
          ? Math.max(0, Math.round(row.player_count))
          : 1,
      created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    });
  }

  return cleaned.sort((a, b) => a.distance_m - b.distance_m);
}

/**
 * Validates and normalizes a SavedArena input before invoking save_arena RPC.
 */
export function validateSavedArenaInput(
  name: string,
  lat: number,
  lng: number,
  radiusM: number,
):
  | { ok: true; name: string; lat: number; lng: number; radiusM: number }
  | { ok: false; error: string } {
  const cleanName = name.trim();
  if (cleanName.length < 2 || cleanName.length > 64) {
    return { ok: false, error: 'Arena name must be between 2 and 64 characters.' };
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: 'Invalid latitude coordinate.' };
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, error: 'Invalid longitude coordinate.' };
  }
  const roundedRadius = Math.round(radiusM);
  if (!Number.isFinite(roundedRadius) || roundedRadius < 100 || roundedRadius > 5000) {
    return { ok: false, error: 'Arena radius must be between 100m and 5000m.' };
  }
  return { ok: true, name: cleanName, lat, lng, radiusM: roundedRadius };
}

/**
 * Normalizes rows returned by list_saved_arenas RPC.
 */
export function normalizeSavedArenas(raw: unknown): SavedArena[] {
  if (!Array.isArray(raw)) return [];
  const arenas: SavedArena[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (
      typeof row.id !== 'string' ||
      typeof row.name !== 'string' ||
      typeof row.latitude !== 'number' ||
      typeof row.longitude !== 'number' ||
      typeof row.radius_m !== 'number'
    ) {
      continue;
    }
    arenas.push({
      id: row.id,
      name: row.name,
      latitude: row.latitude,
      longitude: row.longitude,
      radius_m: Math.round(row.radius_m),
      created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    });
  }
  return arenas;
}

/**
 * Computes remaining seconds in a post-match Return-to-Start Rally Window.
 */
export function computeRallyRemainingS(
  rallyStartedAtMs: number | null,
  endRallyS: number,
  nowMs: number = Date.now(),
): number {
  if (!rallyStartedAtMs || !Number.isFinite(endRallyS) || endRallyS <= 0) return 0;
  return Math.max(0, Math.ceil((rallyStartedAtMs + endRallyS * 1000 - nowMs) / 1000));
}

/**
 * Formats compass cardinal direction + distance from player GPS coordinates back to a staging zone.
 */
export function formatReturnBearing(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  distanceMeters: number,
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLng = toRad(toLng - fromLng);
  const y = Math.sin(dLng) * Math.cos(toRad(toLat));
  const x =
    Math.cos(toRad(fromLat)) * Math.sin(toRad(toLat)) -
    Math.sin(toRad(fromLat)) * Math.cos(toRad(toLat)) * Math.cos(dLng);
  const bearingDeg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(bearingDeg / 45) % 8;
  const roundedDist = Math.max(0, Math.round(distanceMeters));
  return `${roundedDist}m ${dirs[idx]} (${Math.round(bearingDeg)}°)`;
}
