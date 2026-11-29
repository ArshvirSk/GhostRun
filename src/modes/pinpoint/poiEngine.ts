/**
 * GhostRun v3.0 Pinpoint Method C: Map POI Auto-Drop Engine
 *
 * Queries OpenStreetMap Overpass API for verified outdoor landmarks
 * (monuments, gazebos, sculptures, fountains, footbridges) within the
 * arena geofence, with deterministic fallback when offline.
 */

import { distanceM } from '../../lib/geo';
import { buildPinpointRoundsFromParams, type LivePinpointRound } from './liveHelpers';

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface ParsedPoiCandidate {
  id: string;
  title: string;
  category: 'historic' | 'leisure' | 'tourism' | 'amenity' | 'bridge';
  latitude: number;
  longitude: number;
  distanceFromCenterM: number;
  tags?: Record<string, string>;
}

const POI_CATEGORY_PHOTOS: Record<ParsedPoiCandidate['category'], string> = {
  historic:
    'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=800&q=80',
  leisure:
    'https://images.unsplash.com/photo-1519331379826-f10be5486c6f?auto=format&fit=crop&w=800&q=80',
  tourism:
    'https://images.unsplash.com/photo-1564507592333-c60657eea523?auto=format&fit=crop&w=800&q=80',
  amenity:
    'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?auto=format&fit=crop&w=800&q=80',
  bridge:
    'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=800&q=80',
};

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const GEO_FETCH_HEADERS = {
  'User-Agent': 'GhostRun/1.0 (https://ghostrun.app)',
};

/**
 * Builds an Overpass QL query for outdoor Pinpoint-suitable POIs around (lat, lng).
 */
export function buildOverpassPoiQuery(
  centerLat: number,
  centerLng: number,
  radiusMeters: number
): string {
  const safeRadius = Math.min(750, Math.max(100, Math.round(radiusMeters)));
  return `[out:json][timeout:4];
(
  nwr["historic"](around:${safeRadius},${centerLat},${centerLng});
  nwr["tourism"~"artwork|attraction|viewpoint"](around:${safeRadius},${centerLat},${centerLng});
  nwr["leisure"~"pavilion|bandstand|picnic_table|gazebo"](around:${safeRadius},${centerLat},${centerLng});
  nwr["amenity"~"fountain|clock"](around:${safeRadius},${centerLat},${centerLng});
  nwr["bridge"="yes"]["highway"~"footway|path|pedestrian"](around:${safeRadius},${centerLat},${centerLng});
);
out center 40;`;
}

/**
 * Parses raw Overpass elements into verified, geofenced Pinpoint POI candidates.
 */
export function parseOverpassPoiElements(
  elements: OverpassElement[],
  centerLat: number,
  centerLng: number,
  radiusMeters: number
): ParsedPoiCandidate[] {
  const results: ParsedPoiCandidate[] = [];
  const seenCoords = new Set<string>();

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) continue;

    const dist = distanceM(
      { latitude: centerLat, longitude: centerLng },
      { latitude: lat, longitude: lng }
    );
    if (dist > radiusMeters) continue;

    // Deduplicate near-identical coordinates (~10m grid)
    const gridKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seenCoords.has(gridKey)) continue;
    seenCoords.add(gridKey);

    const tags = el.tags || {};
    let category: ParsedPoiCandidate['category'] = 'tourism';
    let fallbackLabel = 'Landmark Point';

    if (tags.historic) {
      category = 'historic';
      fallbackLabel = `Historic ${tags.historic.replace(/_/g, ' ')}`;
    } else if (tags.bridge) {
      category = 'bridge';
      fallbackLabel = 'Pedestrian Footbridge';
    } else if (tags.amenity) {
      category = 'amenity';
      fallbackLabel = tags.amenity === 'fountain' ? 'Plaza Fountain' : 'Clock Landmark';
    } else if (tags.leisure) {
      category = 'leisure';
      fallbackLabel = `Park ${tags.leisure.replace(/_/g, ' ')}`;
    } else if (tags.tourism) {
      category = 'tourism';
      fallbackLabel = tags.tourism.replace(/_/g, ' ');
    }

    const rawTitle = tags.name || fallbackLabel;
    const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);

    results.push({
      id: `osm-${el.type}-${el.id}`,
      title,
      category,
      latitude: lat,
      longitude: lng,
      distanceFromCenterM: Math.round(dist),
      tags,
    });
  }

  return results;
}

/**
 * Selects up to `count` well-spaced POIs (preferring >= 40m separation).
 */
export function selectSpacedPois(
  candidates: ParsedPoiCandidate[],
  count: number,
  minSpacingM = 40
): ParsedPoiCandidate[] {
  if (candidates.length <= count) return candidates.slice(0, count);

  const selected: ParsedPoiCandidate[] = [];
  for (const cand of candidates) {
    if (selected.length >= count) break;
    const tooClose = selected.some(
      (s) =>
        distanceM(
          { latitude: s.latitude, longitude: s.longitude },
          { latitude: cand.latitude, longitude: cand.longitude }
        ) < minSpacingM
    );
    if (!tooClose) {
      selected.push(cand);
    }
  }

  // Fill remaining slots if spacing filter was too strict
  if (selected.length < count) {
    for (const cand of candidates) {
      if (selected.length >= count) break;
      if (!selected.some((s) => s.id === cand.id)) {
        selected.push(cand);
      }
    }
  }

  return selected;
}

/**
 * Resolves a real outdoor photograph for an OSM POI from OSM tags (`image`,
 * `wikimedia_commons`, `wikipedia`) or Wikimedia Commons Geosearch (no API key
 * required), falling back to category stock imagery only if none exist.
 */
export async function resolvePoiPhotoUrl(poi: ParsedPoiCandidate): Promise<string> {
  const tags = poi.tags || {};

  if (tags.image && tags.image.startsWith('https://')) {
    return tags.image;
  }

  if (tags.wikimedia_commons) {
    const file = tags.wikimedia_commons.replace(/^File:/i, '').trim();
    if (file) {
      return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=800`;
    }
  }

  if (tags.wikipedia) {
    try {
      const [langRaw, ...titleParts] = tags.wikipedia.split(':');
      const lang = titleParts.length > 0 ? langRaw : 'en';
      const pageTitle = (titleParts.length > 0 ? titleParts.join(':') : langRaw).trim();
      if (pageTitle) {
        const res = await fetch(
          `https://${encodeURIComponent(lang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`
        );
        if (res.ok) {
          const summary = (await res.json()) as {
            thumbnail?: { source?: string };
            originalimage?: { source?: string };
          };
          const wikiUrl = summary.thumbnail?.source || summary.originalimage?.source;
          if (wikiUrl && wikiUrl.startsWith('https://')) return wikiUrl;
        }
      }
    } catch {
      // Ignore and try geosearch
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const geoUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggscoord=${poi.latitude}|${poi.longitude}&ggsradius=250&ggsnamespace=6&ggslimit=3` +
      `&prop=imageinfo&iiprop=url&iiurlwidth=800&format=json&origin=*`;
    const res = await fetch(geoUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            { imageinfo?: Array<{ thumburl?: string; url?: string }> }
          >;
        };
      };
      const pages = Object.values(json.query?.pages || {});
      for (const page of pages) {
        const imgUrl = page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url;
        if (imgUrl && imgUrl.startsWith('https://') && /\.(jpe?g|png|webp)(\?|$)/i.test(imgUrl)) {
          return imgUrl;
        }
      }
    }
  } catch {
    // Offline or timeout -> fall back to category photo
  }

  return POI_CATEGORY_PHOTOS[poi.category];
}

/**
 * Queries Wikipedia & Wikimedia Commons Geosearch directly for geotagged landmarks
 * and verified real photographs strictly inside the arena geofence (`radiusM`).
 */
export async function fetchWikimediaGeoPois(params: {
  centerLat: number;
  centerLng: number;
  radiusM: number;
}): Promise<Array<ParsedPoiCandidate & { photoUrl: string }>> {
  const safeRadius = Math.min(10000, Math.max(150, Math.round(params.radiusM)));
  const found: Array<ParsedPoiCandidate & { photoUrl: string }> = [];

  const isUsefulTitleAndImage = (title: string, url: string) => {
    const t = title.toLowerCase();
    if (/(logo|icon|emblem|flag|seal|map|diagram|coat_of_arms)/.test(t)) return false;
    return url.startsWith('https://') && /\.(jpe?g|png|webp)(\?|$)/i.test(url);
  };

  const wpPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url =
        `https://en.wikipedia.org/w/api.php?action=query&generator=geosearch` +
        `&ggscoord=${params.centerLat}|${params.centerLng}&ggsradius=${safeRadius}&ggslimit=15` +
        `&prop=coordinates|pageimages&piprop=thumbnail&pithumbsize=800&format=json&origin=*`;
      const res = await fetch(url, { signal: controller.signal, headers: GEO_FETCH_HEADERS });
      if (!res.ok) return;
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid?: number;
              title?: string;
              coordinates?: Array<{ lat: number; lon: number }>;
              thumbnail?: { source?: string };
            }
          >;
        };
      };
      for (const page of Object.values(json.query?.pages || {})) {
        const coord = page.coordinates?.[0];
        const thumb = page.thumbnail?.source;
        const title = page.title || 'Local Landmark';
        if (!coord || !thumb || !isUsefulTitleAndImage(title, thumb)) continue;
        const dist = distanceM(
          { latitude: params.centerLat, longitude: params.centerLng },
          { latitude: coord.lat, longitude: coord.lon }
        );
        if (dist > params.radiusM) continue;
        found.push({
          id: `wp-${page.pageid || title}`,
          title,
          category: 'tourism',
          latitude: coord.lat,
          longitude: coord.lon,
          distanceFromCenterM: Math.round(dist),
          photoUrl: thumb,
        });
      }
    } catch {
      // Non-blocking
    } finally {
      clearTimeout(timer);
    }
  })();

  const commonsPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url =
        `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch` +
        `&ggscoord=${params.centerLat}|${params.centerLng}&ggsradius=${safeRadius}&ggsnamespace=6&ggslimit=20` +
        `&prop=imageinfo|coordinates&iiprop=url|mime&iiurlwidth=800&format=json&origin=*`;
      const res = await fetch(url, { signal: controller.signal, headers: GEO_FETCH_HEADERS });
      if (!res.ok) return;
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              pageid?: number;
              title?: string;
              coordinates?: Array<{ lat: number; lon: number }>;
              imageinfo?: Array<{ thumburl?: string; url?: string }>;
            }
          >;
        };
      };
      for (const page of Object.values(json.query?.pages || {})) {
        const coord = page.coordinates?.[0];
        const imgUrl = page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url;
        const rawTitle = (page.title || 'Commons Landmark')
          .replace(/^File:/i, '')
          .replace(/\.(jpe?g|png|webp)$/i, '')
          .replace(/_/g, ' ');
        if (!coord || !imgUrl || !isUsefulTitleAndImage(rawTitle, imgUrl)) continue;
        const dist = distanceM(
          { latitude: params.centerLat, longitude: params.centerLng },
          { latitude: coord.lat, longitude: coord.lon }
        );
        if (dist > params.radiusM) continue;
        found.push({
          id: `commons-${page.pageid || rawTitle}`,
          title: rawTitle.slice(0, 48),
          category: 'historic',
          latitude: coord.lat,
          longitude: coord.lon,
          distanceFromCenterM: Math.round(dist),
          photoUrl: imgUrl,
        });
      }
    } catch {
      // Non-blocking
    } finally {
      clearTimeout(timer);
    }
  })();

  await Promise.allSettled([wpPromise, commonsPromise]);
  return found;
}

async function fetchOverpassElementsWithFallback(query: string): Promise<OverpassElement[]> {
  const tryEndpoint = async (endpoint: string): Promise<OverpassElement[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          ...GEO_FETCH_HEADERS,
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) throw new Error('HTML error response');
      const json = (await res.json()) as { elements?: OverpassElement[] };
      if (Array.isArray(json.elements) && json.elements.length > 0) {
        return json.elements;
      }
      throw new Error('Empty elements');
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    return await Promise.any(OVERPASS_ENDPOINTS.map(tryEndpoint));
  } catch {
    return [];
  }
}

/**
 * Fetches OSM POIs (via Overpass mirrors) and Wikimedia/Wikipedia Geosearch POIs
 * in parallel inside the arena geofence, filling any remaining slots safely.
 */
export async function fetchMapPoiRounds(params: {
  centerLat: number;
  centerLng: number;
  radiusM: number;
  totalRounds: number;
  roundDurationSec: number;
}): Promise<LivePinpointRound[]> {
  const query = buildOverpassPoiQuery(params.centerLat, params.centerLng, params.radiusM);

  const [overpassElements, wikiCandidates] = await Promise.all([
    fetchOverpassElementsWithFallback(query).catch(() => [] as OverpassElement[]),
    fetchWikimediaGeoPois({
      centerLat: params.centerLat,
      centerLng: params.centerLng,
      radiusM: params.radiusM,
    }).catch(() => []),
  ]);

  const parsedOsm = parseOverpassPoiElements(
    overpassElements,
    params.centerLat,
    params.centerLng,
    params.radiusM
  );

  const combinedCandidates: Array<ParsedPoiCandidate & { photoUrl?: string }> = [
    ...wikiCandidates,
    ...parsedOsm,
  ];

  const picked = selectSpacedPois(combinedCandidates, params.totalRounds) as Array<
    ParsedPoiCandidate & { photoUrl?: string }
  >;

  const realRounds: LivePinpointRound[] = [];
  if (picked.length > 0) {
    const resolvedUrls = await Promise.all(
      picked.map((poi) => (poi.photoUrl ? Promise.resolve(poi.photoUrl) : resolvePoiPhotoUrl(poi)))
    );
    for (let idx = 0; idx < picked.length; idx++) {
      const poi = picked[idx];
      realRounds.push({
        id: poi.id,
        roundNumber: idx + 1,
        title: poi.title,
        targetPhotoUrl: resolvedUrls[idx] || POI_CATEGORY_PHOTOS[poi.category],
        latitude: poi.latitude,
        longitude: poi.longitude,
        heading: (idx * 90 + 30) % 360,
        durationSec: params.roundDurationSec,
      });
    }
  }

  if (realRounds.length >= params.totalRounds) {
    return realRounds.slice(0, params.totalRounds);
  }

  const fallbackRounds = buildPinpointRoundsFromParams({
    centerLat: params.centerLat,
    centerLng: params.centerLng,
    radiusM: params.radiusM,
    modeParams: {
      pinpoint: {
        total_rounds: params.totalRounds,
        round_duration_s: params.roundDurationSec,
      },
    },
  });

  const merged = [...realRounds];
  for (let i = realRounds.length; i < params.totalRounds; i++) {
    const fb = fallbackRounds[i] || fallbackRounds[0];
    merged.push({
      ...fb,
      roundNumber: i + 1,
    });
  }
  return merged;
}
