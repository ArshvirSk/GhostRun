import React, { memo } from 'react';
import { GeoJSONSource, Layer } from '../../lib/map';
import { polygonFeatureFromRing } from '../../lib/geo';

export interface Indoor3dBuildingsLayerProps {
  idPrefix: string;
  isDark: boolean;
  currentFloor: number;
  floorHeightM: number;
  maxFloor?: number;
  selectedFootprint?: [number, number][] | null;
}

/**
 * Shared MapLibre `fill-extrusion` renderer for Multi-Floor 3D arenas:
 * - Unselected city buildings: clamps active-story extrusion to each building's own
 *   `render_height` so short houses never get floating upper-floor slabs above their roofs.
 * - Selected building (`selectedFootprint`): renders a cohesive 3-band stacked tower from
 *   ground (`0m`) up to `max(maxFloor, currentFloor) + 1` stories (lower translucent shaft,
 *   glowing active floor band, upper translucent shaft) with static Layer mounts and explicit
 *   keys so MapLibre never sees a child `<Layer id>` reorder.
 */
export const Indoor3dBuildingsLayer = memo(function Indoor3dBuildingsLayer({
  idPrefix,
  isDark,
  currentFloor,
  floorHeightM,
  maxFloor = 4,
  selectedFootprint = null,
}: Indoor3dBuildingsLayerProps) {
  const safeStoryM = Math.max(2.2, floorHeightM || 3.3);
  const floorIdx = Math.round(currentFloor);
  const sliceBase = floorIdx < 0 ? 0 : Number((floorIdx * safeStoryM).toFixed(2));
  const sliceTop =
    floorIdx < 0
      ? Number((safeStoryM * 0.45).toFixed(2))
      : Number(((floorIdx + 1) * safeStoryM).toFixed(2));
  const topFloorIdx = Math.max(floorIdx, Math.max(0, Math.round(maxFloor)));
  const towerTop = Number(((topFloorIdx + 1) * safeStoryM).toFixed(2));
  const hasSelected = Array.isArray(selectedFootprint) && selectedFootprint.length >= 3;
  const hasLower = sliceBase > 0.05;
  const hasUpper = towerTop > sliceTop + 0.05;

  return (
    <>
      <Layer
        key={`${idPrefix}-shell`}
        id={`${idPrefix}-shell`}
        source="openmaptiles"
        {...{ 'source-layer': 'building' }}
        type="fill-extrusion"
        minzoom={14}
        paint={{
          'fill-extrusion-color': isDark ? '#2B273F' : '#64748B',
          'fill-extrusion-opacity': hasSelected ? 0.24 : 0.36,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 16],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        }}
      />

      <Layer
        key={`${idPrefix}-active-slice`}
        id={`${idPrefix}-active-slice`}
        source="openmaptiles"
        {...{ 'source-layer': 'building' }}
        type="fill-extrusion"
        minzoom={14}
        layout={{ visibility: hasSelected ? 'none' : 'visible' }}
        paint={{
          'fill-extrusion-color': floorIdx < 0 ? '#38BDF8' : '#8B5CF6',
          'fill-extrusion-opacity': 0.82,
          'fill-extrusion-base': ['min', sliceBase, ['coalesce', ['get', 'render_height'], 16]],
          'fill-extrusion-height': ['min', sliceTop, ['coalesce', ['get', 'render_height'], 16]],
        }}
      />

      {hasSelected && (
        <GeoJSONSource
          key={`${idPrefix}-selected-building`}
          id={`${idPrefix}-selected-building`}
          data={polygonFeatureFromRing(selectedFootprint)}
        >
          <Layer
            key={`${idPrefix}-selected-lower`}
            id={`${idPrefix}-selected-lower`}
            type="fill-extrusion"
            paint={{
              'fill-extrusion-color': '#5B21B6',
              'fill-extrusion-opacity': hasLower ? 0.58 : 0,
              'fill-extrusion-base': 0,
              'fill-extrusion-height': hasLower ? sliceBase : 0,
            }}
          />

          <Layer
            key={`${idPrefix}-selected-slice`}
            id={`${idPrefix}-selected-slice`}
            type="fill-extrusion"
            paint={{
              'fill-extrusion-color': floorIdx < 0 ? '#38BDF8' : '#C084FC',
              'fill-extrusion-opacity': 0.96,
              'fill-extrusion-base': sliceBase,
              'fill-extrusion-height': sliceTop,
            }}
          />

          <Layer
            key={`${idPrefix}-selected-upper`}
            id={`${idPrefix}-selected-upper`}
            type="fill-extrusion"
            paint={{
              'fill-extrusion-color': '#7C3AED',
              'fill-extrusion-opacity': hasUpper ? 0.32 : 0,
              'fill-extrusion-base': sliceTop,
              'fill-extrusion-height': hasUpper ? towerTop : sliceTop,
            }}
          />

          <Layer
            key={`${idPrefix}-selected-outline`}
            id={`${idPrefix}-selected-outline`}
            type="line"
            paint={{
              'line-color': '#D9F94F',
              'line-width': 3,
            }}
          />
        </GeoJSONSource>
      )}
    </>
  );
});
