/**
 * Pure Offline Start-Sync & Proximity Tag Core
 *
 * Enables offline / low-signal devices to sync match timers, geofence boundaries,
 * and in-person QR tag verification without active internet connectivity.
 */

export interface OfflineTagRecord {
  targetName: string;
  targetTeam: string;
  taggedAtMs: number;
  distanceM?: number;
}

export interface OfflineMatchBundle {
  version: 1;
  gameId: string;
  code: string;
  modeId: string;
  modeName: string;
  headStartS: number;
  durationS: number;
  endRallyS: number;
  pingIntervalS: number;
  startedAtMs: number;
  area: {
    latitude: number;
    longitude: number;
    radiusM: number;
  };
  rangedHealth?: boolean;
  initialHealthS?: number;
  offlineTags?: OfflineTagRecord[];
}

export interface OfflineClockSnapshot {
  phase: 'head_start' | 'live' | 'end_rally' | 'ended';
  phaseSecondsLeft: number;
  totalRemainingS: number;
  nextPingInS: number;
  progressPct: number;
}

export interface ParsedPlayerTagQr {
  gameId: string;
  playerName: string;
  team: string;
}

/**
 * Encodes an OfflineMatchBundle into a compact QR-friendly deep link:
 * ghost-run://start?v=1&g=...&c=ABCD&m=outbreak_horde&...
 */
export function buildOfflineStartUrl(bundle: OfflineMatchBundle): string {
  const params = new URLSearchParams();
  params.set('v', '1');
  params.set('g', bundle.gameId);
  params.set('c', bundle.code.trim().toUpperCase().slice(0, 4));
  params.set('m', bundle.modeId);
  params.set('mn', bundle.modeName);
  params.set('st', String(Math.round(bundle.startedAtMs)));
  params.set('hs', String(Math.max(0, Math.round(bundle.headStartS))));
  params.set('d', String(Math.max(60, Math.round(bundle.durationS))));
  params.set('er', String(Math.max(0, Math.round(bundle.endRallyS))));
  params.set('pi', String(Math.max(15, Math.round(bundle.pingIntervalS))));
  params.set('lat', bundle.area.latitude.toFixed(6));
  params.set('lng', bundle.area.longitude.toFixed(6));
  params.set('r', String(Math.max(100, Math.round(bundle.area.radiusM))));
  if (bundle.initialHealthS && bundle.initialHealthS > 0) {
    params.set('hp', String(Math.round(bundle.initialHealthS)));
  }
  return `ghost-run://start?${params.toString()}`;
}

/**
 * Parses a scanned offline Start Code URL back into a validated OfflineMatchBundle.
 */
export function parseOfflineStartUrl(raw: string): OfflineMatchBundle | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const isStartUri =
    /^ghost-?run:\/\/start\?/i.test(trimmed) ||
    /^https?:\/\/[^/]+\/start\?/i.test(trimmed);
  if (!isStartUri) return null;

  const qIdx = trimmed.indexOf('?');
  if (qIdx === -1) return null;

  const params = new URLSearchParams(trimmed.slice(qIdx + 1));
  const gameId = params.get('g')?.trim() || '';
  const code = (params.get('c') || '').trim().toUpperCase();
  const modeId = params.get('m')?.trim() || '';
  const modeName = params.get('mn')?.trim() || modeId || 'GhostRun';

  const startedAtMs = Number(params.get('st'));
  const headStartS = Number(params.get('hs') ?? 0);
  const durationS = Number(params.get('d'));
  const endRallyS = Number(params.get('er') ?? 0);
  const pingIntervalS = Number(params.get('pi') ?? 90);
  const latitude = Number(params.get('lat'));
  const longitude = Number(params.get('lng'));
  const radiusM = Number(params.get('r'));
  const initialHealthRaw = params.get('hp');

  if (!gameId || !modeId || !/^[A-Z0-9]{4}$/.test(code)) return null;
  if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) return null;
  if (!Number.isFinite(durationS) || durationS <= 0) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(radiusM)) {
    return null;
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180 || radiusM < 100) {
    return null;
  }

  return {
    version: 1,
    gameId,
    code,
    modeId,
    modeName,
    headStartS: Math.max(0, Number.isFinite(headStartS) ? headStartS : 0),
    durationS: Math.max(60, durationS),
    endRallyS: Math.max(0, Number.isFinite(endRallyS) ? endRallyS : 0),
    pingIntervalS: Math.max(15, Number.isFinite(pingIntervalS) ? pingIntervalS : 90),
    startedAtMs,
    area: { latitude, longitude, radiusM },
    ...(initialHealthRaw && Number.isFinite(Number(initialHealthRaw))
      ? { initialHealthS: Math.max(60, Number(initialHealthRaw)) }
      : {}),
  };
}

/**
 * Evaluates live phase & countdown timers purely from elapsed wall clock time.
 */
export function computeOfflineMatchClock(
  bundle: OfflineMatchBundle,
  nowMs: number = Date.now()
): OfflineClockSnapshot {
  const elapsedS = Math.max(0, Math.floor((nowMs - bundle.startedAtMs) / 1000));
  const headStartEndS = bundle.headStartS;
  const liveEndS = headStartEndS + bundle.durationS;
  const rallyEndS = liveEndS + bundle.endRallyS;

  if (elapsedS < headStartEndS) {
    return {
      phase: 'head_start',
      phaseSecondsLeft: headStartEndS - elapsedS,
      totalRemainingS: rallyEndS - elapsedS,
      nextPingInS: Math.max(0, headStartEndS - elapsedS + bundle.pingIntervalS),
      progressPct: 0,
    };
  }

  if (elapsedS < liveEndS) {
    const liveElapsed = elapsedS - headStartEndS;
    const modPing = liveElapsed % bundle.pingIntervalS;
    return {
      phase: 'live',
      phaseSecondsLeft: liveEndS - elapsedS,
      totalRemainingS: rallyEndS - elapsedS,
      nextPingInS: bundle.pingIntervalS - modPing,
      progressPct: Math.min(100, Math.max(0, (liveElapsed / bundle.durationS) * 100)),
    };
  }

  if (bundle.endRallyS > 0 && elapsedS < rallyEndS) {
    return {
      phase: 'end_rally',
      phaseSecondsLeft: rallyEndS - elapsedS,
      totalRemainingS: rallyEndS - elapsedS,
      nextPingInS: 0,
      progressPct: 100,
    };
  }

  return {
    phase: 'ended',
    phaseSecondsLeft: 0,
    totalRemainingS: 0,
    nextPingInS: 0,
    progressPct: 100,
  };
}

/**
 * Generates an in-person offline player pass QR payload for tag/infection proof.
 */
export function encodePlayerTagQr(
  gameId: string,
  playerName: string,
  team: string = 'runner'
): string {
  const params = new URLSearchParams();
  params.set('g', gameId.trim());
  params.set('p', playerName.trim() || 'OPERATIVE');
  params.set('t', team.trim() || 'runner');
  return `ghost-run://tag?${params.toString()}`;
}

/**
 * Parses an in-person offline player pass QR payload.
 */
export function parsePlayerTagQr(raw: string): ParsedPlayerTagQr | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^ghost-?run:\/\/tag\?/i.test(trimmed)) return null;
  const qIdx = trimmed.indexOf('?');
  if (qIdx === -1) return null;
  const params = new URLSearchParams(trimmed.slice(qIdx + 1));
  const gameId = params.get('g')?.trim();
  const playerName = params.get('p')?.trim();
  const team = params.get('t')?.trim() || 'runner';
  if (!gameId || !playerName) return null;
  return { gameId, playerName, team };
}
