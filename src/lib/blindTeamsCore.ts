/**
 * Pure domain helpers for Lobby Blind Random team assignment and
 * post-launch Among Us-style Role Reveal copy.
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

export interface RoleRevealSummary {
  role: 'runner' | 'hunter' | 'operator' | 'vip' | 'bodyguard' | 'double_agent' | 'spectator';
  roleTitle: string;
  briefing: string;
  intelRules: string[];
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
 * Builds the post-launch Among Us-style RoleReveal payload from live game state.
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

  const modeLabel =
    modeTitle || (modeId ? modeId.replace(/_/g, ' ').toUpperCase() : 'TACTICAL HUNT');
  const headStartLine =
    headStartS > 0
      ? `Head start: ${headStartS}s before hunters deploy.`
      : 'Live tracking engages after countdown.';
  const teamRatioLine =
    huntersCount > 0 && runnersCount > 0
      ? `Roster: ${huntersCount} ${huntersCount === 1 ? 'Hunter' : 'Hunters'} vs ${runnersCount} ${runnersCount === 1 ? 'Runner' : 'Runners'}.`
      : null;

  if (myRole === 'operator') {
    return {
      role: 'operator',
      roleTitle: 'OVERWATCH OPERATOR',
      briefing: `You command tactical overwatch in ${modeLabel}. Feed live intel to your field squad.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Monitor radar pings and sweep suspect sectors.',
        headStartLine,
      ],
      complexity: 'high',
    };
  }

  if (secretRole === 'agent' || secretRole === 'double_agent') {
    return {
      role: 'double_agent',
      roleTitle: 'DOUBLE AGENT',
      briefing: `You wear Hunter colors in ${modeLabel}, but your allegiance is compromised.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Scramble hunter radar pulses when your squad closes in.',
        headStartLine,
      ],
      complexity: 'high',
    };
  }

  if (secretRole === 'vip') {
    return {
      role: 'vip',
      roleTitle: 'YOU ARE THE VIP',
      briefing: `Your survival decides ${modeLabel}. Stick with your bodyguards and stay hidden.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'If hunters tag you, the round ends immediately.',
        headStartLine,
      ],
      complexity: 'high',
    };
  }

  if (secretRole === 'bodyguard') {
    return {
      role: 'bodyguard',
      roleTitle: 'VIP BODYGUARD',
      briefing: `Protect the VIP at all costs during ${modeLabel}.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        'Screen pursuit lanes and absorb heat away from the VIP.',
        headStartLine,
      ],
      complexity: 'low',
    };
  }

  if (myRole === 'hunter') {
    const hunterHeadline =
      huntersCount === 1
        ? 'You are the lone Hunter.'
        : `There ${huntersCount === 1 ? 'is' : 'are'} ${huntersCount} Hunters active.`;
    return {
      role: 'hunter',
      roleTitle: 'YOU ARE A HUNTER',
      briefing: isBlindRandom
        ? `${hunterHeadline} Teams were randomized — track and tag the runners in ${modeLabel}.`
        : `${hunterHeadline} Hunt down every runner in ${modeLabel}.`,
      intelRules: [
        ...(teamRatioLine ? [teamRatioLine] : []),
        `Close within ${Math.round(tagRadiusM)}m of a runner to execute a tag.`,
        headStartLine,
      ],
      complexity: 'low',
    };
  }

  if (myRole === 'solo') {
    return {
      role: 'runner',
      roleTitle: 'SOLO OPERATIVE',
      briefing: `Every operative moves independently in ${modeLabel}. Hunt your target and watch your back.`,
      intelRules: [headStartLine, `Tag radius: ${Math.round(tagRadiusM)}m.`],
      complexity: 'high',
    };
  }

  return {
    role: 'runner',
    roleTitle: 'YOU ARE A RUNNER',
    briefing: isBlindRandom
      ? `Identity decrypted — evade ${huntersCount} ${huntersCount === 1 ? 'Hunter' : 'Hunters'} in ${modeLabel}.`
      : `Stay off hunter radar and outlast ${huntersCount} ${huntersCount === 1 ? 'Hunter' : 'Hunters'} in ${modeLabel}.`,
    intelRules: [
      ...(teamRatioLine ? [teamRatioLine] : []),
      `Keep at least ${Math.round(tagRadiusM)}m separation from pursuing hunters.`,
      headStartLine,
    ],
    complexity: 'low',
  };
}
