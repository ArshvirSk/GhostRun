/**
 * Pure domain helpers for Lobby Blind Random team assignment and
 * post-launch SCRAM-inspired full-screen Role Reveal copy.
 */

export type TeamAssignmentMode = 'manual' | 'blind_random';

export interface BlindTeamsConfig {
  mode: TeamAssignmentMode;
  hunterCount: number;
}

export interface BlindTeamCandidate {
  id: string;
  is_remote?: boolean;
}

export interface RoleRevealStat {
  label: string;
  value: string;
}

export interface RoleRevealSummary {
  role: 'runner' | 'hunter' | 'operator' | 'vip' | 'bodyguard' | 'double_agent' | 'spectator';
  roleTitle: string;
  briefing: string;
  intelRules: string[];
  teamStats: RoleRevealStat[];
  ctaLabel: string;
  complexity: 'low' | 'high';
}

const MAX_PRELOBBY_HUNTERS = 10;

/**
 * Clamps the configured hunter count while in the lobby.
 * When fewer than 2 players are in the lobby yet, admins can still pre-set
 * 1..10 hunters; once 2+ players are present it guarantees >= 1 runner.
 */
export function clampHunterCountForLobby(requestedHunters: number, playerCount: number): number {
  const safeRequested = Number.isFinite(requestedHunters) ? Math.floor(requestedHunters) : 1;
  const upper = playerCount >= 2 ? Math.max(1, playerCount - 1) : MAX_PRELOBBY_HUNTERS;
  return Math.max(1, Math.min(upper, safeRequested));
}

/**
 * Clamps the hunter count at round launch (always leaves at least 1 runner).
 */
export function clampHunterCountForLaunch(
  requestedHunters: number,
  activePlayerCount: number,
): number {
  if (activePlayerCount < 2) return 0;
  const safeRequested = Number.isFinite(requestedHunters) ? Math.floor(requestedHunters) : 1;
  return Math.max(1, Math.min(activePlayerCount - 1, safeRequested));
}

/**
 * Reads `mode_params.team_assignment` into a normalized BlindTeamsConfig.
 */
export function parseBlindTeamsConfig(
  modeParams: Record<string, any> | null | undefined,
  playerCount: number,
): BlindTeamsConfig {
  const ta = modeParams?.team_assignment;
  const mode: TeamAssignmentMode = ta?.mode === 'blind_random' ? 'blind_random' : 'manual';
  const rawHunters =
    typeof ta?.hunter_count === 'number'
      ? ta.hunter_count
      : typeof ta?.hunterCount === 'number'
        ? ta.hunterCount
        : Math.max(1, Math.floor(Math.max(0, playerCount) / 3));
  return {
    mode,
    hunterCount: clampHunterCountForLobby(rawHunters, playerCount),
  };
}

/**
 * Convenience helper for checking whether blind random team assignment is enabled.
 */
export function isBlindRandomEnabled(modeParams: Record<string, any> | null | undefined): boolean {
  return modeParams?.team_assignment?.mode === 'blind_random';
}

function fisherYatesShuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Reference blind random shuffle prioritizing field operatives (non-remote) for Hunters.
 */
export function dealBlindRandomTeams(
  players: BlindTeamCandidate[],
  requestedHunters: number,
  rng: () => number = Math.random,
): Record<string, 'hunter' | 'runner'> {
  if (players.length < 2) {
    throw new Error('At least 2 active players are required to assign teams.');
  }

  const targetHunters = clampHunterCountForLaunch(requestedHunters, players.length);
  const field = fisherYatesShuffle(
    players.filter((p) => !p.is_remote),
    rng,
  );
  const remote = fisherYatesShuffle(
    players.filter((p) => Boolean(p.is_remote)),
    rng,
  );
  const ordered = [...field, ...remote];

  const assignments: Record<string, 'hunter' | 'runner'> = {};
  ordered.forEach((player, index) => {
    assignments[player.id] = index < targetHunters ? 'hunter' : 'runner';
  });
  return assignments;
}

/**
 * Builds the post-launch SCRAM-inspired full-screen RoleReveal payload from live game state.
 */
export function buildRoleRevealSummary(params: {
  myRole: 'runner' | 'hunter' | 'operator' | 'spectator' | 'solo';
  secretRole?: string | null;
  modeId?: string | null;
  modeTitle?: string | null;
  huntersCount: number;
  runnersCount: number;
  tagRadiusM?: number;
  headStartS?: number;
  isBlindRandom: boolean;
}): RoleRevealSummary {
  const {
    myRole,
    secretRole,
    modeId,
    modeTitle,
    huntersCount,
    runnersCount,
    tagRadiusM = 20,
    headStartS = 0,
    isBlindRandom,
  } = params;

  const modeLabel = modeTitle || (modeId ? modeId.replace(/_/g, ' ') : 'GhostRun');
  const tagM = Math.round(tagRadiusM);
  const headStartLine =
    headStartS > 0
      ? `Head start: ${headStartS}s before hunters deploy.`
      : 'Live tracking starts on launch.';
  const teamRatioLine =
    huntersCount > 0 && runnersCount > 0
      ? `${huntersCount} ${huntersCount === 1 ? 'Hunter' : 'Hunters'} vs ${runnersCount} ${runnersCount === 1 ? 'Runner' : 'Runners'}`
      : null;

  const baseStats: RoleRevealStat[] = [
    ...(teamRatioLine ? [{ label: 'ROSTER', value: `${huntersCount}H · ${runnersCount}R` }] : []),
    { label: 'TAG RANGE', value: `${tagM}M` },
    ...(headStartS > 0 ? [{ label: 'HEAD START', value: `${headStartS}S` }] : []),
  ];

  if (myRole === 'operator') {
    return {
      role: 'operator',
      roleTitle: 'Over-\nwatch.',
      briefing: `You're commanding remote radar in ${modeLabel}. Guide your squad from the shadow map.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Run sector scans & call out threats.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: "LET'S WATCH",
      complexity: 'high',
    };
  }

  if (secretRole === 'agent' || secretRole === 'double_agent') {
    return {
      role: 'double_agent',
      roleTitle: 'Double\nagent.',
      briefing: `You wear Hunter colors in ${modeLabel}, but you secretly sabotage the chase.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Scramble hunter radar without blowing cover.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'PLAY BOTH SIDES',
      complexity: 'high',
    };
  }

  if (secretRole === 'vip') {
    return {
      role: 'vip',
      roleTitle: "You're\nthe VIP.",
      briefing: `Every hunter is looking for you in ${modeLabel}. Stay with your bodyguards and don't get tagged.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'If hunters tag you, the round ends.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'STAY ALIVE',
      complexity: 'high',
    };
  }

  if (secretRole === 'bodyguard') {
    return {
      role: 'bodyguard',
      roleTitle: 'Guard\nthe VIP.',
      briefing: `Shield the VIP through ${modeLabel} and draw hunter heat away from your extract.`,
      intelRules: [...(teamRatioLine ? [teamRatioLine] : []), headStartLine],
      teamStats: baseStats,
      ctaLabel: 'PROTECT VIP',
      complexity: 'low',
    };
  }

  if (myRole === 'hunter') {
    const drawText =
      huntersCount === 1
        ? `You drew the lone Hunter spot${isBlindRandom ? ' — keep your screen down.' : '.'}`
        : `You and ${huntersCount - 1} other ${huntersCount - 1 === 1 ? 'hunter' : 'hunters'} are hunting ${runnersCount} ${runnersCount === 1 ? 'runner' : 'runners'}.`;
    return {
      role: 'hunter',
      roleTitle: "You're\nit.",
      briefing: `${drawText} Get within ${tagM}m of a runner in ${modeLabel} to tag them out.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        `Close inside ${tagM}m to tag.`,
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: "GOT IT · LET'S HUNT",
      complexity: 'low',
    };
  }

  if (myRole === 'solo') {
    return {
      role: 'runner',
      roleTitle: 'Hunt\nsolo.',
      briefing: `Trust no one in ${modeLabel}. Stalk your assigned target while escaping your hunter.`,
      intelRules: [headStartLine, `Tag radius: ${tagM}m.`],
      teamStats: [{ label: 'TAG RANGE', value: `${tagM}M` }],
      ctaLabel: 'START HUNTING',
      complexity: 'high',
    };
  }

  return {
    role: 'runner',
    roleTitle: 'Hide &\nRun.',
    briefing: `${huntersCount} ${huntersCount === 1 ? 'hunter is' : 'hunters are'} coming after you in ${modeLabel}. Stay clear of ${tagM}m tag range until time runs out.`,
    intelRules: [
      ...(teamRatioLine ? [teamRatioLine] : []),
      `Stay > ${tagM}m away from hunters.`,
      headStartLine,
    ],
    teamStats: baseStats,
    ctaLabel: 'GOT IT · START RUNNING',
    complexity: 'low',
  };
}
