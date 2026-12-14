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

export const NO_PUBLIC_PHOTO_SENTINEL = 'geo://map-pin';

const OVERPASS_ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const GEO_FETCH_HEADERS = {
  Accept: 'application/json, */*',
  'User-Agent': 'GhostRun/3.0 (Android; Outdoor Tag Game)',
};

/**
 * Builds an Overpass QL query for outdoor Pinpoint-suitable POIs around (lat, lng).
 */
export function buildOverpassPoiQuery(
  centerLat: number,
  centerLng: number,
  radiusMeters: number,
): string {
  const safeRadius = Math.min(750, Math.max(100, Math.round(radiusMeters)));
  return `[out:json][timeout:10];
(
  nwr["historic"](around:${safeRadius},${centerLat},${centerLng});
  nwr["tourism"~"artwork|attraction|viewpoint|museum|monument"](around:${safeRadius},${centerLat},${centerLng});
  nwr["leisure"~"pavilion|bandstand|picnic_table|gazebo|park|garden|playground|sports_centre"]["name"](around:${safeRadius},${centerLat},${centerLng});
  nwr["amenity"~"fountain|clock|place_of_worship|community_centre|library|school|hospital"]["name"](around:${safeRadius},${centerLat},${centerLng});
  nwr["amenity"~"fountain|clock"](around:${safeRadius},${centerLat},${centerLng});
  nwr["railway"~"station|halt|subway_entrance"]["name"](around:${safeRadius},${centerLat},${centerLng});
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
  radiusMeters: number,
): ParsedPoiCandidate[] {
  const results: ParsedPoiCandidate[] = [];
  const seenCoords = new Set<string>();

  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) continue;

    const dist = distanceM(
      { latitude: centerLat, longitude: centerLng },
      { latitude: lat, longitude: lng },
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
  minSpacingM = 40,
): ParsedPoiCandidate[] {
  if (candidates.length <= count) return candidates.slice(0, count);

  const selected: ParsedPoiCandidate[] = [];
  for (const cand of candidates) {
    if (selected.length >= count) break;
    const tooClose = selected.some(
      (s) =>
        distanceM(
          { latitude: s.latitude, longitude: s.longitude },
          { latitude: cand.latitude, longitude: cand.longitude },
        ) < minSpacingM,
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
 * Queries real nearby OSM places/landmarks via Photon (komoot.io) when Overpass
 * is at capacity or lacks POIs in residential neighborhoods.
 */
export async function fetchPhotonRealPlaces(params: {
  centerLat: number;
  centerLng: number;
  radiusM: number;
}): Promise<ParsedPoiCandidate[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const radiusKm = Math.max(0.2, Math.min(2.0, params.radiusM / 1000));
    const url =
      `https://photon.komoot.io/reverse?lat=${params.centerLat}&lon=${params.centerLng}` +
      `&radius=${radiusKm.toFixed(2)}&limit=25`;
    const res = await fetch(url, { signal: controller.signal, headers: GEO_FETCH_HEADERS });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      features?: {
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          osm_type?: string;
          osm_key?: string;
          osm_value?: string;
          name?: string;
          street?: string;
          type?: string;
        };
      }[];
    };
    const namedSpots: ParsedPoiCandidate[] = [];
    const streets: ParsedPoiCandidate[] = [];
    const seen = new Set<string>();
    for (const f of json.features || []) {
      const coords = f.geometry?.coordinates;
      const p = f.properties || {};
      if (!coords || coords.length < 2) continue;
      if (p.type === 'other' || (p.osm_key === 'place' && p.osm_value === 'postcode')) continue;
      const lng = coords[0];
      const lat = coords[1];
      const dist = distanceM(
        { latitude: params.centerLat, longitude: params.centerLng },
        { latitude: lat, longitude: lng },
      );
      if (dist > params.radiusM) continue;
      const title = p.name || p.street;
      if (!title) continue;
      const gridKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (seen.has(gridKey)) continue;
      seen.add(gridKey);
      const cand: ParsedPoiCandidate = {
        id: `photon-${p.osm_type || 'N'}-${p.osm_id || namedSpots.length + streets.length}`,
        title,
        category: p.osm_key === 'leisure' ? 'leisure' : 'tourism',
        latitude: lat,
        longitude: lng,
        distanceFromCenterM: Math.round(dist),
      };
      // Prefer real named buildings/parks/amenities over bare street segments
      if (p.type !== 'street' && p.osm_key !== 'highway') {
        namedSpots.push(cand);
      } else {
        streets.push(cand);
      }
    }
    return [...namedSpots, ...streets];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Optionally resolves real street-level imagery via Google Street View or Mapillary
 * when EXPO_PUBLIC_GOOGLE_MAPS_API_KEY or EXPO_PUBLIC_MAPILLARY_TOKEN is set.
 */
async function resolveStreetLevelPhoto(
  lat: number,
  lng: number,
  heading: number,
): Promise<string | null> {
  const gKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (gKey) {
    try {
      const metaRes = await fetch(
        `https://maps.googleapis.com/maps/api/streetview/metadata?location=${lat},${lng}&radius=80&key=${encodeURIComponent(gKey)}`,
      );
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { status?: string };
        if (meta.status === 'OK') {
          return `https://maps.googleapis.com/maps/api/streetview?size=800x800&location=${lat},${lng}&heading=${Math.round(heading)}&fov=85&key=${encodeURIComponent(gKey)}`;
        }
      }
    } catch {
      // ignore
    }
  }

  const mToken = process.env.EXPO_PUBLIC_MAPILLARY_TOKEN;
  if (mToken) {
    try {
      const delta = 0.0012;
      const bbox = `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`;
      const mRes = await fetch(
        `https://graph.mapillary.com/images?access_token=${encodeURIComponent(mToken)}&fields=id,thumb_1024_url,compass_angle&bbox=${bbox}&limit=5`,
      );
      if (mRes.ok) {
        const mj = (await mRes.json()) as { data?: { thumb_1024_url?: string }[] };
        const img = mj.data?.find((d) => Boolean(d.thumb_1024_url))?.thumb_1024_url;
        if (img) return img;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

/**
 * Resolves a real photograph for an OSM POI strictly from verified outdoor sources
 * (no fake stock photo substitution). Returns null if none is publicly available.
 */
export async function resolveVerifiedPoiPhotoUrl(
  poi: ParsedPoiCandidate,
  heading = 0,
): Promise<string | null> {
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
          `https://${encodeURIComponent(lang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`,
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
      // ignore
    }
  }

  const streetUrl = await resolveStreetLevelPhoto(poi.latitude, poi.longitude, heading);
  if (streetUrl) return streetUrl;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const geoUrl =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggscoord=${poi.latitude}|${poi.longitude}&ggsradius=50&ggsnamespace=6&ggslimit=5` +
      `&prop=imageinfo&iiprop=url&iiurlwidth=800&format=json&origin=*`;
    const res = await fetch(geoUrl, { signal: controller.signal, headers: GEO_FETCH_HEADERS });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            { title?: string; imageinfo?: { thumburl?: string; url?: string }[] }
          >;
        };
      };
      const titleTokens = poi.title
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(
          (w) => w.length >= 4 && !['landmark', 'point', 'road', 'street', 'marg'].includes(w),
        );
      const pages = Object.values(json.query?.pages || {});
      for (const page of pages) {
        const imgTitle = (page.title || '').toLowerCase();
        if (titleTokens.length > 0 && !titleTokens.some((tok) => imgTitle.includes(tok))) {
          continue;
        }
        const imgUrl = page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url;
        if (imgUrl && imgUrl.startsWith('https://') && /\.(jpe?g|png|webp)(\?|$)/i.test(imgUrl)) {
          return imgUrl;
        }
      }
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Legacy helper kept for compatibility — delegates to verified photo resolution
 * with category fallback only for callers explicitly requesting stock fallback.
 */
export async function resolvePoiPhotoUrl(poi: ParsedPoiCandidate): Promise<string> {
  const real = await resolveVerifiedPoiPhotoUrl(poi);
  return real ?? NO_PUBLIC_PHOTO_SENTINEL;
}

/**
 * Queries Wikipedia & Wikimedia Commons Geosearch directly for geotagged landmarks
 * and verified real photographs strictly inside the arena geofence (`radiusM`).
 */
export async function fetchWikimediaGeoPois(params: {
  centerLat: number;
  centerLng: number;
  radiusM: number;
}): Promise<(ParsedPoiCandidate & { photoUrl: string })[]> {
  const safeRadius = Math.min(10000, Math.max(150, Math.round(params.radiusM)));
  const wpFound: (ParsedPoiCandidate & { photoUrl: string })[] = [];
  const commonsFound: (ParsedPoiCandidate & { photoUrl: string })[] = [];

  const isUsefulTitleAndImage = (title: string, url: string) => {
    const t = title.toLowerCase();
    if (
      /(logo|icon|emblem|flag|seal|map|diagram|coat_of_arms|food|dish|meal|recipe|dessert|sweet|snack|puri|dabeli|laadu|laddu|bhog|kadubu|holige|selfie|portrait|receipt|menu|flower|fistula)/.test(
        t,
      )
    ) {
      return false;
    }
    return url.startsWith('https://') && /\.(jpe?g|png|webp)(\?|$)/i.test(url);
  };

  // Skip imprecise rounded city/district centroid coordinates (< 4 decimal precision on both lat & lon)
  const hasPinpointCoords = (lat: number, lon: number) => {
    const latRound3 = Math.abs(lat * 1000 - Math.round(lat * 1000)) < 1e-6;
    const lonRound3 = Math.abs(lon * 1000 - Math.round(lon * 1000)) < 1e-6;
    return !(latRound3 && lonRound3);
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
              coordinates?: { lat: number; lon: number }[];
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
          { latitude: coord.lat, longitude: coord.lon },
        );
        if (dist > params.radiusM) continue;
        wpFound.push({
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
              coordinates?: { lat: number; lon: number }[];
              imageinfo?: { thumburl?: string; url?: string }[];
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
        if (!hasPinpointCoords(coord.lat, coord.lon)) continue;
        const dist = distanceM(
          { latitude: params.centerLat, longitude: params.centerLng },
          { latitude: coord.lat, longitude: coord.lon },
        );
        if (dist > params.radiusM) continue;
        commonsFound.push({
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
  return [...wpFound, ...commonsFound];
}

async function fetchOverpassElementsWithFallback(query: string): Promise<OverpassElement[]> {
  const tryEndpoint = async (endpoint: string): Promise<OverpassElement[]> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);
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
 * Fetches real nearby OSM places (Overpass + Photon) and verified Wikimedia/Street-Level
 * photos strictly inside the geofence. Never fabricates fake stock Unsplash landmarks
 * when a spot lacks a public street photograph — marks it as `NO_PUBLIC_PHOTO_SENTINEL`.
 */
export async function fetchMapPoiRounds(params: {
  centerLat: number;
  centerLng: number;
  radiusM: number;
  totalRounds: number;
  roundDurationSec: number;
}): Promise<LivePinpointRound[]> {
  const query = buildOverpassPoiQuery(params.centerLat, params.centerLng, params.radiusM);

  const [overpassElements, wikiCandidates, photonCandidates] = await Promise.all([
    fetchOverpassElementsWithFallback(query).catch(() => [] as OverpassElement[]),
    fetchWikimediaGeoPois({
      centerLat: params.centerLat,
      centerLng: params.centerLng,
      radiusM: params.radiusM,
    }).catch(() => []),
    fetchPhotonRealPlaces({
      centerLat: params.centerLat,
      centerLng: params.centerLng,
      radiusM: params.radiusM,
    }).catch(() => []),
  ]);

  const parsedOsm = parseOverpassPoiElements(
    overpassElements,
    params.centerLat,
    params.centerLng,
    params.radiusM,
  );
  const namedOsm = parsedOsm.filter((p) => Boolean(p.tags?.name));
  const genericOsm = parsedOsm.filter((p) => !p.tags?.name);
  const wpWiki = wikiCandidates.filter((c) => c.id.startsWith('wp-'));
  const commonsWiki = wikiCandidates.filter((c) => !c.id.startsWith('wp-'));

  // Rank curated Wikipedia landmarks & named OSM landmarks first, then Photon OSM spots, then Commons files
  const combinedCandidates: (ParsedPoiCandidate & { photoUrl?: string })[] = [
    ...wpWiki,
    ...namedOsm,
    ...photonCandidates,
    ...genericOsm,
    ...commonsWiki,
  ];

  const picked = selectSpacedPois(combinedCandidates, params.totalRounds) as (ParsedPoiCandidate & {
    photoUrl?: string;
  })[];

  if (picked.length > 0) {
    const resolvedUrls = await Promise.all(
      picked.map((poi, idx) =>
        poi.photoUrl
          ? Promise.resolve(poi.photoUrl)
          : resolveVerifiedPoiPhotoUrl(poi, (idx * 90 + 30) % 360),
      ),
    );
    const rounds: LivePinpointRound[] = picked.map((poi, idx) => {
      const realUrl = resolvedUrls[idx];
      return {
        id: poi.id,
        roundNumber: idx + 1,
        title: poi.title,
        targetPhotoUrl: realUrl || NO_PUBLIC_PHOTO_SENTINEL,
        hasRealPhoto: Boolean(realUrl),
        latitude: poi.latitude,
        longitude: poi.longitude,
        heading: (idx * 90 + 30) % 360,
        durationSec: params.roundDurationSec,
      };
    });
    if (rounds.length >= params.totalRounds) {
      return rounds.slice(0, params.totalRounds);
    }
    const padding = buildPinpointRoundsFromParams({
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
    for (let i = rounds.length; i < params.totalRounds; i++) {
      const p = padding[i] || padding[0];
      rounds.push({
        ...p,
        roundNumber: i + 1,
        targetPhotoUrl: NO_PUBLIC_PHOTO_SENTINEL,
        hasRealPhoto: false,
      });
    }
    return rounds;
  }

  // Last-resort offline geometry (still flagged honestly as map pin without fake photo)
  return buildPinpointRoundsFromParams({
    centerLat: params.centerLat,
    centerLng: params.centerLng,
    radiusM: params.radiusM,
    modeParams: {
      pinpoint: {
        total_rounds: params.totalRounds,
        round_duration_s: params.roundDurationSec,
      },
    },
  }).map((r) => ({
    ...r,
    targetPhotoUrl: NO_PUBLIC_PHOTO_SENTINEL,
    hasRealPhoto: false,
  }));
}
