/**
 * Single source of truth for Mode Simulation configs, Interactive HUD "Example Screen"
 * previews, and Player Tutorial / Leader Guide walkthroughs across all shipping base modes.
 */

export interface ModeSimConfig {
  title: string;
  subtitle: string;
  runnerLabel: string;
  hunterLabel?: string;
  hasTarget?: boolean;
  targetLabel?: string;
  hasJail?: boolean;
  hasShrinkingZone?: boolean;
  hasTerritories?: boolean;
  hasGhost?: boolean;
  runnerHudStatus: string;
  hunterHudStatus: string;
  runnerActionLabel: string;
  hunterActionLabel: string;
  playerGuideSteps: string[];
  leaderGuideSteps: string[];
}

export const MODE_PREVIEW_CONFIGS: Record<string, ModeSimConfig> = {
  pinpoint: {
    title: 'PHOTO SCAVENGER & CAMERA ALIGNMENT',
    subtitle:
      'Deduce landmark clues, sprint to the exact angle, and capture high-precision matches',
    runnerLabel: 'Scout',
    hunterLabel: 'Challenger',
    hasTarget: true,
    targetLabel: 'LANDMARK',
    runnerHudStatus: 'ROUND 2/3 · 02:14 LEFT · 34m TO LANDMARK',
    hunterHudStatus: 'ANGLE LOCK: 94% · SCORE LEAD: 4,620 PTS',
    runnerActionLabel: 'ALIGN VIEWFINDER',
    hunterActionLabel: 'OPEN HINT CLUE',
    playerGuideSteps: [
      'Inspect the clue photo carefully for architectural signage, roofline angles, and sightlines.',
      'Reach the spot physically on foot and rotate until your camera matches the reference perspective.',
      'Hold steady on capture — accuracy combines distance precision and compass heading match.',
    ],
    leaderGuideSteps: [
      'Pick Scout & Swap for zero-prep park play, or Auto-Drop / Host Pre-Drop for landmark routes.',
      'Keep search radius between 250m–500m in walkable downtown or campus zones.',
      'Remind players to keep heads up near crossings rather than staring at the viewfinder.',
    ],
  },
  outbreak_horde: {
    title: 'INFECTION SWARM & ANTIDOTE DRIFT',
    subtitle:
      'Survivors spend ticking bio-health on Cloak/Boost while Patient Zero spreads the swarm',
    runnerLabel: 'Survivor',
    hunterLabel: 'Zombie',
    hasShrinkingZone: true,
    runnerHudStatus: 'BIO: 245s · ANTIDOTE DRIFTING 62m NE',
    hunterHudStatus: 'SWARM: 3 ZOMBIES · NEXT PING IN 18s',
    runnerActionLabel: 'CLOAK (-35s HP)',
    hunterActionLabel: 'INFECT WITHIN 20m',
    playerGuideSteps: [
      'Watch your biological timer continuously — sprinting or reaching drifting antidote zones restores lifespan.',
      'Spend bio-health (or coin caches) on Cloak right before sonar pings reveal your street corner.',
      'If tagged, embrace the swarm immediately — coordinate with zombies to pinch remaining survivors.',
    ],
    leaderGuideSteps: [
      'Enable Zombie Lottery in lobbies with 6+ players so willing sprinters start as Patient Zero.',
      'Set Bio-Lifespan to 360s for 15–20 minute matches; enable Ranged Health on large open fields.',
      'Verify an uncluttered boundary center before locking the arena.',
    ],
  },
  classic_chase: {
    title: 'EXTRACTION INFILTRATION',
    subtitle: 'Runner moves toward secret target; hunter tracks via delayed radar pings',
    runnerLabel: 'Runner',
    hunterLabel: 'Hunter',
    hasTarget: true,
    targetLabel: 'EXTRACTION',
    runnerHudStatus: 'SECRET TARGET: 185m NE · HEADSTART CLEARED',
    hunterHudStatus: 'LAST RUNNER PING: 12s AGO · 110m NORTH',
    runnerActionLabel: 'REACH EXTRACTION',
    hunterActionLabel: 'TAG WITHIN 20m',
    playerGuideSteps: [
      'Use the initial headstart to get off main sightlines before the first sonar ping drops.',
      'Approach the extraction ring along parallel streets rather than dead-reckoning across open lawns.',
      'Only runners can see the extraction coordinate — keep hunters guessing until the final sprint.',
    ],
    leaderGuideSteps: [
      'Place Extraction inside a public landmark with clear 25m foot access and away from busy roads.',
      'Give 180s+ headstart on large 600m+ arenas so runners have meaningful opening routes.',
      'Rotate roles automatically via Rematch so every squad gets turns hunting and extracting.',
    ],
  },
  tag_hunt: {
    title: 'ZONE CONTRACTION PURSUIT',
    subtitle: 'Perimeter contracts; runners evade hunters to outlast the timer',
    runnerLabel: 'Runner',
    hunterLabel: 'Hunter',
    hasShrinkingZone: true,
    runnerHudStatus: 'PERIMETER 70% · SURVIVED 11:40 / 15:00',
    hunterHudStatus: 'ZONE CONTRACTION ACTIVE · 2 RUNNERS LEFT',
    runnerActionLabel: 'STAY INBOUND',
    hunterActionLabel: 'CORNER & TAG',
    playerGuideSteps: [
      'Watch the final-third zone shrink warnings and rotate early toward inner cover.',
      'Staying outside the ring triggers boundary grace followed by live ping penalties or auto-tag.',
      'Zero extraction target exists here — pure survival stamina and timing win the match.',
    ],
    leaderGuideSteps: [
      'Use Standard or Hardcore rulesets on parks/campuses with interconnected paths.',
      'Set Boundary Penalty to Reveal Live in competitive matches so perimeter camping gets punished.',
      'Maintain a 1:4 to 1:6 Hunter-to-Runner ratio for intense pacing.',
    ],
  },
  jailbreak: {
    title: 'PRISON INFILTRATION & RESCUE',
    subtitle: 'Free runner infiltrates secure jail zone to break out tagged teammates',
    runnerLabel: 'Infiltrator',
    hunterLabel: 'Guard',
    hasJail: true,
    runnerHudStatus: '2 TEAMMATES JAILED · HOLD 10m AT JAIL TO FREE',
    hunterHudStatus: '1 GUARD NEAR JAIL · WATCH NORTH APPROACH',
    runnerActionLabel: 'HOLD RESCUE (8s)',
    hunterActionLabel: 'INTERCEPT & TAG',
    playerGuideSteps: [
      'Tagged runners walk back to the marked Jail zone and hold there until a free teammate rescues them.',
      'Rescuing requires holding within 10m of the Jail zone — coordinate feints so two runners rush opposite sides.',
      'Captured players can still relay visual callouts from inside Jail bounds.',
    ],
    leaderGuideSteps: [
      'Set the Jail landmark somewhere visible with 360-degree footpath approaches, never next to car traffic.',
      'Ensure at least 4+ players so Jail holds create tense multi-lane rescue plays.',
      'Remind guards not to physically block narrow doorways.',
    ],
  },
  assassin_ring: {
    title: 'CIRCULAR TARGET PURSUIT',
    subtitle: 'Every player tracks an assigned target while being hunted by another',
    runnerLabel: 'Agent A',
    hunterLabel: 'Target B',
    runnerHudStatus: 'CONTRACT: STALKER-04 · SHELTER ZONE 45m S',
    hunterHudStatus: 'THREAT BEHIND YOU · SAFE SHELTER COOLDOWN: READY',
    runnerActionLabel: 'ELIMINATE TARGET',
    hunterActionLabel: 'ENTER SAFE ZONE',
    playerGuideSteps: [
      'You know only who you hunt — never who currently holds your contract.',
      'Eliminating your prey automatically inherits their next target in the closing ring.',
      'Safe zones pause tags briefly, but dwell caps prevent endless camping.',
    ],
    leaderGuideSteps: [
      'Works from 3+ players upward; shines at 6–12 players where multiple overlapping hunts cross.',
      'Generate Safe Zones automatically in public plaza spots with clear line of sight.',
      'Keep tag radius crisp (15m–20m) so solo confrontations feel earned.',
    ],
  },
  relay_heist: {
    title: 'INTEL RELAY EXCHANGE',
    subtitle: 'Runners pass the glowing intel beacon between zones while evading patrols',
    runnerLabel: 'Carrier',
    hunterLabel: 'Patrol',
    hasTarget: true,
    targetLabel: 'EXCHANGE',
    runnerHudStatus: 'YOU HOLD PACKAGE · TEAMMATE 14m EAST FOR HANDOFF',
    hunterHudStatus: 'CARRIER PINGED 1.5x FASTER · CONVERGE NOW',
    runnerActionLabel: 'HANDOFF INTEL (<5m)',
    hunterActionLabel: 'DROP CARRIER',
    playerGuideSteps: [
      'The active carrier pings 1.5x more frequently — pass the intel baton within 5m to a fresh sprinter.',
      'If tagged, the carrier drops the package on-site; any runner can scoop it within 10s.',
      'Reach the Extraction zone and complete the 20s secure hold to extract the heist.',
    ],
    leaderGuideSteps: [
      'Keep Extraction >= 50m inside the zone border to leave room for final-second interceptions.',
      'Set Relay for squads of 4+ so chain handoffs become tactical sprints.',
      'Test a quick handoff proximity tap in lobby before starting.',
    ],
  },
  territory_pulse: {
    title: 'TERRITORY CAPTURE & HOLD',
    subtitle: 'Teams contest and control active pulse sectors across the street grid',
    runnerLabel: 'Team Alpha',
    hunterLabel: 'Team Bravo',
    hasTerritories: true,
    runnerHudStatus: 'SECTORS HELD: 4/7 · CORE PULSE IN 24s',
    hunterHudStatus: 'CONTESTED ALPHA-CORE · FREEZE 60s ON TAG',
    runnerActionLabel: 'HOLD SECTOR',
    hunterActionLabel: 'CONTEST & TAG',
    playerGuideSteps: [
      'Seven circular sectors pulse across the zone (1 Core + 6 Outer Ring) — hold majority across 2 pulses to flip.',
      'Opposing presence freezes sector capture; tag contenders to lock them out for 60s.',
      'Holding >= 5 of 7 sectors across two consecutive pulses wins dominance outright.',
    ],
    leaderGuideSteps: [
      'Ideal on wide park complexes where 7 circular sectors map cleanly across lawns and plazas.',
      'Even teams make every pulse cycle swing leaderboard momentum.',
      'Check sector placement preview before locking the lobby.',
    ],
  },
  ghost_duel: {
    title: 'AFTERIMAGE TIME TRIAL',
    subtitle: 'Race head-to-head against a recorded ghost runner pace along the streets',
    runnerLabel: 'You',
    hasGhost: true,
    runnerHudStatus: 'GHOST ECHO +18m AHEAD · 01:42 SPLIT',
    hunterHudStatus: 'PACE SYNC ACTIVE · STAY INSIDE 250m RING',
    runnerActionLabel: 'MATCH GHOST LINE',
    hunterActionLabel: 'CHECK SPLIT PACE',
    playerGuideSteps: [
      'Solo or head-to-head: race an anonymized Ghost Echo recorded by real runners around nearby streets.',
      'Raw routes are privacy-trimmed (150m start & finish stripped) so no home or meetup spot leaks.',
      'Opt in to contribute your run to Ghost Library after finishing cleanly.',
    ],
    leaderGuideSteps: [
      'No waiting for friends — anyone can launch Ghost Duel solo right on their neighborhood route.',
      'Synthetic tactical pace routes activate automatically whenever no local community ghost exists nearby.',
      'Keep C5 leaderboard consent toggled how you prefer in Privacy & Settings.',
    ],
  },
};

export function getModePreviewConfig(modeId: string): ModeSimConfig {
  return MODE_PREVIEW_CONFIGS[modeId] || MODE_PREVIEW_CONFIGS.classic_chase;
}
