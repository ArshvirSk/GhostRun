import assert from 'node:assert';
import {
  formatDistanceAway,
  formatLobbyAge,
  normalizeNearbyPublicGames,
  validateSavedArenaInput,
  normalizeSavedArenas,
  computeRallyRemainingS,
  formatReturnBearing,
} from '../src/lib/publicDiscoveryCore';
import {
  computeBioDecayMultiplier,
  createInitialOutbreakState,
  tickBioHealth,
} from '../src/modes/outbreak_horde/engine';
import { OUTBREAK_PRESETS } from '../src/modes/outbreak_horde/types';

console.log('\n--- GhostRun PlayCulture Parity Test Suite ---\n');

// 1. Public lobby formatting & normalization
assert.strictEqual(formatDistanceAway(125), '125m away');
assert.strictEqual(formatDistanceAway(1460), '1.5km away');
assert.strictEqual(formatLobbyAge('2026-12-03T01:00:00Z', Date.parse('2026-12-03T01:05:00Z')), '5m ago');
assert.strictEqual(formatLobbyAge('2026-12-03T01:05:00Z', Date.parse('2026-12-03T01:05:10Z')), 'Just opened');

const rawPublic = [
  {
    id: 'g2',
    code: ' ab12 ',
    mode_id: 'pinpoint',
    host_name: 'Atlas',
    area_radius_m: 400,
    distance_m: 820,
    player_count: 3,
    created_at: '2026-12-03T01:00:00Z',
  },
  {
    id: 'bad',
    code: 'X',
    mode_id: 'classic_chase',
  },
  {
    id: 'g1',
    code: 'XY99',
    mode_id: 'outbreak_horde',
    host_name: 'Nova',
    area_radius_m: 600,
    distance_m: 140,
    player_count: 6,
    created_at: '2026-12-03T01:04:00Z',
  },
];
const normalizedPublic = normalizeNearbyPublicGames(rawPublic);
assert.strictEqual(normalizedPublic.length, 2, 'Invalid code row must be filtered out');
assert.strictEqual(normalizedPublic[0].code, 'XY99', 'Closest lobby must sort first');
assert.strictEqual(normalizedPublic[1].code, 'AB12', 'Codes must normalize to trimmed uppercase');
console.log('  PASS: Nearby public games filter & sort verified.');

// 2. Saved arena validation & normalization
assert.strictEqual(validateSavedArenaInput('A', 19.0, 72.8, 500).ok, false);
assert.strictEqual(validateSavedArenaInput('Park', 95.0, 72.8, 500).ok, false);
assert.strictEqual(validateSavedArenaInput('Park', 19.0, 72.8, 50).ok, false);
const validArena = validateSavedArenaInput('  Shivaji Park  ', 19.027, 72.838, 600.4);
assert.strictEqual(validArena.ok, true);
if (validArena.ok) {
  assert.strictEqual(validArena.name, 'Shivaji Park');
  assert.strictEqual(validArena.radiusM, 600);
}
const arenas = normalizeSavedArenas([
  { id: 'a1', name: 'Quad', latitude: 19.0, longitude: 72.8, radius_m: 450 },
  { invalid: true },
]);
assert.strictEqual(arenas.length, 1);
console.log('  PASS: Saved arenas validation & normalization verified.');

// 3. Outbreak rangedHealth decay scaling
assert.strictEqual(computeBioDecayMultiplier(false, 500), 1.0);
assert.strictEqual(computeBioDecayMultiplier(true, 150), 1.5);
assert.strictEqual(computeBioDecayMultiplier(true, 30), 0.7);
assert.strictEqual(computeBioDecayMultiplier(true, 80), 1.0);

const match = createInitialOutbreakState('g-out', ['z1', 'r1'], 'z1', OUTBREAK_PRESETS.standard);
const farStep = tickBioHealth(match.players['r1'], 10, Date.now(), OUTBREAK_PRESETS.standard, {
  rangedHealth: true,
  distanceToNearestSafeM: 200,
});
assert.strictEqual(farStep.updatedPlayer.bioHealthSeconds, 360 - 15);
const safeStep = tickBioHealth(match.players['r1'], 10, Date.now(), OUTBREAK_PRESETS.standard, {
  rangedHealth: true,
  distanceToNearestSafeM: 20,
});
assert.strictEqual(safeStep.updatedPlayer.bioHealthSeconds, 360 - 7);
console.log('  PASS: Outbreak rangedHealth multiplier & tickBioHealth verified.');

// 4. End-of-game Rally window & return compass bearing
const startedAt = 1_700_000_000_000;
assert.strictEqual(computeRallyRemainingS(startedAt, 120, startedAt + 30_000), 90);
assert.strictEqual(computeRallyRemainingS(startedAt, 120, startedAt + 130_000), 0);
assert.strictEqual(computeRallyRemainingS(null, 120, startedAt), 0);
const bearingStr = formatReturnBearing(19.0, 72.8, 19.01, 72.8, 1112);
assert.ok(bearingStr.includes('1112m N'), `Expected North bearing, got ${bearingStr}`);
console.log('  PASS: Post-match rally countdown & return vector verified.');
