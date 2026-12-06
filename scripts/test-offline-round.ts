import assert from 'node:assert/strict';
import {
  buildOfflineStartUrl,
  parseOfflineStartUrl,
  computeOfflineMatchClock,
  encodePlayerTagQr,
  parsePlayerTagQr,
  OfflineMatchBundle,
} from '../src/lib/offlineStartSyncCore';

console.log('\n--- GhostRun Offline Start Sync & Proximity QR Suite ---\n');

const sampleBundle: OfflineMatchBundle = {
  version: 1,
  gameId: '11111111-2222-3333-4444-555555555555',
  code: 'k9p2',
  modeId: 'outbreak_horde',
  modeName: 'Outbreak Horde',
  headStartS: 120,
  durationS: 1800,
  endRallyS: 120,
  pingIntervalS: 90,
  startedAtMs: 1_765_000_000_000,
  area: {
    latitude: 19.07609,
    longitude: 72.877426,
    radiusM: 600,
  },
  initialHealthS: 360,
};

// 1. Round-trip Start Code URL encode/decode
{
  const url = buildOfflineStartUrl(sampleBundle);
  assert.ok(url.startsWith('ghost-run://start?'));
  const parsed = parseOfflineStartUrl(url);
  assert.ok(parsed, 'Start Code URL must parse cleanly');
  assert.equal(parsed!.code, 'K9P2');
  assert.equal(parsed!.modeId, 'outbreak_horde');
  assert.equal(parsed!.headStartS, 120);
  assert.equal(parsed!.durationS, 1800);
  assert.equal(parsed!.endRallyS, 120);
  assert.equal(parsed!.initialHealthS, 360);
  assert.equal(parsed!.area.radiusM, 600);
  console.log('PASS 1: Start Code URL encode/decode round-trip');
}

// 2. Reject invalid Start Code URLs
{
  assert.equal(parseOfflineStartUrl('ghost-run://join?code=ABCD'), null);
  assert.equal(parseOfflineStartUrl('ghost-run://start?g=1&c=XX'), null);
  assert.equal(parseOfflineStartUrl(''), null);
  console.log('PASS 2: Malformed Start Code URLs safely rejected');
}

// 3. Offline Match Clock Phases
{
  const base = sampleBundle.startedAtMs;
  const hs = computeOfflineMatchClock(sampleBundle, base + 30_000);
  assert.equal(hs.phase, 'head_start');
  assert.equal(hs.phaseSecondsLeft, 90);

  const live = computeOfflineMatchClock(sampleBundle, base + 120_000 + 45_000);
  assert.equal(live.phase, 'live');
  assert.equal(live.phaseSecondsLeft, 1755);
  assert.equal(live.nextPingInS, 45);

  const rally = computeOfflineMatchClock(sampleBundle, base + (120 + 1800 + 20) * 1000);
  assert.equal(rally.phase, 'end_rally');
  assert.equal(rally.phaseSecondsLeft, 100);

  const ended = computeOfflineMatchClock(sampleBundle, base + (120 + 1800 + 150) * 1000);
  assert.equal(ended.phase, 'ended');
  assert.equal(ended.phaseSecondsLeft, 0);
  console.log('PASS 3: Offline match clock phase transitions verified');
}

// 4. In-person Player Tag QR Pass encode/decode
{
  const tagQr = encodePlayerTagQr(sampleBundle.gameId, 'AlphaOp', 'runner');
  const parsedTag = parsePlayerTagQr(tagQr);
  assert.ok(parsedTag);
  assert.equal(parsedTag!.gameId, sampleBundle.gameId);
  assert.equal(parsedTag!.playerName, 'AlphaOp');
  assert.equal(parsedTag!.team, 'runner');
  assert.equal(parsePlayerTagQr('ghost-run://start?g=1'), null);
  console.log('PASS 4: Player Tag QR encode/decode verified');
}

console.log('\nAll 4 Offline Start Sync & Proximity QR tests passed.\n');
