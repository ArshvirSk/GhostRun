import assert from 'node:assert/strict';
import {
  buildFloorLevelsDesc,
  computeDifferentialVerticalMeters,
  filterPocketPressureSpikes,
  formatFloorElevationLabel,
  formatFloorLabel,
  formatFloorLongLabel,
  isVerticalTagEligible,
  normalizeFloorBounds,
  pressureToHeightM,
  stepFloorWithHysteresis,
} from '../src/lib/barometerCore';
import {
  buildingFootprintCorners,
  buildingFootprintRing,
  extractBuildingSelection,
  polygonFeatureFromRing,
} from '../src/lib/geo';

console.log('\n--- Pillar 1: Z-Axis Barometer Floor Calibration Tests ---');

// 1. Pocket squeeze spike rejection
const rawWithSpike = [1013.2, 1013.22, 1015.4, 1013.19, 1013.21];
const median = filterPocketPressureSpikes(rawWithSpike);
assert.ok(median >= 1013.19 && median <= 1013.22, 'Median filter rejects pocket compression spike');

// 2. Ascending 1 story (~0.40 hPa lower per 3.3m at sea level)
const ascM = pressureToHeightM(1012.85, 1013.25);
assert.ok(ascM > 3.1 && ascM < 3.6, `3.3m story climb reads ~3.3m (got ${ascM}m)`);

// 3. Schmitt trigger hysteresis prevents stair-landing jitter
const holdOnLanding = stepFloorWithHysteresis({
  previousFloor: 0,
  heightM: 2.0, // 60% up < 70% threshold (2.31m)
});
assert.equal(holdOnLanding, 0, 'Hysteresis holds Ground floor below +70% threshold');

const snapTo1F = stepFloorWithHysteresis({
  previousFloor: 0,
  heightM: 2.45, // > 2.31m
});
assert.equal(snapTo1F, 1, 'Snaps cleanly to 1F above +70% threshold');

const stayOn1FAtLanding = stepFloorWithHysteresis({
  previousFloor: 1,
  heightM: 1.5, // not yet down below 1.0m
});
assert.equal(stayOn1FAtLanding, 1, 'Holds 1F until descending cleanly below 30% hysteresis zone');

// 4. Weather storm drift cancels out between phones
const stormDeltaM = computeDifferentialVerticalMeters(1008.2, 1008.2);
assert.equal(stormDeltaM, 0, 'Ambient storm shift yields exact 0m relative delta on same floor');

// 5. Tag gatekeeper & formatting
assert.equal(isVerticalTagEligible(2, 2), true);
assert.equal(isVerticalTagEligible(2, 1), false);
assert.equal(formatFloorLabel(-1), 'B1');
assert.equal(formatFloorLabel(0), 'G');
assert.equal(formatFloorLabel(3), '3F');

const bounds = normalizeFloorBounds(-1, 4);
assert.equal(bounds.levelsCount, 6);
assert.deepEqual(buildFloorLevelsDesc(-1, 4), [4, 3, 2, 1, 0, -1]);
assert.equal(formatFloorLongLabel(0), 'G Floor');
assert.equal(formatFloorLongLabel(2), '2F');
assert.equal(formatFloorElevationLabel(2, 2, 3.3), '2F · SAME FLOOR');
assert.equal(formatFloorElevationLabel(3, 1, 3.3), '↑ 3F (+6.6m)');
assert.equal(formatFloorElevationLabel(-1, 0, 3.3), '↓ B1 (-3.3m)');

const fpCorners = buildingFootprintCorners({ latitude: 19.16, longitude: 72.84 }, 80);
assert.equal(fpCorners.length, 4, 'Building footprint has 4 corner vertices');
const fpPoly = buildingFootprintRing({ latitude: 19.16, longitude: 72.84 }, 80);
assert.equal(fpPoly.geometry.coordinates[0].length, 5, 'Building footprint ring is closed');

const sampleBuilding = extractBuildingSelection(
  [
    {
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [72.8401, 19.1601],
            [72.8406, 19.1601],
            [72.8406, 19.1605],
            [72.8401, 19.1605],
            [72.8401, 19.1601],
          ],
        ],
      },
      properties: { render_height: 16.5, name: 'Campus Tech Block B' },
    },
  ],
  { longitude: 72.8403, latitude: 19.1603 },
);
assert.ok(sampleBuilding !== null, 'Extracts vector tile building polygon');
assert.equal(sampleBuilding?.name, 'Campus Tech Block B');
assert.equal(
  sampleBuilding?.estimatedMaxFloor,
  4,
  '16.5m building estimates 4F max (5 floors G-4F)',
);
const closedFeat = polygonFeatureFromRing(sampleBuilding!.ring);
assert.equal(closedFeat.geometry.coordinates[0].length, 5);

const rejectedOutlier = extractBuildingSelection(
  [
    {
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [72.8601, 19.1601],
            [72.8605, 19.1601],
            [72.8605, 19.1605],
            [72.8601, 19.1605],
            [72.8601, 19.1601],
          ],
        ],
      },
      properties: { render_height: 12 },
    },
  ],
  { longitude: 72.8403, latitude: 19.1603 },
);
assert.equal(rejectedOutlier, null, 'Rejects outlier building polygons >120m away from tap');

console.log('ALL Z-Axis Barometer calibration tests passed.\n');
