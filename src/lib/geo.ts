export type LngLat = { longitude: number; latitude: number };

export type PointProperties = { [key: string]: string | number | boolean | null };

export type PointFeature = {
  type: 'Feature';
  properties: PointProperties;
  geometry: { type: 'Point'; coordinates: [number, number] };
};

export type PointCollection = {
  type: 'FeatureCollection';
  features: PointFeature[];
};

export type CircleFeature = {
  type: 'Feature';
  properties: PointProperties;
  geometry: { type: 'Polygon'; coordinates: [number, number][][] };
};

const EARTH_RADIUS_M = 6371008.8;

export function distanceM(a: LngLat, b: LngLat): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Forward azimuth bearing in degrees (0-360) from point A to point B. */
export function bearingDeg(a: LngLat, b: LngLat): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const toDeg = (value: number) => (value * 180) / Math.PI;
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = toDeg(Math.atan2(y, x));
  return (brng + 360) % 360;
}

/** Projects a coordinate forward by distance in metres and bearing in degrees. */
export function projectPoint(origin: LngLat, distanceM: number, bearingDeg: number): LngLat {
  const dLat = (distanceM * Math.cos((bearingDeg * Math.PI) / 180)) / EARTH_RADIUS_M;
  const dLng =
    (distanceM * Math.sin((bearingDeg * Math.PI) / 180)) /
    (EARTH_RADIUS_M * Math.cos((origin.latitude * Math.PI) / 180));
  return {
    latitude: origin.latitude + (dLat * 180) / Math.PI,
    longitude: origin.longitude + (dLng * 180) / Math.PI,
  };
}

/** A closed ring of coordinates approximating a circle of `radiusM` metres. */
export function circleRing(center: LngLat, radiusM: number): CircleFeature {
  const steps = 96;
  const latDelta = (radiusM / EARTH_RADIUS_M) * (180 / Math.PI);
  const lngDelta = latDelta / Math.max(0.01, Math.cos((center.latitude * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    ring.push([
      center.longitude + Math.cos(angle) * lngDelta,
      center.latitude + Math.sin(angle) * latDelta,
    ]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

/** Rotated square perimeter corners (NE/SE/SW/NW) for 3D Multi-Floor building bounds. */
export function buildingFootprintCorners(center: LngLat, halfDiagM: number): [number, number][] {
  const clamped = Math.max(30, Math.min(2000, halfDiagM));
  return [45, 135, 225, 315].map((bearing) => {
    const p = projectPoint(center, clamped, bearing);
    return [p.longitude, p.latitude];
  });
}

/** Closed polygon ring framing an indoor building footprint at `center`. */
export function buildingFootprintRing(center: LngLat, halfDiagM: number): CircleFeature {
  const corners = buildingFootprintCorners(center, halfDiagM);
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [[...corners, corners[0]]] },
  };
}

/** Builds a closed GeoJSON Polygon Feature from a coordinate ring. */
export function polygonFeatureFromRing(ring: [number, number][]): CircleFeature {
  const first = ring[0];
  const last = ring[ring.length - 1];
  const closed =
    first && last && first[0] === last[0] && first[1] === last[1] ? ring : [...ring, first];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [closed] },
  };
}

export interface BuildingPickResult {
  ring: [number, number][];
  center: [number, number];
  radiusM: number;
  name: string | null;
  estimatedHeightM: number | null;
  estimatedMaxFloor: number | null;
  matchedVectorTile: boolean;
}

/** Downsamples a polygon ring to at most `maxPoints` vertices while preserving shape. */
function simplifyRing(ring: [number, number][], maxPoints = 40): [number, number][] {
  if (ring.length <= maxPoints) return ring;
  const step = Math.ceil(ring.length / maxPoints);
  const sampled: [number, number][] = [];
  for (let i = 0; i < ring.length; i += step) {
    sampled.push(ring[i]);
  }
  const first = sampled[0];
  const last = sampled[sampled.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    sampled.push(first);
  }
  return sampled;
}

/** Point-in-polygon test via ray-casting against a closed/unclosed `[lng, lat]` ring. */
function isPointInRing(pt: LngLat, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > pt.latitude !== yj > pt.latitude &&
      pt.longitude < ((xj - xi) * (pt.latitude - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Extracts the tapped 3D building footprint, centroid, bounding radius, and estimated
 * height/floors from MapLibre `queryRenderedFeatures` results.
 * Filters strictly to buildings containing or within 120m of `fallbackTap` so outlier
 * vector-tile artifacts never hijack camera position.
 */
export function extractBuildingSelection(
  features: unknown[],
  fallbackTap: LngLat,
): BuildingPickResult | null {
  if (!Array.isArray(features)) return null;

  let bestMatch: { score: number; result: BuildingPickResult } | null = null;

  for (const raw of features) {
    const feat = raw as {
      geometry?: { type?: string; coordinates?: unknown };
      properties?: Record<string, unknown>;
    };
    const geom = feat?.geometry;
    if (!geom) continue;

    const candidateRings: [number, number][][] = [];
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      const outer = geom.coordinates[0] as unknown;
      if (Array.isArray(outer) && outer.length >= 3) {
        const clean = outer.filter(
          (pt): pt is [number, number] =>
            Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number',
        );
        if (clean.length >= 3) candidateRings.push(clean);
      }
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates as unknown[]) {
        if (!Array.isArray(poly) || !Array.isArray(poly[0])) continue;
        const clean = (poly[0] as unknown[]).filter(
          (pt): pt is [number, number] =>
            Array.isArray(pt) && typeof pt[0] === 'number' && typeof pt[1] === 'number',
        );
        if (clean.length >= 3) candidateRings.push(clean);
      }
    }

    const rawHeight =
      Number(feat.properties?.render_height ?? feat.properties?.height ?? NaN) || null;
    const estimatedMaxFloor =
      rawHeight && rawHeight > 3
        ? Math.max(2, Math.min(10, Math.round(rawHeight / 3.3) - 1))
        : null;
    const rawName = typeof feat.properties?.name === 'string' ? feat.properties.name.trim() : '';

    for (const ring of candidateRings) {
      const cleanRing = simplifyRing(ring);
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const [lng, lat] of cleanRing) {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      const centerLng = (minLng + maxLng) / 2;
      const centerLat = (minLat + maxLat) / 2;
      const tapDistM = distanceM({ longitude: centerLng, latitude: centerLat }, fallbackTap);
      const containsTap = isPointInRing(fallbackTap, cleanRing);

      // Ignore distant/corrupted tile geometries (>120m from tap unless tap is strictly inside)
      if (!containsTap && tapDistM > 120) continue;

      let maxCornerDist = 0;
      for (const [lng, lat] of cleanRing) {
        const d = distanceM(
          { longitude: centerLng, latitude: centerLat },
          { longitude: lng, latitude: lat },
        );
        if (d > maxCornerDist) maxCornerDist = d;
      }

      const score = containsTap ? tapDistM * 0.1 : tapDistM + 50;
      const candidate: BuildingPickResult = {
        ring: cleanRing,
        center: [centerLng, centerLat],
        radiusM: Math.max(45, Math.min(400, Math.round(maxCornerDist * 1.15))),
        name: rawName || null,
        estimatedHeightM: rawHeight ? Math.round(rawHeight) : null,
        estimatedMaxFloor,
        matchedVectorTile: true,
      };

      if (!bestMatch || score < bestMatch.score) {
        bestMatch = { score, result: candidate };
      }
    }
  }

  return bestMatch ? bestMatch.result : null;
}

/** "2m ago" style age label used by ping markers and the HUD. */
export function formatAge(seconds: number): string {
  const value = Math.max(0, Math.round(seconds));
  if (value < 60) return `${value}s ago`;
  const minutes = Math.floor(value / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}
