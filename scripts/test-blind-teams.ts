import assert from 'node:assert/strict';
import {
  buildRoleRevealSummary,
  clampHunterCountForLaunch,
  clampHunterCountForLobby,
  dealBlindRandomTeams,
  isBlindRandomEnabled,
  parseBlindTeamsConfig,
} from '../src/lib/blindTeamsCore';

// 1. Lobby clamp allows pre-configuring 1..10 hunters before teammates arrive,
// and caps at playerCount - 1 once 2+ players are in the lobby.
assert.equal(
  clampHunterCountForLobby(3, 1),
  3,
  'Solo host can preset 3 hunters before friends join',
);
assert.equal(clampHunterCountForLobby(15, 1), 10, 'Pre-lobby cap limits to 10');
assert.equal(clampHunterCountForLobby(5, 4), 3, '4 players caps hunters at 3 to keep >= 1 runner');
assert.equal(clampHunterCountForLobby(0, 6), 1, 'Minimum hunter count is always 1');

// 2. Launch clamp enforces at least 1 runner and 1 hunter
assert.equal(clampHunterCountForLaunch(4, 2), 1);
assert.equal(clampHunterCountForLaunch(2, 6), 2);
assert.equal(clampHunterCountForLaunch(0, 6), 1);

// 3. Config parser reads mode_params.team_assignment cleanly
assert.equal(isBlindRandomEnabled(null), false);
assert.equal(
  isBlindRandomEnabled({ team_assignment: { mode: 'blind_random', hunter_count: 2 } }),
  true,
);
assert.deepEqual(
  parseBlindTeamsConfig({ team_assignment: { mode: 'blind_random', hunter_count: 4 } }, 3),
  { mode: 'blind_random', hunterCount: 2 },
);
assert.deepEqual(parseBlindTeamsConfig({}, 6), { mode: 'manual', hunterCount: 2 });

// 4. Random shuffle deals exact hunter count and leaves >= 1 runner, preferring field players
{
  const players = [
    { id: 'p1', is_remote: false },
    { id: 'p2', is_remote: false },
    { id: 'p3', is_remote: true },
    { id: 'p4', is_remote: false },
    { id: 'p5', is_remote: false },
  ];
  const assignments = dealBlindRandomTeams(players, 2, () => 0.42);
  const hunterIds = Object.entries(assignments)
    .filter(([, team]) => team === 'hunter')
    .map(([id]) => id);
  const runnerIds = Object.entries(assignments)
    .filter(([, team]) => team === 'runner')
    .map(([id]) => id);

  assert.equal(hunterIds.length, 2, 'Exact hunter count dealt');
  assert.equal(runnerIds.length, 3, 'Remaining operatives assigned as runners');
  assert.equal(assignments.p3, 'runner', 'Remote operator not picked ahead of field players');
}

// 5. Role reveal builder returns GhostRun tactical Hunter & Runner clearances + telemetry stats
{
  const hunterReveal = buildRoleRevealSummary({
    myRole: 'hunter',
    modeId: 'tag_hunt',
    modeTitle: 'Tag Hunt',
    huntersCount: 2,
    runnersCount: 4,
    tagRadiusM: 18,
    headStartS: 30,
    isBlindRandom: true,
  });
  assert.equal(hunterReveal.role, 'hunter');
  assert.equal(hunterReveal.roleTitle, 'HUNT\nTHEM.');
  assert.match(hunterReveal.briefing, /Strike pack of 2 hunters/i);
  assert.equal(hunterReveal.ctaLabel, 'ENGAGE HUNT');
  assert.ok(hunterReveal.teamStats.some((s) => s.value === '2H · 4R'));
  assert.ok(hunterReveal.teamStats.some((s) => s.value === '18M'));

  const runnerReveal = buildRoleRevealSummary({
    myRole: 'runner',
    modeId: 'tag_hunt',
    modeTitle: 'Tag Hunt',
    huntersCount: 2,
    runnersCount: 4,
    tagRadiusM: 18,
    headStartS: 30,
    isBlindRandom: true,
  });
  assert.equal(runnerReveal.role, 'runner');
  assert.equal(runnerReveal.roleTitle, 'STAY\nGHOST.');
  assert.match(runnerReveal.briefing, /2 hunters/i);
  assert.equal(runnerReveal.ctaLabel, 'GO DARK');
}

console.log('✓ Blind Random Teams & GhostRun Role Reveal unit tests passed');
