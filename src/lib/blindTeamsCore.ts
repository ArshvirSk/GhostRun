/**
 * Pure domain helpers for Lobby Blind Random team assignment and
 * post-launch GhostRun tactical Role Reveal copy.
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
 * Builds the post-launch GhostRun tactical RoleReveal payload from live game state.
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
      roleTitle: 'EYES IN\nORBIT.',
      briefing: `Overwatch link online for ${modeLabel}. Sweep sectors and feed live telemetry to your squad.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Run sector scans & relay movement.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'LINK OVERWATCH',
      complexity: 'high',
    };
  }

  if (secretRole === 'agent' || secretRole === 'double_agent') {
    return {
      role: 'double_agent',
      roleTitle: 'GO\nROGUE.',
      briefing: `You carry hunter credentials in ${modeLabel}, but your allegiance belongs to the runners.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Scramble hunter radar pulses cleanly.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'ENTER INFILTRATION',
      complexity: 'high',
    };
  }

  if (secretRole === 'vip') {
    return {
      role: 'vip',
      roleTitle: 'HIGH VALUE\nTARGET.',
      briefing: `Your signal decides ${modeLabel}. Stay behind your bodyguard screen and avoid every sweep.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'If hunters tag you, the round ends.',
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'INITIATE EVASION',
      complexity: 'high',
    };
  }

  if (secretRole === 'bodyguard') {
    return {
      role: 'bodyguard',
      roleTitle: 'HOLD THE\nLINE.',
      briefing: `Close-protection detail for ${modeLabel}. Screen pursuit lanes and keep the VIP off radar.`,
      intelRules: [...(teamRatioLine ? [teamRatioLine] : []), headStartLine],
      teamStats: baseStats,
      ctaLabel: 'ESCORT VIP',
      complexity: 'low',
    };
  }

  if (myRole === 'hunter') {
    const drawText =
      huntersCount === 1
        ? `Lone predator clearance in ${modeLabel}${isBlindRandom ? ' — randomized at launch.' : '.'}`
        : `Strike pack of ${huntersCount} hunters active in ${modeLabel}.`;
    return {
      role: 'hunter',
      roleTitle: 'HUNT\nTHEM.',
      briefing: `${drawText} Follow delayed sonar pings and lock a tag inside ${tagM}m.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        `Close inside ${tagM}m to tag.`,
        headStartLine,
      ],
      teamStats: baseStats,
      ctaLabel: 'ENGAGE HUNT',
      complexity: 'low',
    };
  }

  if (myRole === 'solo') {
    return {
      role: 'runner',
      roleTitle: 'RUN\nSOLO.',
      briefing: `Every signal in ${modeLabel} is hostile. Stalk your target while dodging your hunter.`,
      intelRules: [headStartLine, `Tag radius: ${tagM}m.`],
      teamStats: [{ label: 'TAG RADIUS', value: `${tagM}M` }],
      ctaLabel: 'DEPLOY SOLO',
      complexity: 'high',
    };
  }

  return {
    role: 'runner',
    roleTitle: 'STAY\nGHOST.',
    briefing: `${huntersCount} ${huntersCount === 1 ? 'hunter is' : 'hunters are'} scanning for your signal in ${modeLabel}. Break line of sight and stay outside ${tagM}m.`,
    intelRules: [
      ...(teamRatioLine ? [teamRatioLine] : []),
      `Stay > ${tagM}m away from hunters.`,
      headStartLine,
    ],
    teamStats: baseStats,
    ctaLabel: 'GO DARK',
    complexity: 'low',
  };
}
