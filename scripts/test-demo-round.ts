import assert from 'node:assert/strict';
import { projectPoint } from '../src/lib/geo';
import {
  attemptDemoTag,
  createDemoRoundState,
  DEFAULT_DEMO_CENTER,
  moveDemoPlayer,
  stepDemoRound,
  triggerDemoCloak,
  triggerDemoHeat,
} from '../src/lib/demoRoundCore';

console.log('\n--- NF-01 Playable Solo Bot Demo Round Tests ---');

// 1. Initialization for Runner & Hunter
const runnerInit = createDemoRoundState('runner', DEFAULT_DEMO_CENTER);
assert.equal(runnerInit.bots.length, 3);
assert.ok(runnerInit.bots.every((b) => b.role === 'hunter' && !b.tagged));
assert.equal(runnerInit.cloakCharges, 2);

const hunterInit = createDemoRoundState('hunter', DEFAULT_DEMO_CENTER);
assert.ok(hunterInit.bots.every((b) => b.role === 'runner'));
assert.equal(hunterInit.heatCharges, 3);

// 2. Cloak blocks radar ping disclosure during ping tick
const cloaked = triggerDemoCloak(runnerInit);
assert.ok(cloaked.ok);
let s = cloaked.state;
for (let t = 0; t < 21; t += 1) {
  s = stepDemoRound(s, 1);
}
assert.equal(s.playerPingPos, null, 'Cloak suppresses radar ping broadcast');
assert.ok(s.pingsSurvived >= 1);

// 3. HEAT pulse detects hot/cold & enforces cooldown
const hotHunterState: typeof hunterInit = {
  ...hunterInit,
  playerPos: projectPoint(hunterInit.bots[0].position, 40, 0),
};
const heat1 = triggerDemoHeat(hotHunterState);
assert.ok(heat1.ok);
assert.equal(heat1.state.lastHeatResult?.hot, true);
assert.equal(heat1.state.heatCharges, 2);
const heatCooldownReject = triggerDemoHeat(heat1.state);
assert.equal(heatCooldownReject.ok, false);

// 4. Hunter tags all 3 bots -> clean sweep victory
let sweep = createDemoRoundState('hunter', DEFAULT_DEMO_CENTER);
// Advance past 15s headstart
for (let t = 0; t < 16; t += 1) {
  sweep = stepDemoRound(sweep, 1);
}
for (let i = 0; i < 3; i += 1) {
  const target = sweep.bots.find((b) => !b.tagged)!;
  sweep = moveDemoPlayer(sweep, target.position);
  const res = attemptDemoTag(sweep);
  assert.ok(res.taggedBot, `Tagged bot ${i + 1}`);
  sweep = res.state;
}
assert.equal(sweep.outcome, 'hunter_swept');
assert.equal(sweep.tagsCount, 3);

// 5. Runner survives to durationS
let survive = createDemoRoundState('runner', DEFAULT_DEMO_CENTER, { durationS: 10 });
for (let t = 0; t < 10; t += 1) {
  survive = stepDemoRound(survive, 1);
}
assert.equal(survive.outcome, 'runner_survived');

console.log('ALL NF-01 demo round tests passed.\n');
