import assert from 'node:assert/strict';
import { getShippingRegistry } from '../src/modes/registry';
import { getModePreviewConfig, MODE_PREVIEW_CONFIGS } from '../src/modes/modePreviewCatalog';

console.log('\n--- Mode Preview & Tutorial Coverage Tests ---');

const registry = getShippingRegistry();
for (const mode of registry.modes) {
  const cfg = MODE_PREVIEW_CONFIGS[mode.id];
  assert.ok(cfg, `Missing MODE_PREVIEW_CONFIGS entry for shipped mode ${mode.id}`);
  assert.ok(cfg.playerGuideSteps.length >= 3, `${mode.id} missing playerGuideSteps`);
  assert.ok(cfg.leaderGuideSteps.length >= 3, `${mode.id} missing leaderGuideSteps`);
  assert.ok(cfg.runnerHudStatus.length > 0, `${mode.id} missing runnerHudStatus`);
  assert.ok(cfg.hunterHudStatus.length > 0, `${mode.id} missing hunterHudStatus`);
}

const fallback = getModePreviewConfig('unknown_mode_test');
assert.equal(fallback.title, MODE_PREVIEW_CONFIGS.classic_chase.title);

console.log(
  `PASS verified ${registry.modes.length} shipped modes have full preview & guide configs.\n`,
);
