import { ModeModule } from '../types';

export const hotColdModifier: ModeModule = {
  id: 'hot_cold',
  layer: 'modifier',
  name: 'Hot & Cold Hunt',
  tagline: 'Triples scheduled radar ping interval in exchange for on-demand proximity pulses.',
  minPlayers: 2,
  idealPlayers: 'All player counts',
  difficulty: 2,
  complexity: 'low',
  safetyNotes: [
    'Zero coordinate leakage: proximity returns only categorical temperature bands.',
  ],
  featureFlag: 'feature.modifier.hot_cold',
  params: [
    {
      key: 'heat_charges',
      label: 'Shared Heat Charges',
      type: 'number',
      defaultValue: 6,
      min: 2,
      max: 12,
      step: 1,
      description: 'Starting HEAT proximity probe charges shared across hunters.',
    },
    {
      key: 'cooldown_s',
      label: 'Personal Cooldown',
      type: 'number',
      defaultValue: 10,
      min: 5,
      max: 60,
      step: 5,
      unit: 's',
      description: 'Cooldown per hunter between consecutive HEAT scans.',
    },
    {
      key: 'regen_s',
      label: 'Charge Recharge',
      type: 'number',
      defaultValue: 30,
      min: 15,
      max: 120,
      step: 15,
      unit: 's',
      description: 'Seconds required to regenerate one shared HEAT charge.',
    },
  ],
  compatibleWith: ['classic_chase', 'tag_hunt', 'jailbreak', 'relay_heist'],
  rules: {
    summary:
      'Hunters receive 6 shared HEAT charges. Activating HEAT pulses proximity to the nearest runner: Hot (<=75m), Warm (75–175m), Cold (>175m).',
    sections: [
      {
        title: 'Thermal Radar Pulses',
        body: 'HEAT probes reveal relative proximity without disclosing runner coordinates or headings. Scheduled pings are tripled to balance inference.',
      },
      {
        title: 'Runner Sensory Warning',
        body: 'Runners within 175m receive a subtle sensory pulse warning that a hunter has conducted a thermal scan.',
      },
    ],
  },
  briefing: {
    codename: 'THERMAL PROXIMITY',
    intel: [
      'Scheduled ping interval is tripled (3x).',
      'Shared pool of 6 HEAT charges with 10s personal cooldown.',
    ],
  },
};
