/**
 * Pure Phone-to-Phone BLE Proximity & Offline Tag Gossip Core.
 *
 * Zero React Native / Android dependencies — safe to run in Hermes, Web, and Node tests.
 * Encodes a compact 12-byte non-PII manufacturer frame (ID 0x6752 = 'GR') carrying:
 *   [0..3]  uint32 LE gameHash      (FNV-1a of gameId so adjacent lobbies ignore each other)
 *   [4..5]  uint16 LE slotHash      (FNV-1a 16-bit of playerId)
 *   [6]     uint8     teamCode      (0=runner, 1=hunter, 2=vip, 3=other)
 *   [7]     int8      floorLevel    (clamped -20..60 barometer/manual floor)
 *   [8]     uint8     seq           (0..255 rolling packet/event counter)
 *   [9]     uint8     eventKind     (0=beacon, 1=tag_gossip, 2=sos_alert)
 *   [10..11]uint16 LE targetHash    (optional 16-bit tagged target slot for offline gossip)
 *   -- Wait: pack team + flags cleanly into byte [6] so total stays 12 bytes:
 *      byte [6] bits 0..1 = teamCode (0..3), bits 2..7 = flags (bit 2: baroCalibrated, bit 3: cloaked)
 */

export const GHOSTRUN_BLE_MANUFACTURER_ID = 0x6752;
export const GHOSTRUN_BLE_FRAME_BYTES = 12;
export const BLE_PEER_TTL_MS = 12_000;
export const BLE_DEFAULT_TX_POWER_1M = -59;
export const BLE_DEFAULT_PATH_LOSS_N = 2.7;
export const BLE_DEFAULT_ARM_DISTANCE_M = 12;

export type BleTeamRole = 'runner' | 'hunter' | 'vip' | 'other';
export type BleEventKind = 'beacon' | 'tag_gossip' | 'sos';
export type BleProximityBand = 'immediate' | 'near' | 'far' | 'out_of_range';

export interface BleMeshFrame {
  gameHash: number;
  slotHash: number;
  team: BleTeamRole;
  floor: number;
  seq: number;
  eventKind: BleEventKind;
  eventTargetHash: number;
  baroCalibrated?: boolean;
  cloaked?: boolean;
}

export interface BleObservedPacket {
  frameBase64: string;
  rssi: number;
  timestampMs: number;
}

export interface BlePeerTrack {
  slotHash: number;
  team: BleTeamRole;
  floor: number;
  rssiSmoothed: number;
  distanceM: number;
  band: BleProximityBand;
  lastSeq: number;
  lastSeenMs: number;
  baroCalibrated: boolean;
  cloaked: boolean;
  eventKind: BleEventKind;
  eventTargetHash: number;
}

export interface BleOfflineGossipRecord {
  key: string;
  gameHash: number;
  taggerSlotHash: number;
  targetSlotHash: number;
  floor: number;
  seq: number;
  receivedAtMs: number;
  source: 'local' | 'ble_mesh';
  synced: boolean;
}

export interface BleArmingEvaluation {
  armed: boolean;
  closestPeer: BlePeerTrack | null;
  crossFloorBlocker: BlePeerTrack | null;
  sameFloorCount: number;
  diffFloorCount: number;
  totalActivePeers: number;
  badgeText: string;
  reason: string;
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >>> 18) & 0x3f];
    out += B64_ALPHABET[(triplet >>> 12) & 0x3f];
    out += has1 ? B64_ALPHABET[(triplet >>> 6) & 0x3f] : '=';
    out += has2 ? B64_ALPHABET[triplet & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array | null {
  if (!b64 || typeof b64 !== 'string') return null;
  const clean = b64.replace(/\s+/g, '');
  if (clean.length === 0 || clean.length % 4 !== 0) return null;

  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) {
    lookup[B64_ALPHABET.charCodeAt(i)] = i;
  }

  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length / 4) * 3 - padding);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charAt(i + 2);
    const c3 = clean.charAt(i + 3);
    if (c0 >= 128 || c1 >= 128 || lookup[c0] < 0 || lookup[c1] < 0) return null;

    const v0 = lookup[c0];
    const v1 = lookup[c1];
    const v2 = c2 === '=' ? 0 : c2.charCodeAt(0) < 128 ? lookup[c2.charCodeAt(0)] : -1;
    const v3 = c3 === '=' ? 0 : c3.charCodeAt(0) < 128 ? lookup[c3.charCodeAt(0)] : -1;
    if (v2 < 0 || v3 < 0) return null;

    const triplet = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outIdx++] = (triplet >>> 16) & 0xff;
    if (c2 !== '=') out[outIdx++] = (triplet >>> 8) & 0xff;
    if (c3 !== '=') out[outIdx++] = triplet & 0xff;
  }
  return out;
}

/**
 * Deterministic 32-bit FNV-1a hash of gameId/code string.
 */
export function hashGameId32(gameId: string): number {
  let h = 0x811c9dc5;
  const src = String(gameId || '').trim();
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic 16-bit non-PII slot identifier derived from playerId/name.
 */
export function hashPlayerSlot16(playerKey: string): number {
  const h = hashGameId32(playerKey);
  return (h ^ (h >>> 16)) & 0xffff || 1;
}

function teamToCode(team: BleTeamRole): number {
  if (team === 'runner') return 0;
  if (team === 'hunter') return 1;
  if (team === 'vip') return 2;
  return 3;
}

function codeToTeam(code: number): BleTeamRole {
  switch (code & 0x03) {
    case 0:
      return 'runner';
    case 1:
      return 'hunter';
    case 2:
      return 'vip';
    default:
      return 'other';
  }
}

function eventKindToCode(kind: BleEventKind): number {
  if (kind === 'tag_gossip') return 1;
  if (kind === 'sos') return 2;
  return 0;
}

function codeToEventKind(code: number): BleEventKind {
  if (code === 1) return 'tag_gossip';
  if (code === 2) return 'sos';
  return 'beacon';
}

export function encodeBleFrameBytes(frame: BleMeshFrame): Uint8Array {
  const buf = new Uint8Array(GHOSTRUN_BLE_FRAME_BYTES);
  const g = frame.gameHash >>> 0;
  buf[0] = g & 0xff;
  buf[1] = (g >>> 8) & 0xff;
  buf[2] = (g >>> 16) & 0xff;
  buf[3] = (g >>> 24) & 0xff;

  const s = frame.slotHash & 0xffff;
  buf[4] = s & 0xff;
  buf[5] = (s >>> 8) & 0xff;

  let metaByte = teamToCode(frame.team) & 0x03;
  if (frame.baroCalibrated) metaByte |= 0x04;
  if (frame.cloaked) metaByte |= 0x08;
  buf[6] = metaByte;

  const clampedFloor = Math.max(-20, Math.min(60, Math.round(frame.floor)));
  buf[7] = clampedFloor & 0xff;
  buf[8] = frame.seq & 0xff;
  buf[9] = eventKindToCode(frame.eventKind) & 0xff;

  const target = frame.eventTargetHash & 0xffff;
  buf[10] = target & 0xff;
  buf[11] = (target >>> 8) & 0xff;

  return buf;
}

export function decodeBleFrameBytes(bytes: Uint8Array): BleMeshFrame | null {
  if (!bytes || bytes.length < GHOSTRUN_BLE_FRAME_BYTES) return null;

  const gameHash =
    ((bytes[0] ?? 0) |
      ((bytes[1] ?? 0) << 8) |
      ((bytes[2] ?? 0) << 16) |
      ((bytes[3] ?? 0) << 24)) >>>
    0;
  const slotHash = ((bytes[4] ?? 0) | ((bytes[5] ?? 0) << 8)) & 0xffff;
  const metaByte = bytes[6] ?? 0;
  const team = codeToTeam(metaByte & 0x03);
  const baroCalibrated = Boolean(metaByte & 0x04);
  const cloaked = Boolean(metaByte & 0x08);

  const rawFloor = bytes[7] ?? 0;
  const floor = rawFloor > 127 ? rawFloor - 256 : rawFloor;
  const seq = bytes[8] ?? 0;
  const eventKind = codeToEventKind(bytes[9] ?? 0);
  const eventTargetHash = ((bytes[10] ?? 0) | ((bytes[11] ?? 0) << 8)) & 0xffff;

  if (slotHash === 0 || floor < -20 || floor > 60) return null;

  return {
    gameHash,
    slotHash,
    team,
    floor,
    seq,
    eventKind,
    eventTargetHash,
    baroCalibrated,
    cloaked,
  };
}

export function encodeBleFrameBase64(frame: BleMeshFrame): string {
  return bytesToBase64(encodeBleFrameBytes(frame));
}

export function decodeBleFrameBase64(b64: string): BleMeshFrame | null {
  const bytes = base64ToBytes(b64);
  if (!bytes) return null;
  return decodeBleFrameBytes(bytes);
}

/**
 * Estimates physical separation (meters) from RSSI using indoor log-distance path loss.
 */
export function estimateBleDistanceM(
  rssi: number,
  txPowerAt1m: number = BLE_DEFAULT_TX_POWER_1M,
  pathLossN: number = BLE_DEFAULT_PATH_LOSS_N,
): number {
  const clampedRssi = Math.max(-105, Math.min(-25, Number.isFinite(rssi) ? rssi : -95));
  const exponent = (txPowerAt1m - clampedRssi) / (10 * Math.max(1.8, pathLossN));
  const raw = Math.pow(10, exponent);
  return Math.max(0.5, Math.min(80, Math.round(raw * 10) / 10));
}

export function smoothRssi(prevRssi: number | null, nextRssi: number, alpha = 0.4): number {
  if (prevRssi === null || !Number.isFinite(prevRssi)) return nextRssi;
  return prevRssi * (1 - alpha) + nextRssi * alpha;
}

export function classifyBleProximity(distanceMeters: number): BleProximityBand {
  if (distanceMeters <= 3.0) return 'immediate';
  if (distanceMeters <= 12.0) return 'near';
  if (distanceMeters <= 25.0) return 'far';
  return 'out_of_range';
}

export function formatBleSlotHex(slotHash: number): string {
  return `BLE-${(slotHash & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Upserts a received BLE packet into the peer map while pruning stale peers and
 * returning any newly decoded offline tag gossip record.
 */
export function ingestBlePacket(params: {
  peers: Record<number, BlePeerTrack>;
  packet: BleObservedPacket;
  expectedGameHash: number;
  ownSlotHash: number;
  nowMs?: number;
  ttlMs?: number;
}): {
  peers: Record<number, BlePeerTrack>;
  accepted: boolean;
  frame: BleMeshFrame | null;
  gossipRecord: BleOfflineGossipRecord | null;
} {
  const nowMs = params.nowMs ?? params.packet.timestampMs ?? Date.now();
  const ttlMs = params.ttlMs ?? BLE_PEER_TTL_MS;

  const pruned: Record<number, BlePeerTrack> = {};
  for (const [k, track] of Object.entries(params.peers)) {
    if (nowMs - track.lastSeenMs <= ttlMs) {
      pruned[Number(k)] = track;
    }
  }

  const frame = decodeBleFrameBase64(params.packet.frameBase64);
  if (!frame || frame.gameHash !== params.expectedGameHash >>> 0) {
    return { peers: pruned, accepted: false, frame: null, gossipRecord: null };
  }
  if (frame.slotHash === (params.ownSlotHash & 0xffff)) {
    return { peers: pruned, accepted: false, frame, gossipRecord: null };
  }

  const existing = pruned[frame.slotHash];
  const rssiSmoothed = smoothRssi(existing ? existing.rssiSmoothed : null, params.packet.rssi);
  const distM = estimateBleDistanceM(rssiSmoothed);

  const track: BlePeerTrack = {
    slotHash: frame.slotHash,
    team: frame.team,
    floor: frame.floor,
    rssiSmoothed,
    distanceM: distM,
    band: classifyBleProximity(distM),
    lastSeq: frame.seq,
    lastSeenMs: nowMs,
    baroCalibrated: Boolean(frame.baroCalibrated),
    cloaked: Boolean(frame.cloaked),
    eventKind: frame.eventKind,
    eventTargetHash: frame.eventTargetHash,
  };
  pruned[frame.slotHash] = track;

  let gossipRecord: BleOfflineGossipRecord | null = null;
  if (frame.eventKind === 'tag_gossip' && frame.eventTargetHash > 0) {
    gossipRecord = {
      key: `${frame.gameHash}:${frame.eventTargetHash}`,
      gameHash: frame.gameHash,
      taggerSlotHash: frame.slotHash,
      targetSlotHash: frame.eventTargetHash,
      floor: frame.floor,
      seq: frame.seq,
      receivedAtMs: nowMs,
      source: 'ble_mesh',
      synced: false,
    };
  }

  return { peers: pruned, accepted: true, frame, gossipRecord };
}

/**
 * Evaluates whether BLE confirms a same-floor opponent inside tagging range.
 * Prevents false vertical tags across stairwells/ceilings when floor calibration differs.
 */
export function evaluateBleTagArming(
  peersMap: Record<number, BlePeerTrack>,
  options: {
    myFloor: number;
    indoorFloorEnforced: boolean;
    targetTeam?: BleTeamRole | 'any';
    armDistanceM?: number;
    nowMs?: number;
    ttlMs?: number;
  },
): BleArmingEvaluation {
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? BLE_PEER_TTL_MS;
  const armDistanceM = options.armDistanceM ?? BLE_DEFAULT_ARM_DISTANCE_M;
  const targetTeam = options.targetTeam ?? 'runner';

  const freshPeers = Object.values(peersMap).filter((p) => nowMs - p.lastSeenMs <= ttlMs);
  const active = freshPeers
    .filter((p) => targetTeam === 'any' || p.team === targetTeam || p.team === 'vip')
    .filter((p) => !p.cloaked || p.distanceM <= 2.5)
    .sort((a, b) => a.distanceM - b.distanceM);

  let sameFloorCount = 0;
  let diffFloorCount = 0;
  let closestEligible: BlePeerTrack | null = null;
  let crossFloorBlocker: BlePeerTrack | null = null;

  for (const peer of active) {
    const floorDelta = Math.abs(peer.floor - Math.round(options.myFloor));
    const sameFloor = !options.indoorFloorEnforced || floorDelta === 0;
    if (sameFloor) {
      sameFloorCount += 1;
      if (!closestEligible) closestEligible = peer;
    } else {
      diffFloorCount += 1;
      if (!crossFloorBlocker) crossFloorBlocker = peer;
    }
  }

  const armed = Boolean(closestEligible && closestEligible.distanceM <= armDistanceM);

  let badgeText = 'BLE SCANNING';
  let reason =
    freshPeers.length > 0
      ? `${freshPeers.length} friendly BLE beacon${freshPeers.length === 1 ? '' : 's'} nearby — awaiting ${targetTeam === 'any' ? 'target' : targetTeam}.`
      : 'No nearby GhostRun BLE beacons detected.';

  if (closestEligible) {
    const roundedM = Math.max(1, Math.round(closestEligible.distanceM));
    if (armed) {
      badgeText = options.indoorFloorEnforced
        ? `BLE ~${roundedM}M · SAME FLOOR`
        : `BLE ~${roundedM}M · ARMED`;
      reason = `BLE confirms target within ${roundedM}m${options.indoorFloorEnforced ? ' on your floor' : ''}.`;
    } else {
      badgeText = `BLE ~${roundedM}M · CLOSING`;
      reason = `Closest BLE peer is ~${roundedM}m away (arm range <= ${armDistanceM}m).`;
    }
  } else if (crossFloorBlocker) {
    const delta = crossFloorBlocker.floor - Math.round(options.myFloor);
    const absDelta = Math.abs(delta);
    const dir = delta > 0 ? `+${absDelta}F` : `-${absDelta}F`;
    const roundedM = Math.max(1, Math.round(crossFloorBlocker.distanceM));
    badgeText = `BLE ~${roundedM}M · ${dir} BLOCKED`;
    reason = `Nearby signal detected ${absDelta} floor(s) away — same-floor gate prevents cross-floor tag.`;
  }

  return {
    armed,
    closestPeer: closestEligible,
    crossFloorBlocker,
    sameFloorCount,
    diffFloorCount,
    totalActivePeers: active.length,
    badgeText,
    reason,
  };
}

/**
 * Deduplicates incoming BLE offline tag gossip against existing records within a 30s window.
 */
export function mergeOfflineGossipRecord(
  existing: BleOfflineGossipRecord[],
  incoming: BleOfflineGossipRecord,
  dedupeWindowMs = 30_000,
): { queue: BleOfflineGossipRecord[]; added: boolean } {
  const duplicate = existing.some(
    (item) =>
      item.gameHash === incoming.gameHash &&
      item.targetSlotHash === incoming.targetSlotHash &&
      Math.abs(item.receivedAtMs - incoming.receivedAtMs) < dedupeWindowMs,
  );
  if (duplicate) {
    return { queue: existing, added: false };
  }
  const next = [incoming, ...existing].slice(0, 64);
  return { queue: next, added: true };
}

export interface BleWitnessPayload {
  target_player_id: string;
  slot_hash: number;
  distance_m: number;
  rssi: number;
  floor_level: number;
}

export interface QueuedBleTagItem {
  id: string;
  gameId: string;
  witness: BleWitnessPayload;
  queuedAtMs: number;
  attempts: number;
}

/**
 * Resolves a peer's 16-bit BLE slotHash back to its GhostRun player UUID
 * from the active match roster (non-spectator active players).
 */
export function resolvePlayerIdBySlotHash(
  players: readonly { id: string; status?: string; team?: string }[],
  slotHash: number,
  targetTeam?: 'runner' | 'hunter' | 'any',
): string | null {
  if (!slotHash) return null;
  for (const p of players) {
    if (!p?.id) continue;
    if (p.status && p.status !== 'active') continue;
    if (targetTeam && targetTeam !== 'any' && p.team && p.team !== targetTeam) continue;
    if (hashPlayerSlot16(p.id) === (slotHash & 0xffff)) {
      return p.id;
    }
  }
  return null;
}

/**
 * Returns true when a failed attempt_tag call indicates temporary connectivity loss
 * so a close-range BLE witness tag can safely queue for automatic retry.
 */
export function shouldQueueBleTagFailure(errorMsg?: string | null): boolean {
  if (!errorMsg) return false;
  return /(network|failed to fetch|fetch failed|timeout|timed out|offline|connection|socket|econn)/i.test(
    errorMsg,
  );
}

export function enqueuePendingBleTagPure(
  queue: QueuedBleTagItem[],
  item: QueuedBleTagItem,
  maxItems = 24,
  dedupeWindowMs = 30_000,
): { queue: QueuedBleTagItem[]; added: boolean } {
  const duplicate = queue.some(
    (q) =>
      q.gameId === item.gameId &&
      q.witness.target_player_id === item.witness.target_player_id &&
      Math.abs(q.queuedAtMs - item.queuedAtMs) < dedupeWindowMs,
  );
  if (duplicate) return { queue, added: false };
  return { queue: [...queue, item].slice(-maxItems), added: true };
}
