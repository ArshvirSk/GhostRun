import { ModeModule } from '../types';

export const deadDropsModifier: ModeModule = {
  id: 'dead_drops',
  layer: 'modifier',
  name: 'Dead Drops',
  tagline: 'Claim physical supply beacons hidden on the field for tactical utility charges.',
  minPlayers: 2,
  idealPlayers: 'All player counts',
  difficulty: 2,
  complexity: 'high',
  safetyNotes: [
    'Supply drops spawn inside a 60m buffer from outer play area perimeters.',
    'Claims require a 4-second continuous hold within 15 meters.',
  ],
  featureFlag: 'feature.modifier.dead_drops',
  params: [
    {
      key: 'drops',
      label: 'Supply Drops',
      type: 'number',
      defaultValue: 6,
      min: 1,
      max: 12,
      step: 1,
      description: 'Number of hidden supply beacons spawned across the play area.',
    },
    {
      key: 'spacing_m',
      label: 'Minimum Spacing',
      type: 'number',
      defaultValue: 150,
      min: 60,
      max: 300,
      step: 30,
      unit: 'm',
      description: 'Minimum distance kept between separate dead drops.',
    },
    {
      key: 'inset_m',
      label: 'Perimeter Buffer',
      type: 'number',
      defaultValue: 60,
      min: 20,
      max: 120,
      step: 10,
      unit: 'm',
      description: 'Distance drops remain inside the outer play area boundary.',
    },
  ],
  compatibleWith: [
    'classic_chase',
    'tag_hunt',
    'jailbreak',
    'assassin_ring',
    'relay_heist',
    'territory_pulse',
  ],
  rules: {
    summary:
      'Hidden tactical drops spawn throughout the play area. Players within 40m reveal the beacon and can hold position for 4s to claim an item.',
    sections: [
      {
        title: 'Tactical Item Drops',
        body: 'Runners claim Veil (suppresses next scheduled ping), Decoy (emits false ping), or Burn (clears recent trail). Hunters claim Ping (forces instant ping), Jam, or Sweep.',
      },
    ],
  },
  briefing: {
    codename: 'DEAD DROP CACHES',
    intel: [
      'Drops reveal only when within 40 meters.',
      'Claim hold requires 4 seconds within 15 meters.',
    ],
  },
};
