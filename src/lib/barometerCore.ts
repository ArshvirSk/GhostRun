/**
 * Pillar 1 (Z-Axis): Barometric Multi-Floor Calibration & Hysteresis Core
 *
 * Pure vertical localization math decoupled from native barometer listeners:
 * - Rolling median spike filter rejecting "pocket squeeze" pressure transients
 * - Hypsometric altitude conversion relative to lobby tare P0 (hPa)
 * - Schmitt-trigger floor hysteresis (70% ascent / 30% descent) to stop stairwell flicker
 * - Relative weather-compensated differential solver (H_hunter - H_runner)
 * - Vertical tag gatekeeper requiring same floor for indoor capture fairness
 */

export const BAROMETER_STANDARD_FLOOR_HEIGHT_M = 3.3;
export const BAROMETER_STANDARD_PRESSURE_HPA = 1013.25;
export const HYPSOMETRIC_SCALE_HEIGHT_M = 44330;
export const HYPSOMETRIC_EXPONENT = 0.1903;

export interface FloorState {
  currentFloor: number;
  relativeHeightM: number;
  calibratedP0Hpa: number;
  confidenceRadiusM: number;
}

/** Rejects instantaneous pocket/squeeze pressure spikes via median-of-window smoothing. */
export function filterPocketPressureSpikes(samplesHpa: number[]): number {
  const valid = samplesHpa.filter((p) => Number.isFinite(p) && p > 300 && p < 1200);
  if (valid.length === 0) return BAROMETER_STANDARD_PRESSURE_HPA;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Converts live atmospheric pressure `pHpa` against baseline `p0Hpa` into signed vertical meters. */
export function pressureToHeightM(pHpa: number, p0Hpa: number): number {
  if (!Number.isFinite(pHpa) || !Number.isFinite(p0Hpa) || pHpa <= 0 || p0Hpa <= 0) {
    return 0;
  }
  const altNow =
    HYPSOMETRIC_SCALE_HEIGHT_M *
    (1 - Math.pow(pHpa / BAROMETER_STANDARD_PRESSURE_HPA, HYPSOMETRIC_EXPONENT));
  const altBase =
    HYPSOMETRIC_SCALE_HEIGHT_M *
    (1 - Math.pow(p0Hpa / BAROMETER_STANDARD_PRESSURE_HPA, HYPSOMETRIC_EXPONENT));
  return Number((altNow - altBase).toFixed(2));
}

/**
 * Steps floor index using a Schmitt Trigger (70% ascent, 30% descent)
 * so players standing near HVAC stairwell doors never oscillate between floors.
 */
export function stepFloorWithHysteresis(params: {
  previousFloor: number;
  heightM: number;
  floorHeightM?: number;
  minFloor?: number;
  maxFloor?: number;
}): number {
  const storyM = Math.max(2.2, params.floorHeightM ?? BAROMETER_STANDARD_FLOOR_HEIGHT_M);
  const minFloor = params.minFloor ?? -2;
  const maxFloor = params.maxFloor ?? 12;

  let floor = Math.max(minFloor, Math.min(maxFloor, Math.round(params.previousFloor)));
  while (floor < maxFloor && params.heightM >= floor * storyM + 0.7 * storyM) {
    floor += 1;
  }
  while (floor > minFloor && params.heightM <= floor * storyM - 0.7 * storyM) {
    floor -= 1;
  }
  return floor;
}

/**
 * Differential comparison between two phones in the same building:
 * cancels ambient weather storm pressure drift to zero.
 */
export function computeDifferentialVerticalMeters(
  hunterPressureHpa: number,
  runnerPressureHpa: number,
): number {
  // Using runner pressure as reference P0 directly yields hunter height above runner
  return pressureToHeightM(hunterPressureHpa, runnerPressureHpa);
}

/** Enforces indoor vertical floor gatekeeper so adjacent stories cannot tag through concrete slabs. */
export function isVerticalTagEligible(floorA: number, floorB: number): boolean {
  return Math.round(floorA) === Math.round(floorB);
}

/** Formats integer floor into compact building elevator badge (`B1`, `G`, `1F`, `2F`, etc.). */
export function formatFloorLabel(floor: number): string {
  const f = Math.round(floor);
  if (f === 0) return 'G';
  if (f < 0) return `B${Math.abs(f)}`;
  return `${f}F`;
}

/** Normalizes floor bounds for Host 3D Building Selection (`B2`..`10F`). */
export function normalizeFloorBounds(
  minFloor: number,
  maxFloor: number,
): {
  minFloor: number;
  maxFloor: number;
  levelsCount: number;
} {
  const minF = Math.max(-2, Math.min(6, Math.round(minFloor)));
  const maxF = Math.max(minF, Math.min(12, Math.round(maxFloor)));
  return {
    minFloor: minF,
    maxFloor: maxF,
    levelsCount: maxF - minF + 1,
  };
}

/** Ordered descending floor numbers from `maxFloor` down to `minFloor` (for vertical elevator rails). */
export function buildFloorLevelsDesc(minFloor: number, maxFloor: number): number[] {
  const bounds = normalizeFloorBounds(minFloor, maxFloor);
  const levels: number[] = [];
  for (let f = bounds.maxFloor; f >= bounds.minFloor; f -= 1) {
    levels.push(f);
  }
  return levels;
}

/** Readable floor subtitle shown under player/self pins (`G Floor`, `1F Floor`, `B1`). */
export function formatFloorLongLabel(floor: number): string {
  const f = Math.round(floor);
  if (f === 0) return 'G Floor';
  return formatFloorLabel(f);
}

/** Relative vertical floor delta badge (`SAME FLOOR`, `↑ 2F (+6.6m)`, `↓ B1 (-3.3m)`). */
export function formatFloorElevationLabel(
  targetFloor: number | null | undefined,
  myFloor: number,
  storyHeightM: number = BAROMETER_STANDARD_FLOOR_HEIGHT_M,
): string | null {
  if (targetFloor === null || targetFloor === undefined || !Number.isFinite(targetFloor)) {
    return null;
  }
  const target = Math.round(targetFloor);
  const mine = Math.round(myFloor);
  const delta = target - mine;
  if (delta === 0) return `${formatFloorLabel(target)} · SAME FLOOR`;
  const deltaM = (delta * storyHeightM).toFixed(1);
  const arrow = delta > 0 ? '↑' : '↓';
  const signedM = delta > 0 ? `+${deltaM}m` : `${deltaM}m`;
  return `${arrow} ${formatFloorLabel(target)} (${signedM})`;
}
