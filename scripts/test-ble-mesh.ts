import assert from 'node:assert/strict';
import {
  BLE_DEFAULT_ARM_DISTANCE_M,
  classifyBleProximity,
  decodeBleFrameBase64,
  encodeBleFrameBase64,
  enqueuePendingBleTagPure,
  estimateBleDistanceM,
  evaluateBleTagArming,
  hashGameId32,
  hashPlayerSlot16,
  ingestBlePacket,
  mergeOfflineGossipRecord,
  resolvePlayerIdBySlotHash,
  shouldQueueBleTagFailure,
  type BleMeshFrame,
  type BleOfflineGossipRecord,
  type BlePeerTrack,
  type QueuedBleTagItem,
} from '../src/lib/bleMeshCore';

console.log('Running BLE Offline Proximity & Mesh tests...');

// 1. Deterministic hashing & 12-byte Base64 round-trip
const gameHash = hashGameId32('47c3b4f0-271f-4588-9d65-ba7236b5e4e0');
const runnerSlot = hashPlayerSlot16('8294d45b-6881-463e-80b6-fafe5bdd14af');
const hunterSlot = hashPlayerSlot16('ec9bb6c9-82f8-4591-8079-ad95eec38015');
assert.notEqual(gameHash, 0);
assert.notEqual(runnerSlot, hunterSlot);

const sampleFrame: BleMeshFrame = {
  gameHash,
  slotHash: runnerSlot,
  team: 'runner',
  floor: -1, // Basement B1
  seq: 42,
  eventKind: 'tag_gossip',
  eventTargetHash: runnerSlot,
  baroCalibrated: true,
  cloaked: false,
};

const encoded = encodeBleFrameBase64(sampleFrame);
assert.equal(encoded.length, 16, '12 bytes should encode to 16 Base64 chars');
const decoded = decodeBleFrameBase64(encoded);
assert.ok(decoded, 'Decoded frame must not be null');
assert.equal(decoded.gameHash, gameHash);
assert.equal(decoded.slotHash, runnerSlot);
assert.equal(decoded.team, 'runner');
assert.equal(decoded.floor, -1);
assert.equal(decoded.seq, 42);
assert.equal(decoded.eventKind, 'tag_gossip');
assert.equal(decoded.eventTargetHash, runnerSlot);
assert.equal(decoded.baroCalibrated, true);
assert.equal(decoded.cloaked, false);

assert.equal(decodeBleFrameBase64('not-valid'), null);

// 2. RSSI distance estimation & bands
const closeM = estimateBleDistanceM(-54);
const midM = estimateBleDistanceM(-78);
const farM = estimateBleDistanceM(-96);
assert.ok(closeM <= 3.0, `Expected <= 3m for -54dBm, got ${closeM}`);
assert.ok(midM > 3.0 && midM <= 12.0, `Expected 3..12m for -78dBm, got ${midM}`);
assert.ok(farM > 20.0, `Expected >20m for -96dBm, got ${farM}`);
assert.equal(classifyBleProximity(closeM), 'immediate');
assert.equal(classifyBleProximity(midM), 'near');
assert.equal(classifyBleProximity(20), 'far');
assert.equal(classifyBleProximity(30), 'out_of_range');

// 3. Peer ingestion ignores own echo & foreign games, keeps valid peer
const now = 1_700_000_000_000;
let peers: Record<number, BlePeerTrack> = {};

const selfEcho = ingestBlePacket({
  peers,
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash,
      slotHash: hunterSlot,
      team: 'hunter',
      floor: 2,
      seq: 1,
      eventKind: 'beacon',
      eventTargetHash: 0,
    }),
    rssi: -45,
    timestampMs: now,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now,
});
assert.equal(selfEcho.accepted, false, 'Own BLE echo must be ignored');

const otherLobby = ingestBlePacket({
  peers,
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash: hashGameId32('different-game-uuid'),
      slotHash: runnerSlot,
      team: 'runner',
      floor: 2,
      seq: 1,
      eventKind: 'beacon',
      eventTargetHash: 0,
    }),
    rssi: -50,
    timestampMs: now,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now,
});
assert.equal(otherLobby.accepted, false, 'Packets from another match must be ignored');

// 4. Cross-floor gate blocks arming when floor != myFloor
const upstairsRunner = ingestBlePacket({
  peers,
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash,
      slotHash: runnerSlot,
      team: 'runner',
      floor: 3,
      seq: 2,
      eventKind: 'beacon',
      eventTargetHash: 0,
      baroCalibrated: true,
    }),
    rssi: -52,
    timestampMs: now,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now,
});
assert.equal(upstairsRunner.accepted, true);
peers = upstairsRunner.peers;

const crossFloorEval = evaluateBleTagArming(peers, {
  myFloor: 2,
  indoorFloorEnforced: true,
  targetTeam: 'runner',
  armDistanceM: BLE_DEFAULT_ARM_DISTANCE_M,
  nowMs: now + 500,
});
assert.equal(crossFloorEval.armed, false, 'Must NOT arm across floors when indoor gate active');
assert.ok(crossFloorEval.crossFloorBlocker);
assert.match(crossFloorEval.badgeText, /\+1F BLOCKED/);

// Same-floor update arms Hunter tag
const sameFloorRunner = ingestBlePacket({
  peers,
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash,
      slotHash: runnerSlot,
      team: 'runner',
      floor: 2,
      seq: 3,
      eventKind: 'beacon',
      eventTargetHash: 0,
      baroCalibrated: true,
    }),
    rssi: -58,
    timestampMs: now + 1000,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now + 1000,
});
peers = sameFloorRunner.peers;

const sameFloorEval = evaluateBleTagArming(peers, {
  myFloor: 2,
  indoorFloorEnforced: true,
  targetTeam: 'runner',
  armDistanceM: BLE_DEFAULT_ARM_DISTANCE_M,
  nowMs: now + 1200,
});
assert.equal(sameFloorEval.armed, true, 'Same-floor close peer must arm TAG');
assert.match(sameFloorEval.badgeText, /SAME FLOOR/);

// Cloaked runner beyond 2.5m (~3.6m at -74 dBm) is hidden from BLE radar
const cloakedRes = ingestBlePacket({
  peers: {},
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash,
      slotHash: runnerSlot,
      team: 'runner',
      floor: 2,
      seq: 4,
      eventKind: 'beacon',
      eventTargetHash: 0,
      cloaked: true,
    }),
    rssi: -74,
    timestampMs: now + 2000,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now + 2000,
});
const cloakedEval = evaluateBleTagArming(cloakedRes.peers, {
  myFloor: 2,
  indoorFloorEnforced: true,
  targetTeam: 'runner',
  nowMs: now + 2100,
});
assert.equal(cloakedEval.armed, false, 'Cloaked runner beyond 2.5m should suppress BLE lock');

// 5. Offline tag gossip emission & 30s deduplication
const gossipRes = ingestBlePacket({
  peers,
  packet: {
    frameBase64: encodeBleFrameBase64({
      gameHash,
      slotHash: runnerSlot,
      team: 'hunter',
      floor: 2,
      seq: 5,
      eventKind: 'tag_gossip',
      eventTargetHash: runnerSlot,
    }),
    rssi: -60,
    timestampMs: now + 3000,
  },
  expectedGameHash: gameHash,
  ownSlotHash: hunterSlot,
  nowMs: now + 3000,
});
assert.ok(gossipRes.gossipRecord);
let queue: BleOfflineGossipRecord[] = [];
const m1 = mergeOfflineGossipRecord(queue, gossipRes.gossipRecord);
assert.equal(m1.added, true);
queue = m1.queue;
const m2 = mergeOfflineGossipRecord(queue, {
  ...gossipRes.gossipRecord,
  receivedAtMs: now + 6000,
});
assert.equal(m2.added, false, 'Duplicate tag gossip within 30s must be ignored');

// Stale peers expire after 12s
const expiredEval = evaluateBleTagArming(peers, {
  myFloor: 2,
  indoorFloorEnforced: true,
  targetTeam: 'runner',
  nowMs: now + 20_000,
});
assert.equal(expiredEval.totalActivePeers, 0, 'Peers older than 12s should expire');

// Friendly teammate beacon nearby shows friendly status instead of "No nearby"
const friendlyEval = evaluateBleTagArming(peers, {
  myFloor: 2,
  indoorFloorEnforced: true,
  targetTeam: 'hunter',
  nowMs: now + 3500,
});
assert.equal(friendlyEval.armed, false);
assert.match(friendlyEval.reason, /friendly BLE beacon/i);

// 6. Player UUID slot-hash resolution & offline tag queue
const runnerUuid = '8294d45b-6881-463e-80b6-fafe5bdd14af';
const hunterUuid = 'ec9bb6c9-82f8-4591-8079-ad95eec38015';
const roster = [
  { id: hunterUuid, team: 'hunter', status: 'active' },
  { id: runnerUuid, team: 'runner', status: 'active' },
];
assert.equal(resolvePlayerIdBySlotHash(roster, hashPlayerSlot16(runnerUuid), 'runner'), runnerUuid);
assert.equal(resolvePlayerIdBySlotHash(roster, hashPlayerSlot16(runnerUuid), 'hunter'), null);
assert.equal(shouldQueueBleTagFailure('TypeError: Network request failed'), true);
assert.equal(shouldQueueBleTagFailure('Tag cooldown (8s)'), false);

const qItem: QueuedBleTagItem = {
  id: 'q1',
  gameId: '47c3b4f0-271f-4588-9d65-ba7236b5e4e0',
  witness: {
    target_player_id: runnerUuid,
    slot_hash: hashPlayerSlot16(runnerUuid),
    distance_m: 2.1,
    rssi: -61,
    floor_level: 0,
  },
  queuedAtMs: now,
  attempts: 0,
};
const q1 = enqueuePendingBleTagPure([], qItem);
assert.equal(q1.added, true);
const qDup = enqueuePendingBleTagPure(q1.queue, { ...qItem, queuedAtMs: now + 4000 });
assert.equal(qDup.added, false, 'Duplicate queued BLE tag within 30s must dedupe');

console.log('✓ All BLE mesh protocol, floor-gate, and offline gossip assertions passed!');
