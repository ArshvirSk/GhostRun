/**
 * NF-01: Solo Playable Bot Demo Round Engine
 *
 * Pure deterministic simulation for the first-minute solo experience:
 * - Zero login or opponent squad required
 * - Supports both Runner (evade 3 patrolling Hunter bots) & Hunter (track & tag 3 Runner bots)
 * - Periodic ping ticks (no live opponent location leaking)
 * - Interactive HEAT warm/cold pulse, tactical Cloak stealth, and 22m capture checks
 */

import { bearingDeg, distanceM, projectPoint, type LngLat } from './geo';

export type DemoRole = 'runner' | 'hunter';
export type DemoOutcome =
  'ongoing' | 'runner_survived' | 'runner_caught' | 'hunter_swept' | 'hunter_timeout';

export interface DemoBot {
  id: string;
  callsign: string;
  role: DemoRole;
  position: LngLat;
  headingDeg: number;
  speedMps: number;
  tagged: boolean;
  lastPingPosition: LngLat | null;
  lastPingAtS: number | null;
}

export interface DemoRoundEvent {
  id: string;
  atS: number;
  text: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
}

export interface DemoRoundState {
  role: DemoRole;
  center: LngLat;
  radiusM: number;
  durationS: number;
  headStartS: number;
  pingIntervalS: number;
  tagRadiusM: number;
  elapsedS: number;
  playerPos: LngLat;
  playerHeadingDeg: number;
  playerDistanceMovedM: number;
  playerPingPos: LngLat | null;
  playerPingAtS: number | null;
  cloakUntilS: number | null;
  cloakCharges: number;
  heatCharges: number;
  heatCooldownUntilS: number;
  lastHeatResult: { hot: boolean; distanceM: number; atS: number } | null;
  bots: DemoBot[];
  tagsCount: number;
  pingsSurvived: number;
  outcome: DemoOutcome;
  events: DemoRoundEvent[];
}

export const DEFAULT_DEMO_CENTER: LngLat = {
  latitude: 37.7694,
  longitude: -122.4862,
};

export const DEMO_DURATION_S = 180;
export const DEMO_HEADSTART_S = 15;
export const DEMO_PING_INTERVAL_S = 20;
export const DEMO_RADIUS_M = 280;
export const DEMO_TAG_RADIUS_M = 22;
export const DEMO_MAX_BOT_SPEED_MPS = 1.45;
export const DEMO_HEAT_RADIUS_M = 85;
export const DEMO_HEAT_COOLDOWN_S = 10;
export const DEMO_CLOAK_DURATION_S = 22;

const BOT_CALLSIGNS: Record<DemoRole, string[]> = {
  hunter: ['Kestrel-Bot', 'Talon-Bot', 'Viper-Bot'],
  runner: ['Wraith-Bot', 'Foxtrot-Bot', 'Echo-Bot'],
};

/** Clamps a point cleanly inside maxRadiusM from arena center. */
export function clampInsideArena(center: LngLat, point: LngLat, maxRadiusM: number): LngLat {
  const dist = distanceM(center, point);
  if (dist <= maxRadiusM) return point;
  const brng = bearingDeg(center, point);
  return projectPoint(center, maxRadiusM, brng);
}

/** Creates an initial playable solo bot demo round anchored at `center`. */
export function createDemoRoundState(
  role: DemoRole,
  center: LngLat = DEFAULT_DEMO_CENTER,
  options?: { durationS?: number; radiusM?: number },
): DemoRoundState {
  const durationS = options?.durationS ?? DEMO_DURATION_S;
  const radiusM = options?.radiusM ?? DEMO_RADIUS_M;
  const botRole: DemoRole = role === 'runner' ? 'hunter' : 'runner';
  const callsigns = BOT_CALLSIGNS[botRole];

  const playerPos = projectPoint(center, Math.round(radiusM * 0.25), 180);

  const botAngles = [25, 145, 285];
  const bots: DemoBot[] = callsigns.map((callsign, idx) => {
    const spawnDist = role === 'runner' ? radiusM * 0.72 : radiusM * 0.55;
    const pos = projectPoint(center, spawnDist, botAngles[idx % botAngles.length]);
    return {
      id: `demo-bot-${idx + 1}`,
      callsign,
      role: botRole,
      position: pos,
      headingDeg: (botAngles[idx % botAngles.length] + 135) % 360,
      speedMps: botRole === 'hunter' ? 1.4 : 1.25,
      tagged: false,
      lastPingPosition: role === 'hunter' ? pos : null,
      lastPingAtS: role === 'hunter' ? 0 : null,
    };
  });

  return {
    role,
    center,
    radiusM,
    durationS,
    headStartS: DEMO_HEADSTART_S,
    pingIntervalS: DEMO_PING_INTERVAL_S,
    tagRadiusM: DEMO_TAG_RADIUS_M,
    elapsedS: 0,
    playerPos,
    playerHeadingDeg: 0,
    playerDistanceMovedM: 0,
    playerPingPos: null,
    playerPingAtS: null,
    cloakUntilS: null,
    cloakCharges: role === 'runner' ? 2 : 0,
    heatCharges: 3,
    heatCooldownUntilS: 0,
    lastHeatResult: null,
    bots,
    tagsCount: 0,
    pingsSurvived: 0,
    outcome: 'ongoing',
    events: [
      {
        id: 'evt-init',
        atS: 0,
        text:
          role === 'runner'
            ? 'Headstart active (15s). Scatter inside the zone before hunter bots deploy.'
            : 'Headstart active (15s). 3 runner bots are scattering into the zone.',
        tone: 'info',
      },
    ],
  };
}

/** Moves the player along a manual or GPS step while clamping within 105% boundary. */
export function moveDemoPlayer(
  state: DemoRoundState,
  targetPos: LngLat,
  headingDeg?: number,
): DemoRoundState {
  if (state.outcome !== 'ongoing') return state;
  const clamped = clampInsideArena(state.center, targetPos, state.radiusM);
  const deltaM = distanceM(state.playerPos, clamped);
  return {
    ...state,
    playerPos: clamped,
    playerHeadingDeg:
      typeof headingDeg === 'number'
        ? headingDeg
        : deltaM > 0.5
          ? bearingDeg(state.playerPos, clamped)
          : state.playerHeadingDeg,
    playerDistanceMovedM: state.playerDistanceMovedM + deltaM,
  };
}

/** Steps the demo simulation forward by `dtS` seconds (e.g. 1s ticks). */
export function stepDemoRound(state: DemoRoundState, dtS: number = 1): DemoRoundState {
  if (state.outcome !== 'ongoing' || dtS <= 0) return state;

  const nextElapsed = state.elapsedS + dtS;
  const events = [...state.events];
  const wasHeadstart = state.elapsedS < state.headStartS;
  const nowActive = nextElapsed >= state.headStartS;

  if (wasHeadstart && nowActive) {
    events.unshift({
      id: `evt-release-${nextElapsed}`,
      atS: nextElapsed,
      text:
        state.role === 'runner'
          ? 'Hunters released! Watch sonar pings and use Cloak when cornered.'
          : 'Hunt is live! Follow sonar pings or press HEAT to sweep.',
      tone: 'warning',
    });
  }

  const isCloaked = state.cloakUntilS !== null && nextElapsed <= state.cloakUntilS;
  const crossedPing =
    nowActive &&
    Math.floor(nextElapsed / state.pingIntervalS) >
      Math.floor(state.elapsedS / state.pingIntervalS);

  let nextPlayerPingPos = state.playerPingPos;
  let nextPlayerPingAtS = state.playerPingAtS;
  let nextPingsSurvived = state.pingsSurvived;

  if (crossedPing) {
    if (state.role === 'runner') {
      if (isCloaked) {
        nextPingsSurvived += 1;
        events.unshift({
          id: `evt-cloak-ping-${nextElapsed}`,
          atS: nextElapsed,
          text: 'Radar ping jammed by Cloak! Hunter bots lost your trail.',
          tone: 'success',
        });
      } else {
        // Fuzz ping slightly by 8m to mirror server privacy fuzzing
        nextPlayerPingPos = projectPoint(state.playerPos, 8, (nextElapsed * 37) % 360);
        nextPlayerPingAtS = nextElapsed;
        nextPingsSurvived += 1;
        events.unshift({
          id: `evt-ping-${nextElapsed}`,
          atS: nextElapsed,
          text: 'Radar ping broadcast! Hunter bots locked onto your last sector.',
          tone: 'warning',
        });
      }
    } else {
      events.unshift({
        id: `evt-hunter-ping-${nextElapsed}`,
        atS: nextElapsed,
        text: 'Sonar sweep complete! Runner bot pings updated on your map.',
        tone: 'info',
      });
    }
  }

  let caughtPlayer = false;
  const nextBots = state.bots.map((bot, idx) => {
    if (bot.tagged) return bot;

    // During headstart, hunter bots hold perimeter; runner bots scatter outward
    if (!nowActive && bot.role === 'hunter') {
      return bot;
    }

    const safeLimit = state.radiusM * 0.88;
    let nextHeading = bot.headingDeg;
    const speed = Math.min(DEMO_MAX_BOT_SPEED_MPS, bot.speedMps);

    if (bot.role === 'hunter') {
      // Hunter bots only converge toward player's last released PING (zero live peeking)
      if (nextPlayerPingPos) {
        nextHeading = bearingDeg(bot.position, nextPlayerPingPos);
      } else {
        nextHeading = (bot.headingDeg + (idx % 2 === 0 ? 12 : -12) + 360) % 360;
      }
    } else {
      // Runner bots evade the hunter smoothly & weave around the zone
      const distToHunter = distanceM(bot.position, state.playerPos);
      if (distToHunter < 110) {
        nextHeading = (bearingDeg(state.playerPos, bot.position) + (idx - 1) * 18 + 360) % 360;
      } else if (distanceM(state.center, bot.position) > safeLimit * 0.85) {
        nextHeading = bearingDeg(bot.position, state.center);
      } else {
        nextHeading = (bot.headingDeg + Math.sin(nextElapsed * 0.25 + idx) * 14 + 360) % 360;
      }
    }

    let nextPos = projectPoint(bot.position, speed * dtS, nextHeading);
    if (distanceM(state.center, nextPos) > safeLimit) {
      nextPos = clampInsideArena(state.center, nextPos, safeLimit);
      nextHeading = bearingDeg(nextPos, state.center);
    }

    if (bot.role === 'hunter' && nowActive && !isCloaked) {
      if (distanceM(nextPos, state.playerPos) <= state.tagRadiusM) {
        caughtPlayer = true;
      }
    }

    return {
      ...bot,
      position: nextPos,
      headingDeg: nextHeading,
      lastPingPosition: crossedPing && bot.role === 'runner' ? nextPos : bot.lastPingPosition,
      lastPingAtS: crossedPing && bot.role === 'runner' ? nextElapsed : bot.lastPingAtS,
    };
  });

  let outcome: DemoOutcome = 'ongoing';
  if (state.role === 'runner') {
    if (caughtPlayer) {
      outcome = 'runner_caught';
      events.unshift({
        id: `evt-caught-${nextElapsed}`,
        atS: nextElapsed,
        text: 'A hunter bot closed within 22m and captured you!',
        tone: 'danger',
      });
    } else if (nextElapsed >= state.durationS) {
      outcome = 'runner_survived';
      events.unshift({
        id: `evt-win-${nextElapsed}`,
        atS: nextElapsed,
        text: 'Extraction complete! You outlasted the hunter swarm.',
        tone: 'success',
      });
    }
  } else {
    const remainingRunners = nextBots.filter((b) => !b.tagged).length;
    if (remainingRunners === 0) {
      outcome = 'hunter_swept';
    } else if (nextElapsed >= state.durationS) {
      outcome = 'hunter_timeout';
      events.unshift({
        id: `evt-timeout-${nextElapsed}`,
        atS: nextElapsed,
        text: `Time expired with ${remainingRunners} runner bot(s) still free.`,
        tone: 'danger',
      });
    }
  }

  return {
    ...state,
    elapsedS: Math.min(state.durationS, nextElapsed),
    playerPingPos: nextPlayerPingPos,
    playerPingAtS: nextPlayerPingAtS,
    pingsSurvived: nextPingsSurvived,
    bots: nextBots,
    outcome,
    events: events.slice(0, 12),
  };
}

/** Triggers HEAT proximity check against active enemy bots. */
export function triggerDemoHeat(state: DemoRoundState): {
  state: DemoRoundState;
  ok: boolean;
  error?: string;
} {
  if (state.outcome !== 'ongoing') {
    return { state, ok: false, error: 'Round already finished.' };
  }
  if (state.heatCharges <= 0) {
    return { state, ok: false, error: 'No HEAT charges remaining.' };
  }
  if (state.elapsedS < state.heatCooldownUntilS) {
    return {
      state,
      ok: false,
      error: `HEAT recharging (${Math.ceil(state.heatCooldownUntilS - state.elapsedS)}s).`,
    };
  }

  const activeTargets = state.bots.filter((b) => !b.tagged);
  const nearestDist = activeTargets.reduce((best, b) => {
    const d = distanceM(state.playerPos, b.position);
    return d < best ? d : best;
  }, Infinity);

  const hot = nearestDist <= DEMO_HEAT_RADIUS_M;
  const roundedDist = Number.isFinite(nearestDist) ? Math.round(nearestDist) : 999;

  return {
    ok: true,
    state: {
      ...state,
      heatCharges: state.heatCharges - 1,
      heatCooldownUntilS: state.elapsedS + DEMO_HEAT_COOLDOWN_S,
      lastHeatResult: { hot, distanceM: roundedDist, atS: state.elapsedS },
      events: [
        {
          id: `evt-heat-${state.elapsedS}-${state.heatCharges}`,
          atS: state.elapsedS,
          text: hot
            ? `HEAT: HOT signal! Opposing bot within ${DEMO_HEAT_RADIUS_M}m (~${roundedDist}m).`
            : `HEAT: COLD signal. Closest opponent beyond ${DEMO_HEAT_RADIUS_M}m.`,
          tone: hot ? ('danger' as const) : ('info' as const),
        },
        ...state.events,
      ].slice(0, 12),
    },
  };
}

/** Activates Runner Cloak stealth burst, shielding from the next sonar ping. */
export function triggerDemoCloak(state: DemoRoundState): {
  state: DemoRoundState;
  ok: boolean;
  error?: string;
} {
  if (state.outcome !== 'ongoing' || state.role !== 'runner') {
    return { state, ok: false, error: 'Cloak is available for Runners during play.' };
  }
  if (state.cloakCharges <= 0) {
    return { state, ok: false, error: 'No Cloak charges remaining.' };
  }
  if (state.cloakUntilS !== null && state.elapsedS <= state.cloakUntilS) {
    return { state, ok: false, error: 'Cloak is already active.' };
  }

  return {
    ok: true,
    state: {
      ...state,
      cloakCharges: state.cloakCharges - 1,
      cloakUntilS: state.elapsedS + DEMO_CLOAK_DURATION_S,
      events: [
        {
          id: `evt-cloak-${state.elapsedS}-${state.cloakCharges}`,
          atS: state.elapsedS,
          text: `Cloak active for ${DEMO_CLOAK_DURATION_S}s — radar signature suppressed.`,
          tone: 'success' as const,
        },
        ...state.events,
      ].slice(0, 12),
    },
  };
}

/** Attempts to tag any active runner bot within tagRadiusM (Hunter role). */
export function attemptDemoTag(state: DemoRoundState): {
  state: DemoRoundState;
  taggedBot?: DemoBot;
  error?: string;
} {
  if (state.outcome !== 'ongoing' || state.role !== 'hunter') {
    return { state, error: 'Only Hunters can attempt tags.' };
  }
  if (state.elapsedS < state.headStartS) {
    return {
      state,
      error: `Headstart active (${Math.ceil(state.headStartS - state.elapsedS)}s left).`,
    };
  }

  let closest: DemoBot | null = null;
  let closestDist = Infinity;
  for (const bot of state.bots) {
    if (bot.tagged) continue;
    const d = distanceM(state.playerPos, bot.position);
    if (d < closestDist) {
      closestDist = d;
      closest = bot;
    }
  }

  if (!closest || closestDist > state.tagRadiusM) {
    const distLabel = Number.isFinite(closestDist) ? `${Math.round(closestDist)}m` : 'out of range';
    return {
      state,
      error: `No runner within ${state.tagRadiusM}m tag radius (nearest: ${distLabel}).`,
    };
  }

  const nextBots = state.bots.map((b) => (b.id === closest!.id ? { ...b, tagged: true } : b));
  const remaining = nextBots.filter((b) => !b.tagged).length;
  const nextOutcome: DemoOutcome = remaining === 0 ? 'hunter_swept' : 'ongoing';

  return {
    taggedBot: closest,
    state: {
      ...state,
      bots: nextBots,
      tagsCount: state.tagsCount + 1,
      outcome: nextOutcome,
      events: [
        {
          id: `evt-tag-${state.elapsedS}-${closest.id}`,
          atS: state.elapsedS,
          text:
            remaining === 0
              ? `Tagged ${closest.callsign}! Clean sweep — all runner bots captured!`
              : `Tagged ${closest.callsign}! ${remaining} runner bot(s) still free.`,
          tone: 'success' as const,
        },
        ...state.events,
      ].slice(0, 12),
    },
  };
}
