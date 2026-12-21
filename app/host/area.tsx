import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Modal,
  ScrollView,
  Switch,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map as MapLibreMap,
  Marker,
  type CameraRef,
  type MapRef,
} from '../../src/lib/map';
import {
  buildingFootprintCorners,
  buildingFootprintRing,
  circleRing,
  distanceM,
  extractBuildingSelection,
  polygonFeatureFromRing,
} from '../../src/lib/geo';
import { FloorElevatorRail, Indoor3dBuildingsLayer } from '../../src/components/map';
import {
  BAROMETER_STANDARD_PRESSURE_HPA,
  formatFloorLabel,
  formatFloorLongLabel,
  normalizeFloorBounds,
} from '../../src/lib/barometerCore';
import { useBarometerFloor } from '../../src/lib/useBarometerFloor';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Text } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { TacticalRangeSelector } from '../../src/ui/TacticalRangeSelector';
import { useHostStore } from '../../src/stores/hostStore';
import {
  getIndoorBuildingFallbackMode,
  isModeCompatibleWithIndoorBuilding,
} from '../../src/lib/areaCompatibility';
import { getModeModule } from '../../src/modes/registry';
import { triggerHaptic } from '../../src/motion/haptics';
import {
  listSavedArenasFromServer,
  saveArenaToServer,
  deleteSavedArenaFromServer,
  type SavedArena,
} from '../../src/lib/publicDiscovery';
import {
  getInstantLocation,
  getFastestGpsCoords,
  updateCachedLocation,
  startLocationPrewarm,
} from '../../src/lib/locationCache';

const DAY_MAP_STYLE =
  process.env.EXPO_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
const DARK_MAP_STYLE =
  process.env.EXPO_PUBLIC_MAP_DARK_STYLE_URL || 'https://tiles.openfreemap.org/styles/dark';

const SATELLITE_MAP_STYLE = {
  version: 8,
  sources: {
    sat: {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'sat-layer',
      type: 'raster',
      source: 'sat',
    },
  ],
};

const AREA_MAP_PADDING = { top: 275, bottom: 120, left: 24, right: 24 };

/**
 * Calculates optimal camera zoom level to fit a zone of radiusM within screen bounds.
 * Continuous logarithmic scaling ensures smooth, non-glitching transitions across 200m - 2000m.
 */
export function getZoomForRadius(radiusM: number): number {
  const safeR = Math.max(100, Math.min(2000, radiusM));
  const zoom = 14.6 - Math.log2(safeR / 300);
  return Math.round(zoom * 10) / 10;
}

export default function HostAreaScreen() {
  const { colors, spacing, radii, isDark } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const mapRef = useRef<MapRef>(null);
  const mapLoadedRef = useRef(false);
  const pendingCameraTargetRef = useRef<[number, number] | null>(null);

  const mode = useHostStore((s) => s.mode);
  const setMode = useHostStore((s) => s.setMode);
  const center = useHostStore((s) => s.center);
  const radius = useHostStore((s) => s.radius);
  const placements = useHostStore((s) => s.placements);
  const setCenter = useHostStore((s) => s.setCenter);
  const setRadius = useHostStore((s) => s.setRadius);
  const setModeParam = useHostStore((s) => s.setModeParam);
  const setPlacement = useHostStore((s) => s.setPlacement);
  const isPinpoint = mode === 'pinpoint';
  const [indoorModeNotice, setIndoorModeNotice] = useState<string>('');

  useEffect(() => {
    if (!isPinpoint) return;
    const clamped = Math.min(750, Math.max(150, radius));
    if (clamped !== radius) {
      setRadius(clamped);
    }
    setModeParam('pinpoint', 'radius_meters', clamped);
  }, [isPinpoint, radius, setRadius, setModeParam]);

  const [locating, setLocating] = useState(false);
  const [placementError, setPlacementError] = useState('');
  const [placementMode, setPlacementMode] = useState<'zone' | 'target' | 'jail'>('zone');
  const indoor3d = useHostStore((s) => s.indoor3d);
  const setIndoor3d = useHostStore((s) => s.setIndoor3d);
  const [mapLayerMode, setMapLayerMode] = useState<'vector' | 'satellite' | '3d'>(
    indoor3d.enabled ? '3d' : 'vector',
  );
  const [previewFloor, setPreviewFloor] = useState<number>(0);
  const [indoorZoomDelta, setIndoorZoomDelta] = useState<number>(0);
  const [paramsExpanded, setParamsExpanded] = useState<boolean>(false);
  const [buildingPickStatus, setBuildingPickStatus] = useState<string>(
    'Tap any 3D building on map to choose it',
  );

  const floorBounds = normalizeFloorBounds(indoor3d.minFloor, indoor3d.maxFloor);
  const baro = useBarometerFloor({
    enabled: mapLayerMode === '3d',
    currentFloor: previewFloor,
    minFloor: floorBounds.minFloor,
    maxFloor: floorBounds.maxFloor,
    floorHeightM: indoor3d.floorHeightM,
    initialTareHpa: indoor3d.tarePressureHpa,
  });

  useEffect(() => {
    if (baro.available && baro.calibrated && indoor3d.tarePressureHpa === null) {
      setIndoor3d({ tarePressureHpa: baro.tarePressureHpa });
    }
  }, [
    baro.available,
    baro.calibrated,
    baro.tarePressureHpa,
    indoor3d.tarePressureHpa,
    setIndoor3d,
  ]);

  const effectiveCameraPadding =
    mapLayerMode === '3d' ? { top: 20, bottom: 20, left: 16, right: 56 } : AREA_MAP_PADDING;
  const effectiveZoom =
    mapLayerMode === '3d'
      ? Math.max(15.0, Math.min(18.5, 16.4 + indoorZoomDelta))
      : getZoomForRadius(radius);
  const [savedArenas, setSavedArenas] = useState<SavedArena[]>([]);
  const [saveArenaModalOpen, setSaveArenaModalOpen] = useState(false);
  const [arenaNameInput, setArenaNameInput] = useState('');
  const [savingArena, setSavingArena] = useState(false);
  const [arenaFeedback, setArenaFeedback] = useState('');

  useEffect(() => {
    let active = true;
    const rafId = requestAnimationFrame(() => {
      void listSavedArenasFromServer().then((res) => {
        if (active && !res.error) {
          setSavedArenas(res.arenas);
        }
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
  }, []);

  const applyCameraCenter = useCallback(
    (coords: [number, number], animate = false) => {
      pendingCameraTargetRef.current = coords;
      const is3d = mapLayerMode === '3d';
      const currentRadius = useHostStore.getState().radius;
      const targetZoom = is3d ? 17.6 : getZoomForRadius(currentRadius);
      const targetPadding = is3d ? { top: 20, bottom: 20, left: 16, right: 56 } : AREA_MAP_PADDING;
      if (mapLoadedRef.current && cameraRef.current) {
        if (animate) {
          cameraRef.current.easeTo({
            center: coords,
            zoom: targetZoom,
            pitch: is3d ? 54 : 0,
            duration: 400,
            padding: targetPadding,
          });
        } else {
          cameraRef.current.jumpTo({
            center: coords,
            zoom: targetZoom,
            pitch: is3d ? 54 : 0,
            padding: targetPadding,
          });
        }
      }
    },
    [mapLayerMode],
  );

  // Smooth, glitch-free camera zoom adjustment when radius changes (Outdoor mode only)
  const lastAnimatedRadiusRef = useRef(radius);
  const zoomDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (mapLayerMode === '3d') {
      lastAnimatedRadiusRef.current = radius;
      return;
    }
    if (lastAnimatedRadiusRef.current === radius) return;
    lastAnimatedRadiusRef.current = radius;

    if (zoomDebounceRef.current) {
      clearTimeout(zoomDebounceRef.current);
    }

    zoomDebounceRef.current = setTimeout(() => {
      if (!mapLoadedRef.current || !cameraRef.current) return;
      const targetZoom = getZoomForRadius(radius);
      const currentCenter = useHostStore.getState().center;
      cameraRef.current.easeTo({
        center: currentCenter,
        zoom: targetZoom,
        duration: 320,
        padding: AREA_MAP_PADDING,
        easing: 'ease',
      });
    }, 250);

    return () => {
      if (zoomDebounceRef.current) {
        clearTimeout(zoomDebounceRef.current);
      }
    };
  }, [radius, mapLayerMode]);

  // Mode placement requirements
  const needsTarget = mode === 'classic_chase';
  const needsJail = mode === 'jailbreak';

  // Automatically request foreground GPS and center map on mount
  useEffect(() => {
    let active = true;
    async function initLocation() {
      // Phase 1: 0ms instant placement from memory cache
      const instant = getInstantLocation();
      if (instant && active) {
        setCenter(instant, 'my_location');
        applyCameraCenter(instant, false);
      }

      try {
        const fastCoords = await getFastestGpsCoords();
        if (
          fastCoords &&
          active &&
          (!instant || instant[0] !== fastCoords[0] || instant[1] !== fastCoords[1])
        ) {
          setCenter(fastCoords, 'my_location');
          applyCameraCenter(fastCoords, false);
        }

        let perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted && perm.canAskAgain) {
          perm = await Location.requestForegroundPermissionsAsync();
        }

        if (perm.granted && active) {
          void startLocationPrewarm();

          // Background live GPS refinement
          const livePos = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
          ]);

          if (livePos?.coords && active) {
            const coords: [number, number] = [livePos.coords.longitude, livePos.coords.latitude];
            updateCachedLocation(coords);
            const currentCenter = useHostStore.getState().center;
            const dist = distanceM(
              { longitude: currentCenter[0], latitude: currentCenter[1] },
              { longitude: coords[0], latitude: coords[1] },
            );
            if (dist > 15) {
              setCenter(coords, 'my_location');
              applyCameraCenter(coords, true);
            }
          }
        }
      } catch {
        // Fallback to existing center
      }
    }
    void initLocation();
    return () => {
      active = false;
    };
  }, [setCenter, applyCameraCenter]);

  // Ensure default target or jail exists and stays inside the zone
  useEffect(() => {
    if (needsTarget && !placements.target) {
      const offsetLng = center[0] + 0.0018;
      const offsetLat = center[1] + 0.0018;
      setPlacement('target', [offsetLng, offsetLat]);
    }
    if (needsJail && !placements.jail) {
      const offsetLat = center[1] + 0.0018;
      setPlacement('jail', [center[0], offsetLat]);
    }
  }, [needsTarget, needsJail, center, placements.target, placements.jail, setPlacement]);

  // Handle map tap anywhere (snaps to real 3D building polygon when in Building / Multi-Floor mode)
  const handleMapPress = async (event: any) => {
    const coords = event?.nativeEvent?.lngLat;
    const tapPoint = event?.nativeEvent?.point as [number, number] | undefined;
    if (!coords || !Array.isArray(coords)) return;
    const [tapLng, tapLat] = coords as [number, number];

    if (mapLayerMode === '3d' && (placementMode === 'zone' || (!needsTarget && !needsJail))) {
      let picked = null;
      if (mapRef.current && tapPoint && Array.isArray(tapPoint) && tapPoint.length === 2) {
        try {
          let feats = await mapRef.current.queryRenderedFeatures(tapPoint, {
            layers: ['host-indoor-3d-shell'],
          });
          if (!feats || feats.length === 0) {
            const [px, py] = tapPoint;
            feats = await mapRef.current.queryRenderedFeatures(
              [
                [px - 26, py - 26],
                [px + 26, py + 26],
              ],
              { layers: ['host-indoor-3d-shell'] },
            );
          }
          picked = extractBuildingSelection(feats, { longitude: tapLng, latitude: tapLat });
        } catch {
          picked = null;
        }
      }

      if (picked) {
        setCenter(picked.center, 'custom');
        const nextRadius = isPinpoint
          ? Math.max(150, Math.min(750, picked.radiusM))
          : Math.max(80, picked.radiusM);
        setRadius(nextRadius);
        const autoMaxFloor = picked.estimatedMaxFloor ?? indoor3d.maxFloor;
        setIndoor3d({
          enabled: true,
          footprint: picked.ring,
          buildingName: picked.name,
          ...(picked.estimatedMaxFloor ? { maxFloor: picked.estimatedMaxFloor } : {}),
        });
        if (previewFloor > autoMaxFloor) {
          setPreviewFloor(autoMaxFloor);
        }
        setBuildingPickStatus(
          `${picked.name || 'Building Locked'} · Est. ${autoMaxFloor + 1}F (${picked.estimatedHeightM ? `${picked.estimatedHeightM}m` : `${picked.radiusM}m`})`,
        );
        cameraRef.current?.easeTo({
          center: picked.center,
          zoom: 18.2,
          pitch: 54,
          duration: 360,
          padding: effectiveCameraPadding,
        });
        setPlacementError('');
        triggerHaptic('tagConfirmed');
        return;
      }

      // No vector building feature at tap -> snap fallback diamond footprint around pin
      setCenter([tapLng, tapLat], 'custom');
      setIndoor3d({ enabled: true, footprint: null, buildingName: null });
      setBuildingPickStatus('Pinned area · Tap a 3D building to snap exact walls');
      cameraRef.current?.easeTo({
        center: [tapLng, tapLat],
        pitch: 54,
        duration: 300,
        padding: effectiveCameraPadding,
      });
      setPlacementError('');
      triggerHaptic('buttonTap');
      return;
    }

    // Case 1: Placing the Zone Center (User can tap ANYWHERE on the map!)
    if (placementMode === 'zone' || (!needsTarget && !needsJail)) {
      setCenter([tapLng, tapLat], 'custom');
      cameraRef.current?.easeTo({
        center: [tapLng, tapLat],
        duration: 300,
        padding: AREA_MAP_PADDING,
      });

      // If target or jail exists, check if it falls outside new radius and adjust if needed
      if (needsTarget && placements.target) {
        const d = distanceM(
          { longitude: tapLng, latitude: tapLat },
          { longitude: placements.target[0], latitude: placements.target[1] },
        );
        if (d > radius * 0.85) {
          // Keep target safely inside the new zone
          setPlacement('target', [tapLng + 0.0015, tapLat + 0.0015]);
        }
      }

      if (needsJail && placements.jail) {
        const d = distanceM(
          { longitude: tapLng, latitude: tapLat },
          { longitude: placements.jail[0], latitude: placements.jail[1] },
        );
        if (d > radius * 0.85) {
          setPlacement('jail', [tapLng, tapLat + 0.0015]);
        }
      }

      setPlacementError('');
      triggerHaptic('buttonTap');
      return;
    }

    // Case 2: Placing Target or Jail (must fall within active zone boundary)
    const distFromCenter = distanceM(
      { longitude: center[0], latitude: center[1] },
      { longitude: tapLng, latitude: tapLat },
    );

    if (distFromCenter > radius) {
      setPlacementError(
        placementMode === 'target'
          ? 'Extraction target must be inside the play area boundary.'
          : 'Jail facility must be inside the play area boundary.',
      );
      triggerHaptic('error');
      return;
    }

    setPlacementError('');
    triggerHaptic('tagConfirmed');

    if (placementMode === 'target') {
      setPlacement('target', [tapLng, tapLat]);
    } else if (placementMode === 'jail') {
      setPlacement('jail', [tapLng, tapLat]);
    }
  };

  // Google Maps-style Recenter GPS Action (Instantaneous 0ms snap)
  const handleRecenterGps = async () => {
    triggerHaptic('buttonTap');
    setPlacementError('');

    // Phase 1: 0ms INSTANT snap from memory or fastest cache
    const instant = getInstantLocation();
    let snapped = false;

    if (instant) {
      snapped = true;
      setCenter(instant, 'my_location');
      cameraRef.current?.easeTo({
        center: instant,
        zoom: getZoomForRadius(radius),
        duration: 250,
        padding: AREA_MAP_PADDING,
      });
      if (needsTarget) {
        setPlacement('target', [instant[0] + 0.0018, instant[1] + 0.0018]);
      }
      if (needsJail) {
        setPlacement('jail', [instant[0], instant[1] + 0.0018]);
      }
      triggerHaptic('tagConfirmed');
    }

    if (!snapped) {
      setLocating(true);
      const fastCoords = await getFastestGpsCoords();
      if (fastCoords) {
        snapped = true;
        setCenter(fastCoords, 'my_location');
        cameraRef.current?.easeTo({
          center: fastCoords,
          zoom: getZoomForRadius(radius),
          duration: 250,
          padding: AREA_MAP_PADDING,
        });
        if (needsTarget) {
          setPlacement('target', [fastCoords[0] + 0.0018, fastCoords[1] + 0.0018]);
        }
        if (needsJail) {
          setPlacement('jail', [fastCoords[0], fastCoords[1] + 0.0018]);
        }
        triggerHaptic('tagConfirmed');
      }
      setLocating(false);
    }

    // Phase 2: Silent background live GPS refinement (non-blocking, never locks UI)
    Location.getForegroundPermissionsAsync()
      .then(async (perm) => {
        if (!perm.granted && perm.canAskAgain) {
          perm = await Location.requestForegroundPermissionsAsync();
        }
        if (!perm.granted) {
          if (!snapped) {
            setPlacementError('Location permission required to recenter on GPS.');
            triggerHaptic('error');
          }
          return;
        }

        try {
          const livePos = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);

          if (livePos?.coords?.longitude && livePos?.coords?.latitude) {
            const coords: [number, number] = [livePos.coords.longitude, livePos.coords.latitude];
            updateCachedLocation(coords);

            // If no coordinate was known or distance drifted > 15m, smoothly ease camera
            const currentCenter = useHostStore.getState().center;
            const distDrift = distanceM(
              { longitude: currentCenter[0], latitude: currentCenter[1] },
              { longitude: coords[0], latitude: coords[1] },
            );

            if (!snapped || distDrift > 15) {
              setCenter(coords, 'my_location');
              const currentR = useHostStore.getState().radius;
              cameraRef.current?.easeTo({
                center: coords,
                zoom: getZoomForRadius(currentR),
                duration: 300,
                padding: AREA_MAP_PADDING,
              });
              if (needsTarget) {
                setPlacement('target', [coords[0] + 0.0018, coords[1] + 0.0018]);
              }
              if (needsJail) {
                setPlacement('jail', [coords[0], coords[1] + 0.0018]);
              }
            }
          }
        } catch (err: unknown) {
          if (!snapped) {
            setPlacementError(
              err instanceof Error ? err.message : 'Could not acquire GPS location.',
            );
            triggerHaptic('error');
          }
        }
      })
      .catch(() => {});
  };

  const switchAreaMode = useCallback(
    (nextMode: 'outdoor' | 'indoor') => {
      triggerHaptic('buttonTap');
      if (nextMode === 'indoor') {
        if (!isModeCompatibleWithIndoorBuilding(mode)) {
          const prevName = getModeModule(mode)?.name || mode;
          const fallback = getIndoorBuildingFallbackMode(mode);
          setMode(fallback);
          setIndoorModeNotice(
            `Switched ${prevName} → Tag Hunt (basic chase for closed building zones)`,
          );
        } else {
          setIndoorModeNotice('');
        }
        setMapLayerMode('3d');
        setIndoor3d({ enabled: true });
        if (cameraRef.current) {
          cameraRef.current.easeTo({
            center,
            zoom: 16.4,
            pitch: 48,
            padding: { top: 20, bottom: 20, left: 16, right: 56 },
            duration: 320,
          });
        }
      } else {
        setIndoorModeNotice('');
        setMapLayerMode((prev) => (prev === 'satellite' ? 'satellite' : 'vector'));
        setIndoor3d({ enabled: false });
        if (cameraRef.current) {
          cameraRef.current.easeTo({
            center,
            zoom: getZoomForRadius(radius),
            pitch: 0,
            duration: 320,
          });
        }
      }
    },
    [center, mode, radius, setIndoor3d, setMode],
  );

  const isIndoorMode = mapLayerMode === '3d';
  const buildingHalfDiagM = Math.min(110, Math.max(55, Math.round(radius * 0.14)));
  const buildingCorners = buildingFootprintCorners(
    { longitude: center[0], latitude: center[1] },
    buildingHalfDiagM,
  );

  const mapElement = (
    <MapLibreMap
      ref={mapRef}
      attribution={false}
      compass={false}
      logo={false}
      mapStyle={
        mapLayerMode === 'satellite'
          ? (SATELLITE_MAP_STYLE as any)
          : isDark || isIndoorMode
            ? DARK_MAP_STYLE
            : DAY_MAP_STYLE
      }
      onDidFinishLoadingStyle={() => {
        mapLoadedRef.current = true;
        if (pendingCameraTargetRef.current && cameraRef.current) {
          cameraRef.current.jumpTo({
            center: pendingCameraTargetRef.current,
            zoom: effectiveZoom,
            pitch: isIndoorMode ? 48 : 0,
            padding: effectiveCameraPadding,
          });
          pendingCameraTargetRef.current = null;
        }
      }}
      onPress={(e) => {
        void handleMapPress(e);
      }}
      style={StyleSheet.absoluteFill}
    >
      <Camera
        ref={cameraRef}
        initialViewState={{
          center,
          zoom: effectiveZoom,
          pitch: isIndoorMode ? 48 : 0,
          padding: effectiveCameraPadding,
        }}
      />

      {isIndoorMode && (
        <Indoor3dBuildingsLayer
          idPrefix="host-indoor-3d"
          isDark={true}
          currentFloor={previewFloor}
          floorHeightM={indoor3d.floorHeightM}
          maxFloor={floorBounds.maxFloor}
          selectedFootprint={indoor3d.footprint}
        />
      )}

      {/* Boundary Area Ring (Selected Building Polygon OR Fallback Square in 3D, Circle in Outdoor) */}
      <GeoJSONSource
        id="play-area"
        data={
          isIndoorMode
            ? indoor3d.footprint && indoor3d.footprint.length >= 3
              ? polygonFeatureFromRing(indoor3d.footprint)
              : buildingFootprintRing(
                  { longitude: center[0], latitude: center[1] },
                  buildingHalfDiagM,
                )
            : circleRing({ longitude: center[0], latitude: center[1] }, radius)
        }
      >
        <Layer
          id="play-area-fill"
          type="fill"
          paint={{
            'fill-color': isIndoorMode ? '#8B5CF6' : colors.accent,
            'fill-opacity': isIndoorMode ? 0.14 : 0.08,
          }}
        />
        <Layer
          id="play-area-outline"
          type="line"
          paint={{
            'line-color': isIndoorMode
              ? indoor3d.footprint
                ? '#D9F94F'
                : '#A78BFA'
              : colors.accent,
            'line-width': isIndoorMode ? 3 : 2.5,
            ...(isIndoorMode ? {} : { 'line-dasharray': [2, 2] }),
          }}
        />
      </GeoJSONSource>

      {/* Building Corner Handles in Multi-Floor Mode (shown on fallback box before building snap) */}
      {isIndoorMode && !indoor3d.footprint && (
        <GeoJSONSource
          id="building-corners"
          data={{
            type: 'FeatureCollection',
            features: buildingCorners.map((coords, idx) => ({
              type: 'Feature',
              properties: { idx },
              geometry: { type: 'Point', coordinates: coords },
            })),
          }}
        >
          <Layer
            id="building-corners-glow"
            type="circle"
            paint={{
              'circle-radius': 8,
              'circle-color': '#A78BFA',
              'circle-opacity': 0.35,
            }}
          />
          <Layer
            id="building-corners-dot"
            type="circle"
            paint={{
              'circle-radius': 4.5,
              'circle-color': '#FFFFFF',
              'circle-stroke-width': 2,
              'circle-stroke-color': '#8B5CF6',
            }}
          />
        </GeoJSONSource>
      )}

      {/* Center Operative Marker ("YOU (G Floor)" badge in Indoor 3D) */}
      {isIndoorMode ? (
        <Marker id="indoor-you-pin" lngLat={center}>
          <View style={styles.indoorYouMarkerWrap}>
            <View style={[styles.indoorYouDot, { borderColor: '#FFFFFF' }]}>
              <Ionicons name="person" size={13} color="#0E0D15" />
            </View>
            <View style={styles.indoorYouPill}>
              <Text variant="caption" weight="bold" style={{ color: '#FFFFFF', fontSize: 10 }}>
                YOU
              </Text>
              <Text variant="caption" style={{ color: '#D9F94F', fontSize: 9, fontWeight: '800' }}>
                ({formatFloorLongLabel(previewFloor)})
              </Text>
            </View>
          </View>
        </Marker>
      ) : (
        <GeoJSONSource
          id="center-marker"
          data={{
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'Point', coordinates: center },
              },
            ],
          }}
        >
          <Layer
            id="center-marker-halo"
            type="circle"
            paint={{
              'circle-radius': 16,
              'circle-color': colors.primary,
              'circle-opacity': 0.25,
            }}
          />
          <Layer
            id="center-marker-point"
            type="circle"
            paint={{
              'circle-radius': 8,
              'circle-color': colors.primary,
              'circle-stroke-width': 3,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
        </GeoJSONSource>
      )}

      {/* Extraction Target Pin (Classic Chase) */}
      {needsTarget && placements.target && (
        <GeoJSONSource
          id="target-marker"
          data={{
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'Point', coordinates: placements.target },
              },
            ],
          }}
        >
          <Layer
            id="target-marker-halo"
            type="circle"
            paint={{
              'circle-radius': 18,
              'circle-color': colors.radarScan,
              'circle-opacity': 0.3,
            }}
          />
          <Layer
            id="target-marker-point"
            type="circle"
            paint={{
              'circle-radius': 9,
              'circle-color': colors.radarScan,
              'circle-stroke-width': 3,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
        </GeoJSONSource>
      )}

      {/* Jail Location Pin (Jailbreak) */}
      {needsJail && placements.jail && (
        <GeoJSONSource
          id="jail-marker"
          data={{
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'Point', coordinates: placements.jail },
              },
            ],
          }}
        >
          <Layer
            id="jail-marker-halo"
            type="circle"
            paint={{
              'circle-radius': 18,
              'circle-color': colors.warning,
              'circle-opacity': 0.3,
            }}
          />
          <Layer
            id="jail-marker-point"
            type="circle"
            paint={{
              'circle-radius': 9,
              'circle-color': colors.warning,
              'circle-stroke-width': 3,
              'circle-stroke-color': '#FFFFFF',
            }}
          />
        </GeoJSONSource>
      )}
    </MapLibreMap>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {isIndoorMode ? (
        <View style={[styles.indoorScreen, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
          {/* Header */}
          <View style={[styles.indoorHeader, { paddingHorizontal: spacing.md }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => router.back()}
              style={[styles.iconButton, { backgroundColor: colors.surfaceElevated }]}
            >
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </Pressable>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text
                variant="caption"
                numberOfLines={1}
                style={{
                  color: colors.accent,
                  fontWeight: '800',
                  letterSpacing: 0.8,
                  fontSize: 10,
                }}
              >
                HOST WIZARD · STEP 4 OF 5
              </Text>
              <Text variant="title" numberOfLines={1} style={{ color: colors.text, fontSize: 16 }}>
                Select Tactical Area
              </Text>
            </View>
            <View
              style={[
                styles.indoorStatusBadge,
                {
                  backgroundColor: `${colors.surfaceElevated}`,
                  borderColor: colors.accent,
                },
              ]}
            >
              <Text
                variant="caption"
                style={{ color: colors.text, fontWeight: '800', fontSize: 10 }}
              >
                INDOOR / 3D
              </Text>
              <View style={[styles.liveDot, { backgroundColor: '#22D3EE' }]} />
            </View>
          </View>

          {/* Segmented Mode Switch: Outdoor Radius | Building / Multi-Floor */}
          <View
            style={[
              styles.segmentedTrack,
              {
                marginHorizontal: spacing.md,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderDark,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Outdoor Radius Mode"
              onPress={() => switchAreaMode('outdoor')}
              style={styles.segmentedTab}
            >
              <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '700' }}>
                Outdoor Radius
              </Text>
            </Pressable>
            <View
              style={[
                styles.segmentedTab,
                styles.segmentedTabActive,
                { backgroundColor: colors.accent },
              ]}
            >
              <Text variant="caption" style={{ color: '#0E0D15', fontWeight: '900' }}>
                Building / Multi-Floor
              </Text>
            </View>
          </View>

          {/* Spacious Map-First Interactive 3D Viewport (~70% screen height) */}
          <View style={styles.indoorBodyWrap}>
            <View
              style={[
                styles.indoorMapFrameFlex,
                { borderColor: colors.borderDark, backgroundColor: '#11101A' },
              ]}
            >
              {mapElement}

              {/* Top-Left Building Selector Instruction / Selection Pill */}
              <View
                style={[
                  styles.buildingStatusBanner,
                  {
                    backgroundColor: indoor3d.footprint
                      ? 'rgba(17, 16, 26, 0.94)'
                      : 'rgba(17, 16, 26, 0.88)',
                    borderColor: indoor3d.footprint ? '#D9F94F' : colors.borderDark,
                  },
                ]}
              >
                <Ionicons
                  name={indoor3d.footprint ? 'business' : 'hand-left-outline'}
                  size={14}
                  color={indoor3d.footprint ? '#D9F94F' : colors.accent}
                />
                <Text
                  variant="caption"
                  numberOfLines={1}
                  style={{
                    color: indoor3d.footprint ? '#FFFFFF' : colors.text,
                    fontWeight: '700',
                    fontSize: 11,
                    flexShrink: 1,
                  }}
                >
                  {buildingPickStatus}
                </Text>
                {indoor3d.footprint && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear selected building"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setIndoor3d({ footprint: null, buildingName: null });
                      setBuildingPickStatus('Tap any 3D building on map to choose it');
                    }}
                    hitSlop={8}
                    style={{ paddingLeft: 4 }}
                  >
                    <Ionicons name="close-circle" size={15} color={colors.textMuted} />
                  </Pressable>
                )}
              </View>

              {/* Right-Side Stacked Floor Elevator Rail */}
              <View style={styles.indoorMapRightRail}>
                <FloorElevatorRail
                  minFloor={floorBounds.minFloor}
                  maxFloor={floorBounds.maxFloor}
                  currentFloor={previewFloor}
                  onSelectFloor={setPreviewFloor}
                  barometerActive={baro.available && baro.calibrated}
                  onTarePress={() => {
                    const p0 = baro.tareGroundNow();
                    setPreviewFloor(0);
                    setIndoor3d({ tarePressureHpa: p0 });
                  }}
                />
              </View>

              {/* Bottom-Right Compact Zoom + RE-CENTER Row */}
              <View style={styles.indoorBottomControls}>
                <View
                  style={[
                    styles.miniZoomRow,
                    { backgroundColor: 'rgba(17, 16, 26, 0.92)', borderColor: colors.borderDark },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Zoom in 3D building"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setIndoorZoomDelta((d) => {
                        const next = Math.min(1.5, Number((d + 0.4).toFixed(1)));
                        cameraRef.current?.easeTo({
                          center,
                          zoom: Math.min(18.5, 16.4 + next),
                          duration: 200,
                        });
                        return next;
                      });
                    }}
                    style={styles.miniZoomRowBtn}
                  >
                    <Ionicons name="add" size={15} color={colors.text} />
                  </Pressable>
                  <View style={{ width: 1, height: '100%', backgroundColor: colors.borderDark }} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Zoom out 3D building"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setIndoorZoomDelta((d) => {
                        const next = Math.max(-1.4, Number((d - 0.4).toFixed(1)));
                        cameraRef.current?.easeTo({
                          center,
                          zoom: Math.max(15.0, 16.4 + next),
                          duration: 200,
                        });
                        return next;
                      });
                    }}
                    style={styles.miniZoomRowBtn}
                  >
                    <Ionicons name="remove" size={15} color={colors.text} />
                  </Pressable>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Recenter 3D building on my GPS location"
                  onPress={() => void handleRecenterGps()}
                  style={[
                    styles.indoorRecenterPill,
                    { backgroundColor: 'rgba(17, 16, 26, 0.92)', borderColor: colors.borderDark },
                  ]}
                >
                  {locating ? (
                    <ActivityIndicator size="small" color={colors.text} />
                  ) : (
                    <Ionicons name="locate-outline" size={14} color={colors.text} />
                  )}
                  <Text
                    variant="caption"
                    style={{ color: colors.text, fontWeight: '800', fontSize: 10 }}
                  >
                    RE-CENTER
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Auto-switched Mode Notice Banner (closed multi-floor arenas allow basic chase) */}
            {indoorModeNotice !== '' && (
              <View
                style={[
                  styles.indoorNoticeBanner,
                  { backgroundColor: `${colors.accent}18`, borderColor: colors.accent },
                ]}
              >
                <Ionicons name="information-circle-outline" size={14} color={colors.accent} />
                <Text
                  variant="caption"
                  numberOfLines={2}
                  style={{ color: colors.text, fontSize: 11, fontWeight: '600', flex: 1 }}
                >
                  {indoorModeNotice}
                </Text>
                <Pressable onPress={() => setIndoorModeNotice('')} hitSlop={8}>
                  <Ionicons name="close" size={14} color={colors.textMuted} />
                </Pressable>
              </View>
            )}

            {/* Collapsible Vertical Parameters Summary Strip OR Expanded Sheet */}
            {!paramsExpanded ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Expand vertical and indoor parameters"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  setParamsExpanded(true);
                }}
                style={[
                  styles.collapsedParamsBar,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderDark,
                  },
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text
                    variant="caption"
                    style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}
                  >
                    INDOOR SETTINGS · {mode === 'classic_chase' ? 'CLASSIC CHASE' : 'TAG HUNT'}
                  </Text>
                  <Text
                    variant="caption"
                    numberOfLines={1}
                    style={{ color: colors.text, fontWeight: '600', fontSize: 11.5, marginTop: 1 }}
                  >
                    {formatFloorLabel(floorBounds.minFloor)}–
                    {formatFloorLabel(floorBounds.maxFloor)} ({floorBounds.levelsCount}L) ·{' '}
                    {indoor3d.floorHeightM.toFixed(1)}m ·{' '}
                    {indoor3d.sameFloorLock ? 'Lock ON' : 'Lock OFF'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.expandBtnPill,
                    { backgroundColor: colors.surfaceElevated, borderColor: colors.accent },
                  ]}
                >
                  <Text
                    variant="caption"
                    style={{ color: colors.accent, fontWeight: '800', fontSize: 10.5 }}
                  >
                    PARAMETERS
                  </Text>
                  <Ionicons name="chevron-up" size={13} color={colors.accent} />
                </View>
              </Pressable>
            ) : (
              <Card
                variant="elevated"
                style={[
                  styles.verticalParamsCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.borderDark,
                    borderRadius: radii.card,
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 4,
                  }}
                >
                  <Text
                    variant="label"
                    style={{ color: colors.accent, letterSpacing: 0.8, fontSize: 10 }}
                  >
                    VERTICAL & INDOOR PARAMETERS
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Collapse parameters"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setParamsExpanded(false);
                    }}
                    style={[
                      styles.expandBtnPill,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.borderDark },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{ color: colors.text, fontWeight: '800', fontSize: 10 }}
                    >
                      DONE
                    </Text>
                    <Ionicons name="chevron-down" size={13} color={colors.text} />
                  </Pressable>
                </View>

                {/* Row 0: Closed-Area Basic Chase Mode */}
                <View style={[styles.paramRow, { borderBottomColor: colors.borderDark }]}>
                  <Text
                    variant="body"
                    style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}
                  >
                    Indoor Mode
                  </Text>
                  <View style={styles.paramRightGroup}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setMode('tag_hunt');
                        setIndoorModeNotice('');
                      }}
                      style={[
                        styles.paramChip,
                        {
                          borderColor: mode === 'tag_hunt' ? colors.accent : colors.borderDark,
                          backgroundColor:
                            mode === 'tag_hunt' ? `${colors.accent}22` : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{
                          color: mode === 'tag_hunt' ? colors.accent : colors.textMuted,
                          fontWeight: '800',
                          fontSize: 10,
                        }}
                      >
                        TAG HUNT
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setMode('classic_chase');
                        setPlacement('target', center);
                        setIndoorModeNotice('');
                      }}
                      style={[
                        styles.paramChip,
                        {
                          borderColor: mode === 'classic_chase' ? colors.accent : colors.borderDark,
                          backgroundColor:
                            mode === 'classic_chase'
                              ? `${colors.accent}22`
                              : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{
                          color: mode === 'classic_chase' ? colors.accent : colors.textMuted,
                          fontWeight: '800',
                          fontSize: 10,
                        }}
                      >
                        CLASSIC CHASE
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Row 1: Floor Range */}
                <View style={[styles.paramRow, { borderBottomColor: colors.borderDark }]}>
                  <Text
                    variant="body"
                    style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}
                  >
                    Floor Range
                  </Text>
                  <View style={styles.paramRightGroup}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Toggle Basement B1"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        const nextMin = indoor3d.minFloor === -1 ? 0 : -1;
                        setIndoor3d({ minFloor: nextMin });
                        if (previewFloor < nextMin) setPreviewFloor(nextMin);
                      }}
                      style={[
                        styles.paramChip,
                        {
                          borderColor: indoor3d.minFloor < 0 ? colors.accent : colors.borderDark,
                          backgroundColor:
                            indoor3d.minFloor < 0 ? `${colors.accent}22` : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{
                          color: indoor3d.minFloor < 0 ? colors.accent : colors.textMuted,
                          fontWeight: '800',
                          fontSize: 10,
                        }}
                      >
                        {indoor3d.minFloor < 0 ? 'B1 ON' : '+B1'}
                      </Text>
                    </Pressable>
                    <View
                      style={[
                        styles.paramSummaryPill,
                        { borderColor: colors.borderDark, backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{ color: colors.text, fontWeight: '700', fontSize: 10.5 }}
                      >
                        {formatFloorLabel(floorBounds.minFloor)}–
                        {formatFloorLabel(floorBounds.maxFloor)} · {floorBounds.levelsCount}L
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Adjust top floor"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        const nextMax = indoor3d.maxFloor >= 10 ? 2 : indoor3d.maxFloor + 1;
                        setIndoor3d({ maxFloor: nextMax });
                        if (previewFloor > nextMax) setPreviewFloor(nextMax);
                      }}
                      style={[
                        styles.paramChip,
                        { borderColor: colors.borderDark, backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Text
                        variant="caption"
                        style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}
                      >
                        +1F
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Row 2: Floor Height Calibration */}
                <View style={[styles.paramRow, { borderBottomColor: colors.borderDark }]}>
                  <Text
                    variant="body"
                    style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}
                  >
                    Floor Height
                  </Text>
                  <View style={styles.paramRightGroup}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Decrease story height"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setIndoor3d({
                          floorHeightM: Math.max(
                            2.4,
                            Number((indoor3d.floorHeightM - 0.1).toFixed(1)),
                          ),
                        });
                      }}
                      style={[
                        styles.stepperMini,
                        { borderColor: colors.borderDark, backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Text variant="caption" style={{ color: colors.text, fontWeight: '800' }}>
                        −
                      </Text>
                    </Pressable>
                    <Text
                      variant="mono"
                      style={{ color: colors.text, fontSize: 11.5, fontWeight: '700' }}
                    >
                      {indoor3d.floorHeightM.toFixed(1)}m / story
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Increase story height"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setIndoor3d({
                          floorHeightM: Math.min(
                            5.0,
                            Number((indoor3d.floorHeightM + 0.1).toFixed(1)),
                          ),
                        });
                      }}
                      style={[
                        styles.stepperMini,
                        { borderColor: colors.borderDark, backgroundColor: colors.surfaceElevated },
                      ]}
                    >
                      <Text variant="caption" style={{ color: colors.text, fontWeight: '800' }}>
                        +
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Row 3: Barometric Status */}
                <View style={[styles.paramRowColumn, { borderBottomColor: colors.borderDark }]}>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text
                      variant="body"
                      style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}
                    >
                      Barometric Status
                    </Text>
                    {baro.available && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          const p0 = baro.tareGroundNow();
                          setPreviewFloor(0);
                          setIndoor3d({ tarePressureHpa: p0 });
                        }}
                        style={[
                          styles.paramChip,
                          { borderColor: colors.success, backgroundColor: `${colors.success}18` },
                        ]}
                      >
                        <Text
                          variant="caption"
                          style={{ color: colors.success, fontWeight: '800', fontSize: 10 }}
                        >
                          TARE G
                        </Text>
                      </Pressable>
                    )}
                  </View>
                  <View
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}
                  >
                    <Ionicons
                      name={baro.available ? 'speedometer-outline' : 'swap-vertical-outline'}
                      size={13}
                      color={baro.available ? colors.success : colors.accent}
                    />
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      style={{
                        color: baro.available ? colors.success : colors.textMuted,
                        fontWeight: '700',
                        fontSize: 10.5,
                        flex: 1,
                      }}
                    >
                      {baro.available
                        ? `Barometer Tare (P0): ${(indoor3d.tarePressureHpa ?? baro.tarePressureHpa).toFixed(1)} hPa • Calibrated`
                        : `No Hardware Barometer • Manual Rail (${BAROMETER_STANDARD_PRESSURE_HPA.toFixed(1)} hPa)`}
                    </Text>
                  </View>
                </View>

                {/* Row 4: Same-Floor Tag Lock */}
                <View style={[styles.paramRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text
                      variant="body"
                      style={{ color: colors.text, fontSize: 12.5, fontWeight: '600' }}
                    >
                      Same-Floor Tag Lock
                    </Text>
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      style={{ color: colors.textMuted, fontSize: 10.5 }}
                    >
                      Indoor Capture Lock (blocks captures across floors)
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Same-Floor Tag Lock"
                    value={indoor3d.sameFloorLock}
                    onValueChange={(val) => {
                      triggerHaptic('buttonTap');
                      setIndoor3d({ sameFloorLock: val });
                    }}
                    trackColor={{ false: colors.surfaceElevated, true: '#D9F94F' }}
                    thumbColor={indoor3d.sameFloorLock ? '#0E0D15' : colors.textMuted}
                  />
                </View>
              </Card>
            )}
          </View>
        </View>
      ) : (
        <>
          {mapElement}

          {/* Top Floating Control Dock (Outdoor Mode) */}
          <View
            style={[
              styles.topControls,
              { top: Math.max(insets.top, 16) + 8, left: spacing.md, right: spacing.md },
            ]}
          >
            <Card
              variant="default"
              style={{ padding: spacing.md, borderRadius: radii.card, elevation: 8 }}
            >
              <View style={styles.topBarRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  onPress={() => router.back()}
                  style={[styles.iconButton, { backgroundColor: colors.surfaceElevated }]}
                >
                  <Ionicons name="arrow-back" size={18} color={colors.textMuted} />
                </Pressable>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text variant="label" style={{ color: colors.accent }}>
                    STEP 4 OF 5 · PLAY AREA
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle satellite map layer"
                  onPress={() => {
                    triggerHaptic('buttonTap');
                    setMapLayerMode((m) => (m === 'vector' ? 'satellite' : 'vector'));
                  }}
                  style={[
                    styles.mapModeToggle,
                    {
                      backgroundColor:
                        mapLayerMode === 'satellite'
                          ? `${colors.accent}25`
                          : colors.surfaceElevated,
                      borderColor: mapLayerMode === 'satellite' ? colors.accent : colors.borderDark,
                    },
                  ]}
                >
                  <Ionicons
                    name={mapLayerMode === 'satellite' ? 'earth' : 'layers-outline'}
                    size={14}
                    color={mapLayerMode === 'satellite' ? colors.accent : colors.textMuted}
                  />
                  <Text
                    variant="caption"
                    style={{
                      fontSize: 10,
                      fontWeight: '800',
                      color: mapLayerMode === 'satellite' ? colors.accent : colors.textMuted,
                    }}
                  >
                    {mapLayerMode === 'satellite' ? 'SAT' : 'MAP'}
                  </Text>
                </Pressable>
              </View>

              {/* Mode Switcher inside Outdoor Card so Multi-Floor is always 1 tap away */}
              <View
                style={[
                  styles.segmentedTrack,
                  {
                    marginTop: spacing.xs,
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.borderDark,
                  },
                ]}
              >
                <View
                  style={[
                    styles.segmentedTab,
                    styles.segmentedTabActive,
                    { backgroundColor: colors.primary },
                  ]}
                >
                  <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '900' }}>
                    Outdoor Radius
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Building / Multi-Floor Mode"
                  onPress={() => switchAreaMode('indoor')}
                  style={styles.segmentedTab}
                >
                  <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '700' }}>
                    Building / Multi-Floor
                  </Text>
                </Pressable>
              </View>

              {/* Mode Selector (When mode has secondary targets like classic chase or jailbreak) */}
              {(needsTarget || needsJail) && (
                <View style={[styles.placementToggleRow, { marginTop: spacing.sm }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setPlacementMode('zone');
                    }}
                    style={[
                      styles.placementToggleBtn,
                      placementMode === 'zone' && {
                        backgroundColor: colors.primary,
                        borderColor: colors.primary,
                      },
                    ]}
                  >
                    <Ionicons
                      name="navigate"
                      size={14}
                      color={placementMode === 'zone' ? colors.primaryText : colors.textMuted}
                    />
                    <Text
                      variant="caption"
                      style={{
                        fontWeight: '700',
                        marginLeft: 4,
                        color: placementMode === 'zone' ? colors.primaryText : colors.textMuted,
                      }}
                    >
                      MOVE ZONE
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setPlacementMode(needsTarget ? 'target' : 'jail');
                    }}
                    style={[
                      styles.placementToggleBtn,
                      placementMode !== 'zone' && {
                        backgroundColor: needsTarget ? colors.radarScan : colors.warning,
                        borderColor: needsTarget ? colors.radarScan : colors.warning,
                      },
                    ]}
                  >
                    <Ionicons
                      name={needsTarget ? 'flag' : 'shield'}
                      size={14}
                      color={placementMode !== 'zone' ? '#FFFFFF' : colors.textMuted}
                    />
                    <Text
                      variant="caption"
                      style={{
                        fontWeight: '700',
                        marginLeft: 4,
                        color: placementMode !== 'zone' ? '#FFFFFF' : colors.textMuted,
                      }}
                    >
                      {needsTarget ? 'PLACE TARGET' : 'PLACE JAIL'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Tactical Rangefinder Zone Selector (150-750m for Pinpoint, up to 2.0km otherwise) */}
              <TacticalRangeSelector
                radiusM={isPinpoint ? Math.min(750, Math.max(150, radius)) : radius}
                minRadiusM={isPinpoint ? 150 : 200}
                maxRadiusM={isPinpoint ? 750 : 2000}
                stepM={isPinpoint ? 50 : 100}
                onChange={(newRadius) => {
                  setRadius(newRadius);
                  if (isPinpoint) {
                    setModeParam('pinpoint', 'radius_meters', newRadius);
                  }
                }}
                style={{ marginTop: spacing.xs }}
              />

              {/* Saved Reusable Arenas Strip */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: spacing.xs }}
                contentContainerStyle={{ gap: 6, alignItems: 'center' }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Save current arena"
                  onPress={() => {
                    triggerHaptic('buttonTap');
                    setArenaNameInput('');
                    setArenaFeedback('');
                    setSaveArenaModalOpen(true);
                  }}
                  style={[
                    styles.arenaChip,
                    {
                      backgroundColor: `${colors.primary}20`,
                      borderColor: colors.primary,
                    },
                  ]}
                >
                  <Ionicons name="bookmark-outline" size={12} color={colors.primary} />
                  <Text
                    variant="caption"
                    style={{ color: colors.primary, fontSize: 10, fontWeight: '800' }}
                  >
                    SAVE ARENA
                  </Text>
                </Pressable>

                {savedArenas.map((arena) => (
                  <View
                    key={arena.id}
                    style={[
                      styles.arenaChip,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.borderDark,
                      },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Load saved arena ${arena.name}`}
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        const coords: [number, number] = [arena.longitude, arena.latitude];
                        setCenter(coords, 'custom');
                        const nextR = isPinpoint
                          ? Math.min(750, Math.max(150, arena.radius_m))
                          : arena.radius_m;
                        setRadius(nextR);
                        if (isPinpoint) {
                          setModeParam('pinpoint', 'radius_meters', nextR);
                        }
                        applyCameraCenter(coords, true);
                      }}
                    >
                      <Text
                        variant="caption"
                        style={{ color: colors.text, fontSize: 10, fontWeight: '700' }}
                      >
                        {arena.name} · {arena.radius_m}m
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete saved arena ${arena.name}`}
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        void deleteSavedArenaFromServer(arena.id).then((res) => {
                          if (res.ok) {
                            setSavedArenas((prev) => prev.filter((a) => a.id !== arena.id));
                          }
                        });
                      }}
                      hitSlop={6}
                    >
                      <Ionicons name="close-circle" size={13} color={colors.textMuted} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>

              {/* Placement Guide Message */}
              <View style={[styles.guideRow, { marginTop: spacing.sm }]}>
                <Ionicons
                  name={placementMode === 'zone' ? 'location-outline' : 'flag-outline'}
                  size={16}
                  color={placementMode === 'zone' ? colors.primary : colors.radarScan}
                />
                <Text variant="body" style={{ color: colors.textMuted, fontSize: 12, flex: 1 }}>
                  {placementMode === 'zone'
                    ? 'Tap anywhere on the map to place the zone center.'
                    : needsTarget
                      ? 'Tap inside the boundary ring to place the extraction target.'
                      : 'Tap inside the boundary ring to place the jail facility.'}
                </Text>
              </View>

              {placementError !== '' && (
                <Text variant="body" style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>
                  {placementError}
                </Text>
              )}
            </Card>
          </View>

          {/* Floating Recenter GPS FAB (Google Maps style right above bottom dock) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Recenter map to my GPS location"
            onPress={() => void handleRecenterGps()}
            style={({ pressed }) => [
              styles.recenterFab,
              {
                bottom: Math.max(insets.bottom, 16) + 116,
                right: spacing.lg,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderDark,
              },
              pressed && { opacity: 0.85, transform: [{ scale: 0.94 }] },
            ]}
          >
            {locating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name="locate" size={24} color={colors.primary} />
            )}
          </Pressable>
        </>
      )}

      {/* Bottom Sticky Action Dock */}
      <View
        style={[
          styles.bottomDock,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          },
        ]}
      >
        {(() => {
          const isPinpointHostDrop =
            mode === 'pinpoint' &&
            useHostStore.getState().modeParams.pinpoint?.photo_source === 'host_drop';

          const proceed = () => {
            triggerHaptic('buttonTap');
            if (isPinpointHostDrop) {
              router.push('/host/pinpoint-drops' as any);
            } else {
              router.push('/host/review' as any);
            }
          };

          if (isIndoorMode) {
            return (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button
                  title="BACK"
                  variant="secondary"
                  size="lg"
                  style={{ flex: 0.36 }}
                  onPress={() => {
                    triggerHaptic('buttonTap');
                    router.back();
                  }}
                />
                <Button
                  title={isPinpointHostDrop ? 'CONFIRM & DROPS' : 'CONFIRM BUILDING AREA'}
                  variant="primary"
                  size="lg"
                  style={{ flex: 0.64 }}
                  onPress={proceed}
                />
              </View>
            );
          }

          return (
            <Button
              title={isPinpointHostDrop ? 'Continue to Target Drops' : 'Continue to Review'}
              variant="primary"
              size="lg"
              onPress={proceed}
            />
          );
        })()}
      </View>

      {/* Save Reusable Arena Modal */}
      <Modal
        transparent
        visible={saveArenaModalOpen}
        animationType="fade"
        onRequestClose={() => setSaveArenaModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Card
            variant="elevated"
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                padding: spacing.lg,
              },
            ]}
          >
            <Text variant="title" style={{ color: colors.text, fontSize: 16 }}>
              Save Play Area
            </Text>
            <Text variant="caption" style={{ color: colors.textMuted, marginTop: 4 }}>
              Reuse this {radius}m play area anytime.
            </Text>
            <TextInput
              value={arenaNameInput}
              onChangeText={(txt) => {
                setArenaNameInput(txt);
                setArenaFeedback('');
              }}
              placeholder="e.g. Shivaji Park Loop"
              placeholderTextColor={colors.textMuted}
              maxLength={64}
              style={[
                styles.arenaInput,
                {
                  color: colors.text,
                  borderColor: colors.borderDark,
                  backgroundColor: colors.surfaceElevated,
                },
              ]}
            />
            {arenaFeedback !== '' && (
              <Text variant="caption" style={{ color: colors.danger, marginTop: 6 }}>
                {arenaFeedback}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.md }}>
              <Button
                title="Cancel"
                variant="secondary"
                size="sm"
                style={{ flex: 1 }}
                onPress={() => setSaveArenaModalOpen(false)}
              />
              <Button
                title={savingArena ? 'Saving…' : 'Save Arena'}
                variant="primary"
                size="sm"
                style={{ flex: 1 }}
                loading={savingArena}
                disabled={savingArena}
                onPress={() => {
                  void (async () => {
                    setSavingArena(true);
                    const res = await saveArenaToServer(
                      arenaNameInput,
                      center[1],
                      center[0],
                      radius,
                    );
                    setSavingArena(false);
                    if (res.error || !res.arena) {
                      setArenaFeedback(res.error || 'Could not save arena.');
                      triggerHaptic('error');
                      return;
                    }
                    setSavedArenas((prev) => [res.arena!, ...prev]);
                    triggerHaptic('tagConfirmed');
                    setSaveArenaModalOpen(false);
                  })();
                }}
              />
            </View>
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topControls: {
    position: 'absolute',
    zIndex: 10,
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placementToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  placementToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#393743',
    backgroundColor: '#1B1A22',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recenterFab: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    zIndex: 20,
  },
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    zIndex: 10,
  },
  mapModeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  arenaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderRadius: 14,
  },
  arenaInput: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  indoorScreen: {
    flex: 1,
  },
  indoorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  indoorStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  segmentedTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: 1,
    padding: 3,
  },
  segmentedTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedTabActive: {
    elevation: 2,
  },
  indoorBodyWrap: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 98,
    gap: 10,
  },
  indoorMapFrameFlex: {
    flex: 1,
    minHeight: 280,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  buildingStatusBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    maxWidth: '76%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    zIndex: 15,
  },
  indoorNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  collapsedParamsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  expandBtnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  indoorMapRightRail: {
    position: 'absolute',
    right: 8,
    top: 8,
    alignItems: 'center',
    zIndex: 15,
  },
  indoorBottomControls: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 15,
  },
  miniZoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    overflow: 'hidden',
  },
  miniZoomRowBtn: {
    width: 30,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indoorRecenterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
  },
  indoorYouMarkerWrap: {
    alignItems: 'center',
  },
  indoorYouDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#D9F94F',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indoorYouPill: {
    marginTop: 3,
    backgroundColor: 'rgba(14, 13, 21, 0.92)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#8B5CF6',
  },
  verticalParamsCard: {
    padding: 12,
    borderWidth: 1,
  },
  paramRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  paramRowColumn: {
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  paramRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  paramSummaryPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  paramChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  stepperMini: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
