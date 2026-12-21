import React, { memo } from 'react';
import { GeoJSONSource, Layer } from '../../lib/map';
import { polygonFeatureFromRing } from '../../lib/geo';

export interface Indoor3dBuildingsLayerProps {
  idPrefix: string;
  isDark: boolean;
  currentFloor: number;
  floorHeightM: number;
  selectedFootprint?: [number, number][] | null;
}

/**
 * Shared 2-pass MapLibre `fill-extrusion` renderer for Multi-Floor 3D arenas:
 * 1. Translucent outer building volume (`0m` -> building height)
 * 2. Highlighted violet slab extruded strictly at the active story's vertical band
 *    so `G`, `1F`, `2F`, etc. visually illuminate on the 3D buildings.
 * 3. When a specific `selectedFootprint` polygon is chosen, its exact walls glow
 *    with a highlighted active floor band distinct from neighboring buildings.
 */
export const Indoor3dBuildingsLayer = memo(function Indoor3dBuildingsLayer({
  idPrefix,
  isDark,
  currentFloor,
  floorHeightM,
  selectedFootprint = null,
}: Indoor3dBuildingsLayerProps) {
  const safeStoryM = Math.max(2.2, floorHeightM || 3.3);
  const floorIdx = Math.round(currentFloor);
  const sliceBase = floorIdx < 0 ? 0 : Number((floorIdx * safeStoryM).toFixed(2));
  const sliceTop =
    floorIdx < 0
      ? Number((safeStoryM * 0.45).toFixed(2))
      : Number(((floorIdx + 1) * safeStoryM).toFixed(2));
  const hasSelected = Array.isArray(selectedFootprint) && selectedFootprint.length >= 3;

  return (
    <>
      <Layer
        id={`${idPrefix}-shell`}
        source="openmaptiles"
        {...{ 'source-layer': 'building' }}
        type="fill-extrusion"
        minzoom={14}
        paint={{
          'fill-extrusion-color': isDark ? '#2B273F' : '#64748B',
          'fill-extrusion-opacity': hasSelected ? 0.28 : 0.36,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 16],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        }}
      />
      <Layer
        id={`${idPrefix}-active-slice`}
        source="openmaptiles"
        {...{ 'source-layer': 'building' }}
        type="fill-extrusion"
        minzoom={14}
        paint={{
          'fill-extrusion-color': floorIdx < 0 ? '#38BDF8' : '#8B5CF6',
          'fill-extrusion-opacity': hasSelected ? 0.32 : 0.82,
          'fill-extrusion-base': sliceBase,
          'fill-extrusion-height': sliceTop,
        }}
      />
      {hasSelected && (
        <GeoJSONSource
          id={`${idPrefix}-selected-building`}
          data={polygonFeatureFromRing(selectedFootprint)}
        >
          <Layer
            id={`${idPrefix}-selected-slice`}
            type="fill-extrusion"
            paint={{
              'fill-extrusion-color': floorIdx < 0 ? '#38BDF8' : '#A855F7',
              'fill-extrusion-opacity': 0.88,
              'fill-extrusion-base': sliceBase,
              'fill-extrusion-height': sliceTop,
            }}
          />
          <Layer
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
