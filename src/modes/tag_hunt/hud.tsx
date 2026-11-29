import type { HudWidget } from '../types';
import { HunterTagButton as SharedHunterTagButton } from '../../game-shell/HunterTagButton';

export const HunterTagButton = SharedHunterTagButton;

export const tagHuntWidgets: HudWidget[] = [
  {
    id: 'tag_hunt_tag_button',
    slot: 'actions',
    roles: ['hunter'],
    phases: ['live'],
    priority: 1,
    Component: HunterTagButton,
  },
];
