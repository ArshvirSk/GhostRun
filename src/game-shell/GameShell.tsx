import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import {
  MovableCornerMiniMap,
  STORAGE_KEY_MINIMAP_CORNER,
  STORAGE_KEY_MINIMAP_ENABLED,
  type MiniMapCorner,
} from '../components/MovableCornerMiniMap';
import { distanceM, type LngLat } from '../lib/geo';
import {
  openLocationSettings,
  startLocationSharing,
  stopLocationSharing,
  uploadLocation,
  watchLocation,
  type GeoFix,
  type StartLocationResult,
} from '../lib/location';
import {
  calculateProximityTier,
  initAudio,
  playSound,
  setProximityTier,
  stopProximityHeartbeat,
  toggleAudioMuted,
} from '../lib/audio';
import { initTacticalNotificationChannels } from '../lib/notifications';

import type { RoundState, ShellActions } from './types';
import { createShellActions } from './actions';
import {
  selectActiveModifiers,
  selectActiveRoles,
  selectHuntersCount,
  selectIsOutOfBounds,
  selectModeId,
  selectMyPlayer,
  selectMyRole,
  selectPings,
  selectRunnersRemaining,
  selectTarget,
  selectTeammates,
} from './selectors';
import { MapView } from './MapView';
import { TacticalRadarCanvas } from './TacticalRadarCanvas';
import {
  FloorElevatorRail,
  OffScreenObjectiveReticles,
  type FloorOccupancyBadge,
  type TacticalObjective,
} from '../components/map';
import { HudFrame } from './HudFrame';
import { PhaseBanner } from './PhaseBanner';
import { SosSheet } from './SosSheet';
import { SafetyCheckinModal } from '../components/SafetyCheckinModal';
import { TeamRadioSheet } from '../components/TeamRadioSheet';
import { useSafetyCheckin } from './useSafetyCheckin';
import { EventFeed } from './EventFeed';
import { TrackingStatus, type SharingState } from './TrackingStatus';
import { calculateAdaptiveGpsConfig, type PowerTier } from '../lib/batteryResilienceCore';
import { getDeadZoneQueueCount, isBatteryGuardEnabled } from '../lib/offlineTelemetryQueue';
import { RunnerLayout } from './layouts/RunnerLayout';
import { HunterLayout } from './layouts/HunterLayout';
import { OperatorLayout } from './layouts/OperatorLayout';
import { SpectatorLayout } from './layouts/SpectatorLayout';
import { SprintLayout } from './layouts/SprintLayout';
import { getActiveHudWidgets } from '../modes/hud-registry';
import { getModeModule } from '../modes/registry';
import { RoleReveal } from '../motion/RoleReveal';
import { buildRoleRevealSummary, isBlindRandomEnabled } from '../lib/blindTeamsCore';
import { triggerHaptic } from '../motion/haptics';
import {
  generateProceduralZones,
  haversineDistanceM,
  updateZonePhysics,
} from '../modes/outbreak_horde/zoneEngine';
import { computeBioDecayMultiplier } from '../modes/outbreak_horde/engine';
import { getLeftHandedHudPreference } from '../lib/accessibility';
import { normalizeFloorBounds } from '../lib/barometerCore';
import { useBarometerFloor } from '../lib/useBarometerFloor';
import { useBleMesh } from '../lib/useBleMesh';
import { resolvePlayerIdBySlotHash, type BleWitnessPayload } from '../lib/bleMeshCore';
import { drainPendingBleTags } from '../lib/bleTagQueue';
import { OUTBREAK_PRESETS, type DynamicZone } from '../modes/outbreak_horde/types';
import { computeRallyRemainingS, formatReturnBearing } from '../lib/publicDiscoveryCore';
import { LobbyInviteModal } from '../components/LobbyInviteModal';
import type { OfflineMatchBundle } from '../lib/offlineStartSyncCore';
import { PinpointViewfinder } from '../components/PinpointViewfinder';
import { evaluatePinpointClues, evaluatePinpointScore } from '../modes/pinpoint/engine';
import {
  buildPinpointRoundsFromParams,
  type LivePinpointRound,
} from '../modes/pinpoint/liveHelpers';
import { fetchMapPoiRounds } from '../modes/pinpoint/poiEngine';
import { uploadPinpointPhoto } from '../lib/pinpointUpload';
import type { PinpointScoreBreakdown } from '../modes/pinpoint/types';

interface GameShellProps {
  gameId: string;
}

export function GameShell({ gameId }: GameShellProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tokens, colors } = useTheme();

  const [state, setState] = useState<RoundState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [serverOffset, setServerOffset] = useState(0);

  // Tactical Compass & Heading Tracking with Jitter Deadband
  const [userHeading, setUserHeading] = useState<number | null>(null);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    let mounted = true;
    let lastHeading = 0;
    let lastUpdateTime = 0;

    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;
        sub = await Location.watchHeadingAsync((headingData) => {
          if (!mounted) return;
          const raw =
            headingData.trueHeading >= 0 ? headingData.trueHeading : headingData.magHeading;
          if (raw < 0 || isNaN(raw)) return;

          const nowMs = Date.now();
          // Rate-limit React updates to ~16 updates/sec (60ms) for snappy real-time tracking
          if (nowMs - lastUpdateTime < 60) return;

          // Angular deadband: ignore angular shifts < 2.5 degrees to eliminate sensor tremor and desk noise
          const diff = Math.abs(((raw - lastHeading + 540) % 360) - 180);
          if (diff < 2.5) return;

          lastHeading = raw;
          lastUpdateTime = nowMs;
          setUserHeading(raw);
        });
      } catch {
        // Heading may not be supported on emulators without compass
      }
    })();
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);

  // Shell controls
  const [isCompact, setIsCompact] = useState(false);
  const [muted, setMuted] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [sosVisible, setSosVisible] = useState(false);
  const [radioVisible, setRadioVisible] = useState(false);
  const [unreadRadioCount, setUnreadRadioCount] = useState(0);
  const [sprintMode, setSprintMode] = useState(false);
  const [mapZoom, setMapZoom] = useState(16.0);
  const [startQrVisible, setStartQrVisible] = useState(false);
  const [leftHandedHud, setLeftHandedHud] = useState(false);
  const [currentFloor, setCurrentFloor] = useState(0);

  const pushPlayerFloor = useCallback(
    (nextFloor: number) => {
      setCurrentFloor(nextFloor);
      if (supabase && gameId) {
        void supabase.rpc('set_player_floor', { p_game_id: gameId, p_floor_level: nextFloor });
      }
    },
    [gameId],
  );

  const indoorCfgTop = (state?.game?.mode_params as any)?.indoor_3d;
  const indoorEnabledTop = Boolean(indoorCfgTop?.enabled);
  const indoorBoundsTop = normalizeFloorBounds(
    Number(indoorCfgTop?.min_floor ?? 0),
    Number(indoorCfgTop?.max_floor ?? 4),
  );
  const baroState = useBarometerFloor({
    enabled: indoorEnabledTop && state?.game?.status === 'live',
    currentFloor,
    minFloor: indoorBoundsTop.minFloor,
    maxFloor: indoorBoundsTop.maxFloor,
    floorHeightM: Number(indoorCfgTop?.floor_height_m ?? 3.3),
    initialTareHpa:
      typeof indoorCfgTop?.tare_pressure_hpa === 'number' ? indoorCfgTop.tare_pressure_hpa : null,
    onAutoFloorChange: pushPlayerFloor,
  });

  useEffect(() => {
    void getLeftHandedHudPreference().then(setLeftHandedHud);
  }, []);

  // Location state
  const [sharing, setSharing] = useState<SharingState>('idle');
  const [backgroundSharing, setBackgroundSharing] = useState(true);
  const [fix, setFix] = useState<GeoFix | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);

  const hasServerPosition = Boolean(state?.my_position);
  useEffect(() => {
    if (!indoorEnabledTop || !hasServerPosition || !supabase || !gameId) return;
    void supabase.rpc('set_player_floor', { p_game_id: gameId, p_floor_level: currentFloor });
  }, [indoorEnabledTop, hasServerPosition, gameId, currentFloor]);

  // Out of bounds grace tracking
  const [outOfBoundsSince, setOutOfBoundsSince] = useState<number | null>(null);
  const [rallySkipped, setRallySkipped] = useState(false);
  const [rallyStartedAtMs, setRallyStartedAtMs] = useState<number | null>(null);
  const serverNow = now + serverOffset;

  // Periodic Safety Check-in (NF-06)
  const checkinInterval =
    Number((state?.game?.mode_params?.safety as any)?.checkin_interval_m) ||
    ((state as any)?.safety?.is_night ? 10 : 15);

  const {
    modalVisible: checkinVisible,
    countdown: checkinCountdown,
    handleConfirmOk: handleCheckinOk,
    handleTriggerSos: handleCheckinSos,
  } = useSafetyCheckin({
    gameId,
    isLive: state?.game?.status === 'live',
    intervalMinutes: checkinInterval,
    onSos: () => setSosVisible(true),
  });

  const loadState = useCallback(async () => {
    if (!supabase || !gameId) return;
    try {
      const { data, error } = await supabase.rpc('get_game_state', { game_id: gameId });
      if (error) {
        setError(error.message);
        setLoading(false);
        return;
      }
      const rawState = data as RoundState;
      if (rawState?.server_time) {
        setServerOffset(Date.parse(rawState.server_time) - Date.now());
      }
      setState(rawState);
      setError(null);
      setLoading(false);

      // Flush any offline BLE-witnessed tags once server sync succeeds
      void drainPendingBleTags(gameId, async (witness) => {
        const { data: tagData, error: tagErr } = await supabase!.rpc('attempt_tag', {
          game_id: gameId,
          p_ble_witness: witness,
        });
        if (tagErr) return { ok: false, error: tagErr.message };
        const res = tagData as { ok?: boolean; success?: boolean } | null;
        return { ok: Boolean(res?.success ?? res?.ok) };
      });
    } catch (err: any) {
      setError(err.message || 'Failed to sync game state');
      setLoading(false);
    }
  }, [gameId]);

  const actions: ShellActions = useMemo(() => {
    const base = createShellActions(gameId, loadState);
    return {
      ...base,
      deductBioHealth: (hp: number) => setBioHealth((prev) => Math.max(0, prev - hp)),
      openPinpointViewfinder: () => setPinpointViewfinderOpen(true),
    } as any;
  }, [gameId, loadState]);

  // Audio initialization
  useEffect(() => {
    void initAudio();
  }, []);

  // Realtime subscription
  useEffect(() => {
    if (!supabase || !gameId) return;
    const initialLoad = setTimeout(() => void loadState(), 0);

    const channel = supabase
      .channel(`game-${gameId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
        () => void loadState(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${gameId}` },
        () => void loadState(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'player_positions', filter: `game_id=eq.${gameId}` },
        () => void loadState(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pings', filter: `game_id=eq.${gameId}` },
        () => void loadState(),
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'events', filter: `game_id=eq.${gameId}` },
        () => void loadState(),
      )
      .subscribe();

    return () => {
      clearTimeout(initialLoad);
      void supabase?.removeChannel(channel);
    };
  }, [gameId, loadState]);

  // Visual clock tick (pauses when screen is off / app is in background to conserve CPU & battery)
  useEffect(() => {
    let tick: ReturnType<typeof setInterval> | null = null;
    const startTick = () => {
      if (!tick) tick = setInterval(() => setNow(Date.now()), 500);
    };
    const stopTick = () => {
      if (tick) {
        clearInterval(tick);
        tick = null;
      }
    };

    if (AppState.currentState === 'active') {
      startTick();
    }

    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        setNow(Date.now());
        startTick();
      } else {
        stopTick();
      }
    });

    return () => {
      stopTick();
      sub.remove();
    };
  }, []);

  // AppState resync & periodic heartbeat fallback (NF-04 / Pillar 5)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void loadState();
    });
    const heartbeat = setInterval(() => {
      if (AppState.currentState === 'active') {
        void loadState();
      }
    }, 4000);
    return () => {
      sub.remove();
      clearInterval(heartbeat);
    };
  }, [loadState]);

  const endRallyS = Math.max(0, Number((state?.game?.mode_params as any)?.end_rally_s ?? 0));
  const rallyRemainingS = computeRallyRemainingS(rallyStartedAtMs, endRallyS, serverNow);

  // Phase transition routing (honors optional Post-Match Return-to-Start Rally Window)
  useEffect(() => {
    if (!state) return;
    if (state.game.status === 'lobby') {
      router.replace({ pathname: '/lobby/[id]', params: { id: gameId } });
    } else if (state.game.status === 'ended') {
      if (endRallyS > 0 && !rallySkipped) {
        if (rallyStartedAtMs === null) {
          const parsedEnd = state.game.ended_at ? Date.parse(state.game.ended_at) : NaN;
          const nextRallyStart = !Number.isNaN(parsedEnd) ? parsedEnd : serverNow;
          const rafId = requestAnimationFrame(() => setRallyStartedAtMs(nextRallyStart));
          return () => cancelAnimationFrame(rafId);
        }
        if (rallyRemainingS > 0) return;
      }
      router.replace({ pathname: '/result/[id]', params: { id: gameId } });
    }
  }, [
    gameId,
    router,
    state,
    state?.game?.status,
    endRallyS,
    rallySkipped,
    rallyStartedAtMs,
    rallyRemainingS,
    serverNow,
  ]);

  // Location sharing lifecycle
  const startSharing = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setSharing('starting');

    let res: StartLocationResult;
    try {
      // Ensure match notifications are permitted for radar alerts and phase shifts
      const notifPerm = await Notifications.getPermissionsAsync();
      if (!notifPerm.granted && notifPerm.canAskAgain) {
        await Notifications.requestPermissionsAsync();
      }
      void initTacticalNotificationChannels();
      res = await startLocationSharing(gameId);
    } catch {
      res = { ok: false, reason: 'error', message: 'Location sharing error' };
    }

    startingRef.current = false;
    if (!mountedRef.current) return;

    if (!res.ok) {
      setSharing(res.reason === 'denied' ? 'denied' : 'error');
      setBackgroundSharing(false);
      return;
    }

    setSharing('on');
    setBackgroundSharing(res.background);
  }, [gameId]);

  useEffect(() => {
    mountedRef.current = true;
    if (!state) return;
    const isLiveOrHeadStart = ['head_start', 'live'].includes(state.game.status);
    const isRemote = (state.players ?? []).find((p) => p.id === state.my_player_id)?.is_remote;

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isLiveOrHeadStart && !isRemote && sharing === 'idle') {
      timer = setTimeout(() => void startSharing(), 0);
    }

    return () => {
      if (timer) clearTimeout(timer);
      mountedRef.current = false;
      void stopLocationSharing();
    };
  }, [sharing, startSharing, state, state?.game?.status, state?.my_player_id, state?.players]);

  // Tactical resilience & battery guard state (Pillar 5)
  const [deadZoneQueueCount, setDeadZoneQueueCount] = useState<number>(0);
  const [powerTier, setPowerTier] = useState<PowerTier>('stalking');
  const [lastMovedAt, setLastMovedAt] = useState<number>(() => Date.now());
  const [batteryGuardOn, setBatteryGuardOn] = useState<boolean>(true);

  useEffect(() => {
    void isBatteryGuardEnabled().then(setBatteryGuardOn);
    let active = true;
    const interval = setInterval(async () => {
      try {
        const count = await getDeadZoneQueueCount();
        if (active) setDeadZoneQueueCount(count);
      } catch {}
    }, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Local location watcher with stationary GPS drift suppression:
  // When phone is resting on a desk or operative is standing still, suppress GPS micro-wander (< 3.0m)
  const lastAcceptedFixRef = useRef<GeoFix | null>(null);

  useEffect(() => {
    if (sharing !== 'on') return;
    return watchLocation(
      (nextFix) => {
        if (AppState.currentState !== 'active' && backgroundSharing) return;

        const currentSpeed = nextFix.speed ?? 0;

        // Stationary GPS Wander Deadband:
        // If speed is very low (< 0.6 m/s) and displacement is within satellite noise (< 2.0m), keep existing fix
        if (lastAcceptedFixRef.current) {
          const d = distanceM(
            {
              latitude: lastAcceptedFixRef.current.latitude,
              longitude: lastAcceptedFixRef.current.longitude,
            },
            { latitude: nextFix.latitude, longitude: nextFix.longitude },
          );
          if (currentSpeed < 0.6 && d < 2.0) {
            return; // Suppress stationary micro-jitter
          }
        }

        lastAcceptedFixRef.current = nextFix;
        setFix(nextFix);

        const now = Date.now();
        if (currentSpeed >= 0.5) {
          setLastMovedAt(now);
        }
        const stationarySec = Math.max(0, (now - lastMovedAt) / 1000);
        const adaptive = calculateAdaptiveGpsConfig({
          speedMps: currentSpeed,
          stationaryDurationSec: stationarySec,
          batteryGuardEnabled: batteryGuardOn,
        });
        setPowerTier(adaptive.powerTier);

        if (!backgroundSharing) void uploadLocation(nextFix);
      },
      { timeInterval: 800, distanceInterval: 1 },
    );
  }, [backgroundSharing, batteryGuardOn, lastMovedAt, sharing]);

  // Derived state & selectors
  const myPlayer = selectMyPlayer(state);
  const myRole = selectMyRole(state);
  const modeId = selectModeId(state);
  const modifiers = selectActiveModifiers(state);
  const roles = selectActiveRoles(state);
  const teammates = selectTeammates(state);
  const pings = selectPings(state);
  const target = selectTarget(state);

  const posLng = state?.my_position?.longitude;
  const posLat = state?.my_position?.latitude;
  const fixLng = fix?.longitude;
  const fixLat = fix?.latitude;

  const ownFix: LngLat | null = useMemo(() => {
    if (fixLng != null && fixLat != null) return { longitude: fixLng, latitude: fixLat };
    if (posLng != null && posLat != null) return { longitude: posLng, latitude: posLat };
    return null;
  }, [fixLat, fixLng, posLat, posLng]);

  const [bleGossipTarget, setBleGossipTarget] = useState<number>(0);
  const bleGossipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (bleGossipTimerRef.current) clearTimeout(bleGossipTimerRef.current);
    };
  }, []);

  const isVipPlayer = Boolean(
    state?.game?.vip_escort?.vip_player_id &&
    state.game.vip_escort.vip_player_id === state?.my_player_id,
  );
  const bleMesh = useBleMesh({
    enabled: Boolean(gameId && state?.game?.status === 'live' && myRole !== 'spectator'),
    gameId,
    playerKey: state?.my_player_id || myPlayer?.id || '',
    team:
      myRole === 'hunter'
        ? 'hunter'
        : isVipPlayer
          ? 'vip'
          : myRole === 'runner'
            ? 'runner'
            : 'other',
    floor: currentFloor,
    baroCalibrated: baroState.available && baroState.calibrated,
    indoorFloorEnforced: indoorEnabledTop,
    targetTeam: myRole === 'hunter' ? 'runner' : myRole === 'runner' ? 'hunter' : 'any',
    armDistanceM: Number(state?.game?.tag_radius_m ?? 12),
    cloaked: false,
    outgoingEventKind: bleGossipTarget ? 'tag_gossip' : 'beacon',
    outgoingTargetHash: bleGossipTarget,
  });

  // Broadcast BLE tag gossip burst and supply BLE witness proof to attempt_tag
  const bleEvaluation = bleMesh.evaluation;
  const rosterPlayers = state?.players;
  const actionsWithBle = useMemo<ShellActions>(() => {
    const closestPeer = bleEvaluation.closestPeer;
    const closestHash = closestPeer?.slotHash ?? 0;
    const targetPlayerId =
      bleEvaluation.armed && closestPeer && rosterPlayers
        ? resolvePlayerIdBySlotHash(
            rosterPlayers,
            closestPeer.slotHash,
            modeId === 'assassin_ring' ? 'any' : 'runner',
          )
        : null;
    const bleWitness: BleWitnessPayload | undefined =
      targetPlayerId && closestPeer
        ? {
            target_player_id: targetPlayerId,
            slot_hash: closestPeer.slotHash,
            distance_m: closestPeer.distanceM,
            rssi: Math.round(closestPeer.rssiSmoothed),
            floor_level: closestPeer.floor,
          }
        : undefined;

    return {
      ...actions,
      attemptTag: async () => {
        const res = await actions.attemptTag(bleWitness);
        if (closestHash && res.ok) {
          setBleGossipTarget(closestHash);
          if (bleGossipTimerRef.current) clearTimeout(bleGossipTimerRef.current);
          bleGossipTimerRef.current = setTimeout(() => setBleGossipTarget(0), 12_000);
        }
        return res;
      },
    };
  }, [actions, bleEvaluation.armed, bleEvaluation.closestPeer, rosterPlayers, modeId]);

  const isOutbreakHorde = modeId === 'outbreak_horde';
  const isPinpoint = modeId === 'pinpoint';
  const pinpointPhotoSource: string =
    (state?.game?.mode_params as any)?.pinpoint?.photo_source ||
    (state?.game?.mode_params as any)?.photo_source ||
    'host_drop';

  // Pinpoint IRL OpenGuessr live state
  const [pinpointRounds, setPinpointRounds] = useState<LivePinpointRound[]>([]);
  const [pinpointRoundIndex, setPinpointRoundIndex] = useState<number>(0);
  const [pinpointSubPhase, setPinpointSubPhase] = useState<'scouting' | 'active'>('active');
  const [pinpointWaitingForRival, setPinpointWaitingForRival] = useState<boolean>(false);
  const [pinpointRoundStartedAtMs, setPinpointRoundStartedAtMs] = useState<number>(() =>
    Date.now(),
  );
  const [pinpointCumulativeScore, setPinpointCumulativeScore] = useState<number>(0);
  const [pinpointViewfinderOpen, setPinpointViewfinderOpen] = useState<boolean>(false);
  const [roleRevealChecked, setRoleRevealChecked] = useState<boolean>(false);
  const [roleRevealDismissed, setRoleRevealDismissed] = useState<boolean>(false);

  const revealStorageKey = useMemo(
    () => (state?.my_player_id ? `@ghostrun:role_reveal_v1:${gameId}:${state.my_player_id}` : null),
    [gameId, state?.my_player_id],
  );

  useEffect(() => {
    if (!revealStorageKey) return;
    let cancelled = false;
    AsyncStorage.getItem(revealStorageKey)
      .then((val) => {
        if (cancelled) return;
        if (val === '1') setRoleRevealDismissed(true);
        setRoleRevealChecked(true);
      })
      .catch(() => {
        if (!cancelled) setRoleRevealChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [revealStorageKey]);

  const roleRevealSummary = useMemo(() => {
    if (!state) return null;
    return buildRoleRevealSummary({
      myRole,
      secretRole: myPlayer?.secret_role,
      modeId,
      modeTitle: getModeModule(modeId)?.name ?? null,
      huntersCount: selectHuntersCount(state),
      runnersCount: selectRunnersRemaining(state),
      tagRadiusM: state.game.tag_radius_m || 20,
      headStartS: state.game.head_start_s || 0,
      isBlindRandom: isBlindRandomEnabled(state.game.mode_params as any),
    });
  }, [state, myRole, myPlayer?.secret_role, modeId]);

  const roleRevealVisible = Boolean(
    roleRevealChecked &&
    !roleRevealDismissed &&
    state &&
    myPlayer &&
    myPlayer.team !== 'unassigned' &&
    myRole !== 'spectator' &&
    (state.game.status === 'countdown' ||
      state.game.status === 'head_start' ||
      state.game.status === 'live') &&
    roleRevealSummary,
  );

  const handleAcknowledgeRoleReveal = useCallback(() => {
    triggerHaptic('buttonTap');
    setRoleRevealDismissed(true);
    if (revealStorageKey) {
      void AsyncStorage.setItem(revealStorageKey, '1');
    }
  }, [revealStorageKey]);
  const [pinpointLastResult, setPinpointLastResult] = useState<{
    roundNumber: number;
    title: string;
    breakdown: PinpointScoreBreakdown;
    isFinalRound: boolean;
  } | null>(null);

  // Hydrate Pinpoint rounds from Supabase first, or seed via Overpass/Wikimedia (Method C) / host drops (Method B)
  const areaLat = state?.game?.area?.latitude;
  const areaLng = state?.game?.area?.longitude;
  const areaRadiusM = state?.game?.area?.radius_m;
  const pinpointHydratedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isPinpoint || areaLat == null || areaLng == null || areaRadiusM == null) return;
    if (pinpointHydratedRef.current || pinpointRounds.length > 0) return;
    pinpointHydratedRef.current = true;
    let active = true;

    const modeParams = state?.game?.mode_params;
    const ppCfg = (modeParams as any)?.pinpoint || modeParams || {};
    const totalRounds = Math.min(5, Math.max(1, Number(ppCfg.total_rounds) || 3));
    const roundDurationSec = Math.min(600, Math.max(60, Number(ppCfg.round_duration_s) || 180));

    const nextSubPhase = pinpointPhotoSource === 'scout_and_swap' ? 'scouting' : 'active';
    const rafId = requestAnimationFrame(() => {
      if (active) setPinpointSubPhase(nextSubPhase);
    });

    (async () => {
      const mapDbRound = (
        r: any,
        idx: number,
        fallbackList: LivePinpointRound[],
        dur: number,
      ): LivePinpointRound => ({
        id: r.id,
        roundNumber: r.round_number || idx + 1,
        title: fallbackList[idx]?.title || `Landmark Objective ${r.round_number || idx + 1}`,
        targetPhotoUrl:
          r.target_photo_url && r.target_photo_url !== 'pending://scout'
            ? r.target_photo_url
            : fallbackList[idx]?.targetPhotoUrl || '',
        latitude: Number(r.latitude ?? fallbackList[idx]?.latitude ?? areaLat),
        longitude: Number(r.longitude ?? fallbackList[idx]?.longitude ?? areaLng),
        heading: Number(r.target_heading ?? fallbackList[idx]?.heading ?? 0),
        durationSec: dur,
      });

      // 1. Fast path: check if rounds are already persisted in Postgres
      if (actions.getPinpointRounds) {
        try {
          const existing = await actions.getPinpointRounds();
          if (
            existing.ok &&
            existing.exists &&
            existing.rounds &&
            existing.rounds.length > 0 &&
            active
          ) {
            const dur = existing.roundDurationSeconds || roundDurationSec;
            const mapped = existing.rounds.map((r: any, i: number) => mapDbRound(r, i, [], dur));
            setPinpointRounds(mapped);
            const firstStarted = existing.rounds[0]?.started_at
              ? Date.parse(existing.rounds[0].started_at)
              : NaN;
            setPinpointRoundStartedAtMs(!Number.isNaN(firstStarted) ? firstStarted : Date.now());
            return;
          }
        } catch {
          // Fall through to seeding
        }
      }

      // 2. Seed new rounds (Method C Wikimedia/Overpass or Method B/A params)
      const seedRounds =
        pinpointPhotoSource === 'map_poi'
          ? await fetchMapPoiRounds({
              centerLat: areaLat,
              centerLng: areaLng,
              radiusM: areaRadiusM,
              totalRounds,
              roundDurationSec,
            })
          : buildPinpointRoundsFromParams({
              centerLat: areaLat,
              centerLng: areaLng,
              radiusM: areaRadiusM,
              modeParams,
            });

      if (!active) return;

      if (actions.initPinpointGame) {
        try {
          const created = await actions.initPinpointGame(seedRounds);
          if (created.ok && created.rounds && created.rounds.length > 0 && active) {
            const dur = created.roundDurationSeconds || roundDurationSec;
            const mapped = created.rounds.map((r: any, i: number) =>
              mapDbRound(r, i, seedRounds, dur),
            );
            setPinpointRounds(mapped);
            const firstStarted = created.rounds[0]?.started_at
              ? Date.parse(created.rounds[0].started_at)
              : NaN;
            setPinpointRoundStartedAtMs(!Number.isNaN(firstStarted) ? firstStarted : Date.now());
            return;
          }
        } catch {
          // Fall through to seedRounds if offline
        }
      }

      if (active) {
        setPinpointRounds(seedRounds);
        setPinpointRoundStartedAtMs(Date.now());
      }
    })();

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
    };
    // Depend only on primitive area coordinates so 4s state polling never aborts in-flight POI fetch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPinpoint, pinpointPhotoSource, gameId, areaLat, areaLng, areaRadiusM]);

  const activePinpointRound = pinpointRounds[pinpointRoundIndex] ?? null;

  // Poll for rival team's scout drop when waiting in 2-team Method A (Scout & Swap)
  useEffect(() => {
    if (
      !isPinpoint ||
      !pinpointWaitingForRival ||
      !activePinpointRound ||
      !actions.getPinpointRounds
    ) {
      return;
    }
    const myTeam = state?.my_team || 'runner';
    const rivalTeam = myTeam === 'hunter' ? 'runner' : 'hunter';
    let cancelled = false;

    const checkRival = async () => {
      const res = await actions.getPinpointRounds?.();
      if (cancelled || !res?.ok || !res.rounds) return;
      const dbRound = res.rounds.find((r: any) => r.id === activePinpointRound.id);
      if (!dbRound) return;
      const rivalDrop = Array.isArray(dbRound.scout_drops)
        ? dbRound.scout_drops.find((sd: any) => sd.team === rivalTeam)
        : null;
      if (rivalDrop || dbRound.status === 'active') {
        setPinpointRounds((prev) =>
          prev.map((r) =>
            r.id === activePinpointRound.id
              ? {
                  ...r,
                  title: `Rival Scout Drop #${r.roundNumber}`,
                  targetPhotoUrl:
                    rivalDrop?.photo_url || dbRound.target_photo_url || r.targetPhotoUrl,
                  latitude: Number(rivalDrop?.latitude ?? dbRound.latitude ?? r.latitude),
                  longitude: Number(rivalDrop?.longitude ?? dbRound.longitude ?? r.longitude),
                  heading: Number(rivalDrop?.heading ?? dbRound.target_heading ?? r.heading),
                }
              : r,
          ),
        );
        setPinpointWaitingForRival(false);
        setPinpointSubPhase('active');
        setPinpointRoundStartedAtMs(Date.now());
      }
    };

    const timer = setInterval(() => void checkRival(), 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isPinpoint, pinpointWaitingForRival, activePinpointRound, state?.my_team, actions]);

  // Evaluate progressive Pinpoint clues (T+0:45 Sonar, T+1:30 Sector, T+2:15 Azimuth) during Hunt phase
  const pinpointClueState = useMemo(() => {
    if (
      !isPinpoint ||
      pinpointSubPhase === 'scouting' ||
      !activePinpointRound ||
      !state?.game?.area
    ) {
      return null;
    }
    const area = state.game.area;
    const elapsedSec = Math.max(0, Math.floor((serverNow - pinpointRoundStartedAtMs) / 1000));
    return evaluatePinpointClues({
      elapsedSec,
      roundDurationSec: activePinpointRound.durationSec,
      currentLat: ownFix?.latitude ?? area.latitude,
      currentLng: ownFix?.longitude ?? area.longitude,
      targetLat: activePinpointRound.latitude,
      targetLng: activePinpointRound.longitude,
      centerLat: area.latitude,
      centerLng: area.longitude,
    });
  }, [
    isPinpoint,
    pinpointSubPhase,
    activePinpointRound,
    state?.game?.area,
    serverNow,
    pinpointRoundStartedAtMs,
    ownFix,
  ]);

  // Acoustic Hot/Cold Sonar Ping Loop (unlocks at Clue Level 1: T+0:45)
  useEffect(() => {
    if (
      !isPinpoint ||
      state?.game?.status !== 'live' ||
      !pinpointClueState ||
      pinpointClueState.level < 1 ||
      !pinpointClueState.sonarPingIntervalMs ||
      sfxMuted ||
      muted ||
      pinpointViewfinderOpen ||
      pinpointLastResult !== null
    ) {
      return;
    }

    const isHot =
      pinpointClueState.sonarAuraColor === '#EF4444' ||
      pinpointClueState.sonarAuraColor === '#F59E0B';

    const interval = setInterval(() => {
      playSound(isHot ? 'heat_hot' : 'heat_cold');
      triggerHaptic('buttonTap');
    }, pinpointClueState.sonarPingIntervalMs);

    return () => clearInterval(interval);
  }, [
    isPinpoint,
    state?.game?.status,
    pinpointClueState,
    sfxMuted,
    muted,
    pinpointViewfinderOpen,
    pinpointLastResult,
  ]);

  const handleSubmitPinpointShot = useCallback(
    async (photoUri?: string) => {
      if (!activePinpointRound || !state?.game?.area) return;
      const area = state.game.area;
      const subLat = ownFix?.latitude ?? area.latitude;
      const subLng = ownFix?.longitude ?? area.longitude;
      const subHeading = userHeading ?? 0;

      // Method A: Phase 1 (Scouting) -> Capture real photo, upload to UploadThing, and latch target in Postgres
      if (pinpointSubPhase === 'scouting') {
        const roundId = activePinpointRound.id;
        const myTeam = state.my_team || 'runner';
        let finalTargetUrl = photoUri || activePinpointRound.targetPhotoUrl;

        setPinpointViewfinderOpen(false);
        playSound('scan_success');
        triggerHaptic('tagConfirmed');

        void (async () => {
          if (photoUri) {
            const uploadRes = await uploadPinpointPhoto(photoUri, {
              gameId,
              roundId,
              kind: 'scout',
            });
            if (uploadRes.ok && uploadRes.publicUrl) {
              finalTargetUrl = uploadRes.publicUrl;
            }
          }
          const latchRes = await actions.latchPinpointScout?.({
            roundId,
            photoUrl: finalTargetUrl,
            lat: subLat,
            lng: subLng,
            heading: subHeading,
            team: myTeam,
          });
          const d = latchRes?.data;
          if (latchRes?.ok && d && d.swapped === false) {
            setPinpointWaitingForRival(true);
            return;
          }
          setPinpointWaitingForRival(false);
          setPinpointRounds((prev) =>
            prev.map((r, idx) =>
              idx === pinpointRoundIndex
                ? {
                    ...r,
                    title: `Scouted Landmark #${r.roundNumber}`,
                    targetPhotoUrl: d?.target_photo_url || finalTargetUrl,
                    latitude: Number(d?.latitude ?? subLat),
                    longitude: Number(d?.longitude ?? subLng),
                    heading: Number(d?.target_heading ?? subHeading),
                  }
                : r,
            ),
          );
          setPinpointSubPhase('active');
          setPinpointRoundStartedAtMs(Date.now());
        })();
        return;
      }

      const cluesUnlocked = pinpointClueState?.level ?? 0;
      const elapsedSec = Math.max(0, Math.floor((serverNow - pinpointRoundStartedAtMs) / 1000));

      const breakdown = evaluatePinpointScore({
        target: {
          id: activePinpointRound.id,
          roundNumber: activePinpointRound.roundNumber,
          photoUrl: activePinpointRound.targetPhotoUrl,
          latitude: activePinpointRound.latitude,
          longitude: activePinpointRound.longitude,
          heading: activePinpointRound.heading,
          status: 'active',
        },
        submissionLat: subLat,
        submissionLng: subLng,
        submissionHeading: subHeading,
        cluesUnlocked,
        elapsedSec,
        roundDurationSec: activePinpointRound.durationSec,
      });

      playSound('scan_success');
      triggerHaptic('tagConfirmed');
      setPinpointViewfinderOpen(false);
      setPinpointCumulativeScore((prev) => prev + breakdown.totalScore);
      setPinpointLastResult({
        roundNumber: activePinpointRound.roundNumber,
        title: activePinpointRound.title,
        breakdown,
        isFinalRound: pinpointRoundIndex + 1 >= pinpointRounds.length,
      });

      // Non-blocking UploadThing photo upload + server-authoritative PostGIS submission
      if (actions.submitPinpointShot) {
        const myPlayer = selectMyPlayer(state);
        const submitAction = actions.submitPinpointShot;
        const roundId = activePinpointRound.id;
        const fallbackUrl = activePinpointRound.targetPhotoUrl;
        const team = state.my_team || 'solo';
        const playerId = myPlayer?.user_id || myPlayer?.id || '';

        void (async () => {
          let finalPhotoUrl = fallbackUrl;
          if (photoUri) {
            const uploadRes = await uploadPinpointPhoto(photoUri, {
              gameId,
              roundId,
              kind: 'submission',
            });
            if (uploadRes.ok && uploadRes.publicUrl) {
              finalPhotoUrl = uploadRes.publicUrl;
            }
          }
          await submitAction({
            roundId,
            playerId,
            team,
            submissionPhotoUrl: finalPhotoUrl,
            lat: subLat,
            lng: subLng,
            heading: subHeading,
            cluesUnlocked,
          });
        })();
      }
    },
    [
      gameId,
      activePinpointRound,
      state,
      ownFix,
      userHeading,
      pinpointClueState,
      serverNow,
      pinpointRoundStartedAtMs,
      pinpointRoundIndex,
      pinpointSubPhase,
      pinpointRounds.length,
      actions,
    ],
  );

  // Outbreak Horde state
  const [dynamicZones, setDynamicZones] = useState<DynamicZone[]>([]);
  const [bioHealth, setBioHealth] = useState<number>(300);
  const [nearestAntidoteDistM, setNearestAntidoteDistM] = useState<number | null>(null);
  const nearestAntidoteRef = useRef<number | null>(null);
  useEffect(() => {
    nearestAntidoteRef.current = nearestAntidoteDistM;
  }, [nearestAntidoteDistM]);
  const [lastHealAt, setLastHealAt] = useState<number>(0);

  // Outbreak Horde: Dynamic zone drift & procedural generation
  useEffect(() => {
    if (!isOutbreakHorde || !state?.game?.area) return;
    const area = state.game.area;

    if (dynamicZones.length === 0) {
      const initialZones = generateProceduralZones(
        { latitude: area.latitude, longitude: area.longitude },
        area.radius_m,
        3,
        OUTBREAK_PRESETS.standard,
      );
      const rafId = requestAnimationFrame(() => setDynamicZones(initialZones));
      return () => cancelAnimationFrame(rafId);
    }

    const interval = setInterval(() => {
      const nowMs = Date.now();
      setDynamicZones((prevZones) => {
        const nextZones: DynamicZone[] = [];
        let activeAntidotes = 0;

        for (const zone of prevZones) {
          const { updatedZone, isDepleted } = updateZonePhysics(
            zone,
            { latitude: area.latitude, longitude: area.longitude },
            area.radius_m,
            1.0,
            nowMs,
          );
          if (!isDepleted && updatedZone.radius_m > 0) {
            nextZones.push(updatedZone);
            if (updatedZone.type === 'antidote') activeAntidotes++;
          }
        }

        if (activeAntidotes < 2) {
          const fresh = generateProceduralZones(
            { latitude: area.latitude, longitude: area.longitude },
            area.radius_m,
            2 - activeAntidotes,
            OUTBREAK_PRESETS.standard,
            nowMs,
          );
          nextZones.push(...fresh);
        }

        return nextZones;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isOutbreakHorde, state?.game?.area, dynamicZones.length]);

  // Outbreak Horde: Biological health decay loop
  useEffect(() => {
    if (!isOutbreakHorde || state?.game?.status !== 'live' || myRole !== 'runner') return;
    const obCfg = ((state?.game?.mode_params as any)?.outbreak_horde || {}) as Record<string, any>;
    const rangedHealth = Boolean(obCfg.ranged_health);

    const interval = setInterval(() => {
      const mult = computeBioDecayMultiplier(rangedHealth, nearestAntidoteRef.current ?? undefined);
      setBioHealth((currHealth) => {
        const nextHealth = Math.max(0, currHealth - 1 * mult);
        if (nextHealth <= 0 && currHealth > 0) {
          triggerHaptic('error');
          void actions.attemptTag();
        }
        return nextHealth;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isOutbreakHorde, state?.game?.status, state?.game?.mode_params, myRole, actions]);

  // Outbreak Horde: Antidote proximity detection & decontamination
  useEffect(() => {
    if (!isOutbreakHorde || !ownFix || dynamicZones.length === 0) return;

    const obCfg = ((state?.game?.mode_params as any)?.outbreak_horde || {}) as Record<string, any>;
    const rechargeCooldownMs = Math.max(5000, Number(obCfg.recharge_speed_s ?? 40) * 1000);
    const boostHp = Number(obCfg.antidote_boost_hp ?? 65);
    const maxHealthS = Number(obCfg.initial_health_s ?? 360);

    let nearestM: number | null = null;
    let didHeal = false;
    let modified = false;
    const nowMs = Date.now();

    const updatedZones = dynamicZones.map((zone) => {
      if (zone.type === 'antidote' && zone.remaining_charges > 0) {
        const dist = haversineDistanceM(ownFix, {
          latitude: zone.latitude,
          longitude: zone.longitude,
        });
        if (nearestM === null || dist < nearestM) {
          nearestM = dist;
        }

        if (
          dist <= zone.radius_m &&
          nowMs - lastHealAt > rechargeCooldownMs &&
          myRole === 'runner'
        ) {
          didHeal = true;
          modified = true;
          return {
            ...zone,
            remaining_charges: zone.remaining_charges - 1,
          };
        }
      }
      return zone;
    });

    const rafId = requestAnimationFrame(() => {
      if (modified) {
        setDynamicZones(updatedZones);
      }
      setNearestAntidoteDistM(nearestM);
      if (didHeal) {
        setLastHealAt(nowMs);
        setBioHealth((h) => Math.min(maxHealthS, h + boostHp));
        triggerHaptic('tagConfirmed');
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [isOutbreakHorde, ownFix, dynamicZones, lastHealAt, myRole, state?.game?.mode_params]);

  // Tactical Proximity Heartbeat & Audio Engine (Pillar 2)
  const nearestOpponentDistM = useMemo(() => {
    if (!ownFix || !state || state.game.status !== 'live') return null;
    const myPlayer = state.players?.find(
      (p) => p.user_id === state.my_player_id || p.id === state.my_player_id,
    );
    if (myPlayer?.status !== 'active') return null;

    let minD: number | null = null;

    // Check confirmed opponent positions
    if (state.positions && state.positions.length > 0) {
      for (const pos of state.positions) {
        if (pos.player_id !== state.my_player_id && pos.team !== state.my_team) {
          const d = distanceM(ownFix, { latitude: pos.latitude, longitude: pos.longitude });
          if (minD === null || d < minD) minD = d;
        }
      }
    }

    // Fallback to recent radar pings
    if (minD === null && pings && pings.length > 0) {
      for (const ping of pings) {
        if (ping.latitude != null && ping.longitude != null) {
          const d = distanceM(ownFix, { latitude: ping.latitude, longitude: ping.longitude });
          if (minD === null || d < minD) minD = d;
        }
      }
    }

    return minD;
  }, [ownFix, state, pings]);

  // Derived tactical objectives for off-screen compass reticles
  const tacticalObjectives = useMemo<TacticalObjective[]>(() => {
    if (!ownFix || !state) return [];
    const list: TacticalObjective[] = [];

    // Target / VIP
    if (target?.latitude != null && target?.longitude != null) {
      list.push({
        id: 'obj-target',
        title: myRole === 'hunter' ? 'TARGET' : 'VIP',
        type: 'target',
        location: { latitude: target.latitude, longitude: target.longitude },
        color: colors.primary,
        icon: 'radio-button-on',
      });
    }

    // Extraction Point
    const extraction =
      (state.game as any)?.extraction ||
      (state as any)?.relay_heist?.extraction ||
      (state.game?.mode_params as any)?.extraction;
    if (extraction?.latitude != null && extraction?.longitude != null) {
      list.push({
        id: 'obj-extraction',
        title: 'EXTRACTION',
        type: 'extraction',
        location: { latitude: extraction.latitude, longitude: extraction.longitude },
        color: '#00E5FF',
        icon: 'exit-outline',
      });
    }

    // Jail Zone
    const jail = state.game?.jail || (state.game?.mode_params as any)?.jail;
    if (jail?.latitude != null && jail?.longitude != null) {
      list.push({
        id: 'obj-jail',
        title: 'JAIL',
        type: 'jail',
        location: { latitude: jail.latitude, longitude: jail.longitude },
        color: '#FFB800',
        icon: 'lock-closed-outline',
      });
    }

    // Outbreak Horde Antidote Zones
    if (isOutbreakHorde && dynamicZones.length > 0) {
      const antidotes = dynamicZones.filter(
        (z) => z.type === 'antidote' && z.remaining_charges > 0,
      );
      for (const [idx, z] of antidotes.slice(0, 2).entries()) {
        list.push({
          id: `obj-antidote-${z.id || idx}`,
          title: 'ANTIDOTE',
          type: 'antidote',
          location: { latitude: z.latitude, longitude: z.longitude },
          color: '#00FF66',
          icon: 'medkit-outline',
        });
      }
    }

    // Territory Pulse Sectors
    const tpSectors =
      (state.game as any)?.territory_pulse?.sectors ||
      (state.game as any)?.territory_pulse?.zones ||
      (state as any)?.territory_pulse?.sectors ||
      (state as any)?.territory_pulse?.zones ||
      (state.game?.mode_params as any)?.sectors;
    if (Array.isArray(tpSectors) && tpSectors.length > 0) {
      for (const sec of tpSectors.slice(0, 4)) {
        if (sec.latitude != null && sec.longitude != null) {
          list.push({
            id: `obj-sec-${sec.id}`,
            title: (sec.name || 'SECTOR').toUpperCase(),
            type: 'sector',
            location: { latitude: sec.latitude, longitude: sec.longitude },
            color:
              (sec.controller || sec.controlled_by) === 'runner'
                ? colors.runner
                : (sec.controller || sec.controlled_by) === 'hunter'
                  ? colors.hunter
                  : '#F59E0B',
            icon: 'flag-outline',
          });
        }
      }
    }

    // Opponents / Hostiles
    if (state.positions && state.positions.length > 0) {
      for (const pos of state.positions) {
        if (pos.player_id !== state.my_player_id && pos.team !== state.my_team) {
          list.push({
            id: `obj-hostile-${pos.player_id}`,
            title: 'HOSTILE',
            type: 'threat',
            location: { latitude: pos.latitude, longitude: pos.longitude },
            color: '#FF3366',
            icon: 'skull-outline',
          });
          break;
        }
      }
    }

    // Last Contact / Radar Pings
    if (pings && pings.length > 0) {
      const latestPing = pings[pings.length - 1];
      if (latestPing?.latitude != null && latestPing?.longitude != null) {
        list.push({
          id: `obj-ping-${latestPing.id || 'last'}`,
          title: 'LAST CONTACT',
          type: 'threat',
          location: { latitude: latestPing.latitude, longitude: latestPing.longitude },
          color: colors.danger,
          icon: 'warning-outline',
        });
      }
    }

    return list;
  }, [ownFix, state, target, myRole, colors, isOutbreakHorde, dynamicZones, pings]);

  const liveGameStatus = state?.game?.status;
  useEffect(() => {
    if (liveGameStatus !== 'live' || sfxMuted || muted) {
      stopProximityHeartbeat();
      return;
    }

    const tier = calculateProximityTier(nearestOpponentDistM);
    setProximityTier(tier);

    if (tier === 'danger') {
      triggerHaptic('dangerAlert');
    } else if (tier === 'fast' || tier === 'slow') {
      triggerHaptic('heartbeat');
    }
  }, [nearestOpponentDistM, liveGameStatus, sfxMuted, muted]);

  // Release siren blast when transitioning from head_start to live
  const prevPhaseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!state?.game?.status) return;
    const currentPhase = state.game.status;
    if (prevPhaseRef.current === 'head_start' && currentPhase === 'live' && !sfxMuted && !muted) {
      playSound('siren_release');
      triggerHaptic('tagConfirmed');
    }
    prevPhaseRef.current = currentPhase;
  }, [state?.game?.status, sfxMuted, muted]);

  // Radar ping acoustic chirp
  const prevPingsCountRef = useRef(0);
  useEffect(() => {
    if (
      pings.length > prevPingsCountRef.current &&
      state?.game?.status === 'live' &&
      !sfxMuted &&
      !muted
    ) {
      playSound('ping');
    }
    prevPingsCountRef.current = pings.length;
  }, [pings.length, state?.game?.status, sfxMuted, muted]);

  // Outbreak Horde infection audio cue when operative is infected
  const prevTeamRef = useRef<string | null>(null);
  useEffect(() => {
    if (!state?.my_team) return;
    if (
      prevTeamRef.current === 'runner' &&
      state.my_team === 'hunter' &&
      isOutbreakHorde &&
      !sfxMuted &&
      !muted
    ) {
      playSound('infection_screech');
      triggerHaptic('error');
    }
    prevTeamRef.current = state.my_team;
  }, [state?.my_team, isOutbreakHorde, sfxMuted, muted]);

  // Teardown heartbeat on unmount
  useEffect(() => {
    return () => {
      stopProximityHeartbeat();
    };
  }, []);

  const isOutOfBounds = selectIsOutOfBounds(state, ownFix);

  // Out of bounds grace period calculation
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isOutOfBounds) {
      if (outOfBoundsSince === null) {
        timer = setTimeout(() => setOutOfBoundsSince(Date.now()), 0);
      }
    } else {
      if (outOfBoundsSince !== null) {
        timer = setTimeout(() => setOutOfBoundsSince(null), 0);
      }
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isOutOfBounds, outOfBoundsSince]);

  const graceSecondsTotal = state?.game?.boundary_grace_s || 15;
  const remainingGraceS = outOfBoundsSince
    ? Math.max(0, graceSecondsTotal - Math.floor((now - outOfBoundsSince) / 1000))
    : graceSecondsTotal;

  const isMapLocked = useMemo(() => {
    if (!state) return false;
    const lockedParam = (state.game.mode_params as any)?.locked_map;
    if (lockedParam !== undefined && lockedParam !== null) {
      return Boolean(lockedParam);
    }
    const difficulty = (state.game as any).difficulty || 'standard';
    return difficulty === 'hardcore' || difficulty === 'blackout' || difficulty === 'extreme';
  }, [state]);

  const isBlackoutMode = useMemo(() => {
    if (!state) return false;
    const diff = (state.game as any).difficulty;
    const params = (state.game.mode_params as any) || {};
    return (
      diff === 'blackout' ||
      diff === 'extreme' ||
      Boolean(params.blackout) ||
      Boolean(params.radar_only)
    );
  }, [state]);

  // User preference: headstart mini-map enabled & default corner
  const [minimapEnabled, setMinimapEnabled] = useState(true);
  const [defaultCorner, setDefaultCorner] = useState<MiniMapCorner>('top-right');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [storedEnabled, storedCorner] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_MINIMAP_ENABLED),
          AsyncStorage.getItem(STORAGE_KEY_MINIMAP_CORNER),
        ]);
        if (!mounted) return;
        if (storedEnabled !== null) {
          setMinimapEnabled(storedEnabled !== 'false');
        }
        if (
          storedCorner &&
          ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(storedCorner)
        ) {
          setDefaultCorner(storedCorner as MiniMapCorner);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const isHeadStart = state?.game?.status === 'head_start';
  const showHeadStartMiniMap = isHeadStart && myRole === 'runner' && minimapEnabled && !isPinpoint;

  const headstartSecondsLeft = useMemo(() => {
    if (!state || !isHeadStart || !state.game.live_at) return null;
    return Math.max(0, Math.ceil((Date.parse(state.game.live_at) - serverNow) / 1000));
  }, [state, isHeadStart, serverNow]);

  const enrichedState = useMemo(() => {
    if (!state) return null;
    if (isPinpoint) {
      const roundDur = activePinpointRound?.durationSec ?? 180;
      const elapsedSec = pinpointClueState?.elapsedSec ?? 0;
      const roundRemainingSec = Math.max(0, roundDur - elapsedSec);
      const t1 = Math.round(roundDur * 0.25);
      const t2 = Math.round(roundDur * 0.5);
      const t3 = Math.round(roundDur * 0.75);
      let nextClueInSec: number | null = null;
      let nextClueLabel: string | null = null;
      if (pinpointSubPhase === 'active') {
        if (elapsedSec < t1) {
          nextClueInSec = t1 - elapsedSec;
          nextClueLabel = 'SONAR';
        } else if (elapsedSec < t2) {
          nextClueInSec = t2 - elapsedSec;
          nextClueLabel = 'SECTOR';
        } else if (elapsedSec < t3) {
          nextClueInSec = t3 - elapsedSec;
          nextClueLabel = 'AZIMUTH';
        }
      }
      return {
        ...state,
        pinpoint: activePinpointRound
          ? {
              current_round: activePinpointRound.roundNumber,
              total_rounds: pinpointRounds.length,
              round_title: activePinpointRound.title,
              round_remaining_s: roundRemainingSec,
              next_clue_in_s: nextClueInSec,
              next_clue_label: nextClueLabel,
              phase_mode: pinpointSubPhase,
              waiting_for_rival: pinpointWaitingForRival,
              target_photo_url: activePinpointRound.targetPhotoUrl,
              target_lat: activePinpointRound.latitude,
              target_lng: activePinpointRound.longitude,
              clues_unlocked: pinpointClueState?.level ?? 0,
              sonar_aura_color: pinpointClueState?.sonarAuraColor ?? null,
              sector_quadrant: pinpointClueState?.sectorQuadrant ?? null,
              bearing_to_target_deg: pinpointClueState?.bearingToTargetDeg ?? null,
              cumulative_score: pinpointCumulativeScore,
            }
          : null,
      } as any;
    }
    if (!isOutbreakHorde) return state;
    return {
      ...state,
      game: {
        ...state.game,
        mode_data: {
          bio_health_seconds: bioHealth,
          max_health_seconds: 360,
          nearest_antidote_m: nearestAntidoteDistM,
          dynamic_zones: dynamicZones,
        },
      },
    };
  }, [
    state,
    isPinpoint,
    activePinpointRound,
    pinpointRounds.length,
    pinpointSubPhase,
    pinpointWaitingForRival,
    pinpointClueState,
    pinpointCumulativeScore,
    isOutbreakHorde,
    bioHealth,
    nearestAntidoteDistM,
    dynamicZones,
  ]);

  const widgetProps = useMemo(() => {
    if (!enrichedState) return null;
    return {
      gameId,
      state: enrichedState,
      actions: actionsWithBle,
      ownFix,
      serverNow,
      myRole,
      phase: enrichedState.game.status,
      isCompact,
      bleArming: bleEvaluation,
    };
  }, [actionsWithBle, bleEvaluation, gameId, isCompact, myRole, ownFix, serverNow, enrichedState]);

  // Slot distribution
  const {
    topWidgets,
    bannerWidgets,
    actionWidgets,
    overlayWidgets,
    mapLayerWidgets,
    sheetWidgets,
  } = useMemo(() => {
    const top: React.ReactNode[] = [];
    const banner: React.ReactNode[] = [];
    const actionsList: React.ReactNode[] = [];
    const overlay: React.ReactNode[] = [];
    const mapLayers: React.ReactNode[] = [];
    const sheet: React.ReactNode[] = [];

    if (!widgetProps || !state) {
      return {
        topWidgets: null,
        bannerWidgets: null,
        actionWidgets: [],
        overlayWidgets: null,
        mapLayerWidgets: null,
        sheetWidgets: null,
      };
    }

    const phase = state.game.status;
    const allWidgets = getActiveHudWidgets(modeId, modifiers, roles);

    for (const w of allWidgets) {
      // Check role and phase compatibility
      const matchesRole = w.roles.includes(myRole) || w.roles.includes('solo');
      const matchesPhase = w.phases.includes(phase);
      if (!matchesRole || !matchesPhase) continue;

      const rendered = <w.Component key={w.id} {...widgetProps} />;

      switch (w.slot) {
        case 'top':
          top.push(rendered);
          break;
        case 'banner':
          banner.push(rendered);
          break;
        case 'actions':
          actionsList.push(rendered);
          break;
        case 'overlay':
          overlay.push(rendered);
          break;
        case 'mapLayer':
          mapLayers.push(rendered);
          break;
        case 'sheet':
          sheet.push(rendered);
          break;
      }
    }

    return {
      topWidgets: top.length > 0 ? <View style={{ gap: 4 }}>{top}</View> : null,
      bannerWidgets: banner.length > 0 ? <View style={{ gap: 6 }}>{banner}</View> : null,
      actionWidgets: actionsList,
      overlayWidgets: overlay.length > 0 ? <>{overlay}</> : null,
      mapLayerWidgets: mapLayers.length > 0 ? <>{mapLayers}</> : null,
      sheetWidgets: sheet.length > 0 ? <View style={{ gap: 8 }}>{sheet}</View> : null,
    };
  }, [modeId, modifiers, myRole, roles, state, widgetProps]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: tokens.colors.background }]}>
        <ActivityIndicator color={tokens.colors.primary} size="large" />
        <Text variant="label" style={{ marginTop: 12, color: tokens.colors.textMuted }}>
          JOINING GAME...
        </Text>
      </View>
    );
  }

  if (error || !state) {
    return (
      <View style={[styles.center, { backgroundColor: tokens.colors.background }]}>
        <Text variant="title" style={{ color: tokens.colors.danger }}>
          CONNECTION LOST
        </Text>
        <Text variant="body" style={{ color: tokens.colors.textMuted, marginTop: 8 }}>
          {error || 'Unable to load game state.'}
        </Text>
      </View>
    );
  }

  // Common Header & Banners (rendered inside unified topStack column in layouts)
  const commonTop = (
    <>
      <HudFrame
        extraChips={topWidgets}
        isCompact={isCompact}
        muted={muted}
        onToggleCompact={() => setIsCompact((c) => !c)}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleSfx={async () => {
          const next = await toggleAudioMuted();
          setSfxMuted(next);
        }}
        serverNow={serverNow}
        sfxMuted={sfxMuted}
        state={enrichedState ?? state}
      />
      <PhaseBanner
        actions={actions}
        isOutOfBounds={isOutOfBounds}
        remainingGraceS={remainingGraceS}
        serverNow={serverNow}
        state={state}
        vehicleWarning={state.safety?.vehicle_warning}
      />
      <TrackingStatus
        accuracyM={fix?.accuracy ?? null}
        backgroundSharing={backgroundSharing}
        deadZoneQueueCount={deadZoneQueueCount}
        powerTier={powerTier}
        onOpenSettings={() => void openLocationSettings()}
        onRetry={() => void startSharing()}
        sharing={sharing}
      />
      <EventFeed events={state.events || []} maxEvents={1} serverNow={serverNow} />
    </>
  );

  return (
    <View style={[styles.screen, { backgroundColor: tokens.colors.background }]}>
      {/* Tactical Canvas: Blackout Radial Heatmap Radar OR MapView */}
      {isBlackoutMode ? (
        <TacticalRadarCanvas
          area={state.game.area}
          extraction={
            (state.game as any).extraction || (state as any).relay_heist?.extraction || null
          }
          jail={state.game.jail}
          myRole={myRole}
          ownFix={ownFix}
          pings={pings}
          players={state.players}
          safeZones={(state.game as any).safe_zones || []}
          dynamicZones={dynamicZones}
          tagRadiusM={state.game.tag_radius_m || 20}
          target={target}
          teammates={teammates}
          userHeading={userHeading}
        />
      ) : showHeadStartMiniMap ? (
        <MovableCornerMiniMap
          initialCorner={defaultCorner}
          borderColor={colors.runner}
          backgroundColor={colors.surface}
          onCornerChange={(c) => setDefaultCorner(c)}
        >
          <MapView
            area={state.game.area}
            modeLayers={mapLayerWidgets}
            onPressMap={undefined}
            ownFix={ownFix}
            pings={pings}
            tagRadiusM={state.game.tag_radius_m || 20}
            target={target}
            targetRadiusM={state.game.target_radius_m || 25}
            teammates={teammates}
            isMapLocked={isMapLocked}
            userHeading={userHeading}
            role={myRole}
          />
          <View style={[styles.miniMapBadge, { backgroundColor: colors.runner }]}>
            <Text style={styles.miniMapBadgeText}>TACTICAL RADAR</Text>
          </View>
        </MovableCornerMiniMap>
      ) : (
        <MapView
          area={state.game.area}
          modeLayers={mapLayerWidgets}
          onPressMap={undefined}
          ownFix={ownFix}
          pings={pings}
          tagRadiusM={state.game.tag_radius_m || 20}
          target={target}
          targetRadiusM={state.game.target_radius_m || 25}
          teammates={teammates}
          isMapLocked={isMapLocked}
          userHeading={userHeading}
          role={myRole}
          zoomLevel={mapZoom}
          is3dIndoor={Boolean((state.game.mode_params as any)?.indoor_3d?.enabled)}
          currentFloor={currentFloor}
          floorHeightM={Number((state.game.mode_params as any)?.indoor_3d?.floor_height_m ?? 3.3)}
          maxFloor={Number((state.game.mode_params as any)?.indoor_3d?.max_floor ?? 4)}
          selectedFootprint={
            Array.isArray((state.game.mode_params as any)?.indoor_3d?.footprint)
              ? ((state.game.mode_params as any).indoor_3d.footprint as [number, number][])
              : null
          }
        />
      )}

      {/* Off-Screen Edge Reticles for Tactical Objectives */}
      {!showHeadStartMiniMap && (
        <OffScreenObjectiveReticles
          ownFix={ownFix}
          userHeading={userHeading}
          isMapLocked={isMapLocked}
          objectives={tacticalObjectives}
        />
      )}

      {/* Proximity Threat Edge Glow Vignette (Escalating Warning) */}
      {nearestOpponentDistM !== null && nearestOpponentDistM < 30 && (
        <View
          pointerEvents="none"
          style={[
            styles.threatVignette,
            {
              borderColor:
                nearestOpponentDistM < 15 ? 'rgba(255, 59, 48, 0.75)' : 'rgba(255, 184, 0, 0.55)',
              borderWidth: nearestOpponentDistM < 15 ? 5 : 3,
            },
          ]}
        />
      )}

      {/* Runner Headstart Directives Overlay Or Normal Role Layout */}
      {showHeadStartMiniMap ? (
        <View
          style={[
            styles.headstartScreen,
            {
              paddingTop: Math.max(insets.top, 16) + 20,
              paddingBottom: Math.max(insets.bottom, 16) + 20,
            },
          ]}
        >
          {/* Top Info Bar */}
          <View style={styles.headstartHeaderRow}>
            <View
              style={[
                styles.headstartStatusPill,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.runner },
              ]}
            >
              <Ionicons name="flash" size={14} color={colors.runner} />
              <Text
                variant="caption"
                style={{ color: colors.runner, fontWeight: '800', marginLeft: 6 }}
              >
                RUNNER HEADSTART
              </Text>
            </View>
          </View>

          {/* Central Countdown & Scatter Directives */}
          <View style={styles.headstartCountdownCenter}>
            <Text
              variant="caption"
              style={{ color: colors.textMuted, letterSpacing: 2, marginBottom: 8 }}
            >
              HUNTER PURSUIT COMMENCES IN
            </Text>
            <Text
              variant="display"
              style={{
                color: colors.runner,
                fontSize: 76,
                fontWeight: '900',
                lineHeight: 80,
                fontVariant: ['tabular-nums'],
              }}
            >
              {headstartSecondsLeft !== null ? `${headstartSecondsLeft}s` : '--'}
            </Text>
            <Text
              variant="title"
              style={{
                color: colors.text,
                letterSpacing: 2,
                fontSize: 18,
                fontWeight: '800',
                marginTop: 14,
                textAlign: 'center',
              }}
            >
              SCATTER & REACH COVER
            </Text>
            <Text
              variant="body"
              style={{
                color: colors.textMuted,
                textAlign: 'center',
                marginTop: 10,
                maxWidth: 320,
                lineHeight: 20,
                fontSize: 14,
              }}
            >
              Hunters held at spawn until timer ends.
            </Text>
          </View>

          {/* Bottom Directives & Radar Card */}
          <View style={styles.headstartDirectivesCard}>
            <Card
              variant="elevated"
              style={[
                styles.directiveCard,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.borderDark },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons
                  name={isMapLocked ? 'compass-outline' : 'navigate-outline'}
                  size={22}
                  color={colors.primary}
                  style={{ marginRight: 12 }}
                />
                <View style={{ flex: 1 }}>
                  <Text variant="label" style={{ color: colors.primary }}>
                    {isMapLocked ? 'COMPASS LOCKED' : 'MAP VIEW'}
                  </Text>
                  <Text variant="caption" style={{ color: colors.textMuted, marginTop: 2 }}>
                    {isMapLocked
                      ? 'Centered on your position and turns as you rotate.'
                      : 'Mini-map active. Full map opens when gameplay starts.'}
                  </Text>
                </View>
              </View>
            </Card>
          </View>
        </View>
      ) : sprintMode ? (
        <SprintLayout
          {...widgetProps!}
          onExitSprint={() => setSprintMode(false)}
          onOpenSos={() => setSosVisible(true)}
          primaryAction={actionWidgets[0]}
        />
      ) : myRole === 'operator' ? (
        <OperatorLayout
          {...widgetProps!}
          actionWidgets={actionWidgets}
          bannerWidgets={bannerWidgets}
          overlayWidgets={overlayWidgets}
          sheetWidgets={sheetWidgets}
          topWidgets={commonTop}
        />
      ) : myRole === 'spectator' ? (
        <SpectatorLayout
          {...widgetProps!}
          bannerWidgets={bannerWidgets}
          overlayWidgets={overlayWidgets}
          sheetWidgets={sheetWidgets}
          topWidgets={commonTop}
        />
      ) : myRole === 'hunter' ? (
        <HunterLayout
          {...widgetProps!}
          actionWidgets={actionWidgets}
          bannerWidgets={bannerWidgets}
          overlayWidgets={overlayWidgets}
          sheetWidgets={sheetWidgets}
          topWidgets={commonTop}
        />
      ) : (
        <RunnerLayout
          {...widgetProps!}
          actionWidgets={actionWidgets}
          bannerWidgets={bannerWidgets}
          overlayWidgets={overlayWidgets}
          sheetWidgets={sheetWidgets}
          topWidgets={commonTop}
        />
      )}

      {/* Universal Emergency SOS Sheet */}
      <SosSheet actions={actions} onClose={() => setSosVisible(false)} visible={sosVisible} />

      {/* Periodic Safety Check-in Modal (NF-06) — suppressed while full-screen modal/viewfinder is open */}
      <SafetyCheckinModal
        countdownSeconds={checkinCountdown}
        onConfirmOk={handleCheckinOk}
        onTriggerSos={handleCheckinSos}
        visible={
          checkinVisible &&
          !sosVisible &&
          !pinpointViewfinderOpen &&
          !pinpointLastResult &&
          !roleRevealVisible
        }
      />

      {/* Indoor 3D Z-Axis Floor Elevator Rail (when indoor_3d.enabled) */}
      {(() => {
        if (!indoorEnabledTop || showHeadStartMiniMap || sprintMode) return null;

        const occupancy: FloorOccupancyBadge[] = teammates
          .filter((m) => typeof m.floor_level === 'number')
          .map((m) => ({
            floor: m.floor_level as number,
            color: m.color || colors.heatCold,
          }));

        return (
          <View
            style={[
              styles.floorRailDock,
              leftHandedHud ? { right: 14, left: undefined } : { left: 14, right: undefined },
            ]}
          >
            <FloorElevatorRail
              minFloor={indoorBoundsTop.minFloor}
              maxFloor={indoorBoundsTop.maxFloor}
              currentFloor={currentFloor}
              onSelectFloor={(floor) => {
                if (floor !== currentFloor) {
                  pushPlayerFloor(floor);
                }
              }}
              occupancy={occupancy}
              barometerActive={baroState.available && baroState.calibrated}
              onTarePress={() => {
                baroState.tareGroundNow();
                pushPlayerFloor(0);
              }}
            />
          </View>
        );
      })()}

      {/* Map Zoom Controls (+/- is the only map interaction) */}
      {!isBlackoutMode && !showHeadStartMiniMap && !sprintMode && (
        <View
          style={[
            styles.zoomDock,
            leftHandedHud ? { left: 14, right: undefined } : undefined,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderDark,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom in map"
            onPress={() => {
              triggerHaptic('buttonTap');
              setMapZoom((z) => Math.min(19.0, Math.round((z + 0.75) * 100) / 100));
            }}
            style={styles.zoomBtn}
          >
            <Ionicons name="add" size={20} color={colors.text} />
          </Pressable>
          <View style={[styles.zoomDivider, { backgroundColor: colors.borderDark }]} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Zoom out map"
            onPress={() => {
              triggerHaptic('buttonTap');
              setMapZoom((z) => Math.max(13.0, Math.round((z - 0.75) * 100) / 100));
            }}
            style={styles.zoomBtn}
          >
            <Ionicons name="remove" size={20} color={colors.text} />
          </Pressable>
        </View>
      )}

      {/* Emergency SOS Corner Trigger (bottom-left, clears centered action bar) */}
      {!sprintMode && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Emergency SOS and Pause"
          onPress={() => setSosVisible(true)}
          style={[
            styles.sosFab,
            leftHandedHud ? { right: 16, left: undefined } : undefined,
            {
              bottom: Math.max(insets.bottom, 16) + 12,
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.danger,
            },
          ]}
        >
          <Ionicons name="shield-half-outline" size={18} color={colors.danger} />
          <Text variant="label" style={{ color: colors.danger, fontSize: 10, fontWeight: '800' }}>
            SOS
          </Text>
        </Pressable>
      )}

      {/* Team Radio Floating Trigger (squad chase modes only — excluded in Pinpoint, Ghost Duel, Assassin Ring & Spectators) */}
      {myRole !== 'spectator' &&
        !sprintMode &&
        !isPinpoint &&
        modeId !== 'ghost_duel' &&
        modeId !== 'assassin_ring' && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open Team Radio"
            onPress={() => {
              setRadioVisible(true);
              setUnreadRadioCount(0);
            }}
            style={[
              styles.radioFab,
              leftHandedHud ? { left: 16, right: undefined } : undefined,
              {
                bottom: Math.max(insets.bottom, 16) + 12,
                backgroundColor: colors.surfaceElevated,
                borderColor: myRole === 'hunter' ? colors.danger : colors.primary,
              },
            ]}
          >
            <Ionicons
              name="radio-outline"
              size={22}
              color={myRole === 'hunter' ? colors.danger : colors.primary}
            />
            {unreadRadioCount > 0 && (
              <View style={[styles.unreadBadge, { backgroundColor: colors.accent }]}>
                <Text variant="caption" style={{ color: '#000', fontSize: 10, fontWeight: '700' }}>
                  {unreadRadioCount}
                </Text>
              </View>
            )}
          </Pressable>
        )}

      {/* Organiser Offline Start Code Trigger */}
      {(() => {
        const me = state ? selectMyPlayer(state) : null;
        const isOrganiser = Boolean(
          me &&
          state &&
          (state.game.host_id === me.user_id ||
            (Array.isArray(state.game.co_host_ids) && state.game.co_host_ids.includes(me.user_id))),
        );
        const canShowStartCode =
          isOrganiser &&
          !sprintMode &&
          ['countdown', 'head_start', 'live'].includes(state?.game?.status || '');
        if (!canShowStartCode) return null;

        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View Offline Start Code QR"
            onPress={() => {
              triggerHaptic('buttonTap');
              setStartQrVisible(true);
            }}
            style={[
              styles.startCodeFab,
              leftHandedHud ? { left: 74, right: undefined } : undefined,
              {
                bottom: Math.max(insets.bottom, 16) + 12,
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.warning,
              },
            ]}
          >
            <Ionicons name="qr-code-outline" size={20} color={colors.warning} />
          </Pressable>
        );
      })()}

      {state && (
        <LobbyInviteModal
          visible={startQrVisible}
          code={state.game.code}
          modeId={state.game.mode_id || state.game.mode}
          modeName={state.game.mode}
          playerCount={state.players.length}
          initialTab="start"
          startBundle={
            {
              version: 1,
              gameId: state.game.id,
              code: state.game.code,
              modeId: state.game.mode_id || state.game.mode,
              modeName: state.game.mode,
              headStartS: state.game.head_start_s,
              durationS: state.game.duration_s,
              endRallyS: Number((state.game.mode_params as any)?.end_rally_s ?? 0),
              pingIntervalS: state.game.ping_interval_s,
              startedAtMs: state.game.head_start_at
                ? Date.parse(state.game.head_start_at)
                : Math.round(serverNow),
              area: {
                latitude: state.game.area.latitude,
                longitude: state.game.area.longitude,
                radiusM: state.game.area.radius_m || 500,
              },
              ...(state.game.mode_id === 'outbreak_horde'
                ? {
                    initialHealthS: Number(
                      (state.game.mode_params as any)?.outbreak_horde?.initial_health_s ?? 360,
                    ),
                  }
                : {}),
            } satisfies OfflineMatchBundle
          }
          onClose={() => setStartQrVisible(false)}
        />
      )}

      {/* Team Radio Sheet (NF-07 & NF-08) */}
      {myRole !== 'spectator' &&
        !isPinpoint &&
        modeId !== 'ghost_duel' &&
        modeId !== 'assassin_ring' && (
          <TeamRadioSheet
            visible={radioVisible}
            gameId={gameId}
            myTeam={myRole === 'hunter' ? 'hunter' : 'runner'}
            myUserId={selectMyPlayer(state)?.user_id}
            onClose={() => setRadioVisible(false)}
            onUnreadChange={(delta) => setUnreadRadioCount((c) => c + delta)}
          />
        )}

      {/* Pinpoint Live Onion-Skin Camera Viewfinder */}
      {isPinpoint && activePinpointRound && (
        <PinpointViewfinder
          visible={pinpointViewfinderOpen}
          mode={pinpointSubPhase === 'scouting' ? 'scout' : 'hunt'}
          targetPhotoUrl={activePinpointRound.targetPhotoUrl}
          roundNumber={activePinpointRound.roundNumber}
          totalRounds={pinpointRounds.length}
          currentHeadingDeg={userHeading ?? 0}
          gpsAccuracyM={fix?.accuracy ?? 3.5}
          onClose={() => setPinpointViewfinderOpen(false)}
          onSubmitShot={(_opacity, photoUri) => void handleSubmitPinpointShot(photoUri)}
        />
      )}

      {/* Pinpoint Mid-Match Celebratory Round Score Overlay */}
      {isPinpoint && pinpointLastResult && (
        <View style={styles.pinpointResultBackdrop}>
          <View style={styles.pinpointResultCard}>
            <Text style={styles.pinpointResultSub}>
              Round {pinpointLastResult.roundNumber} · {pinpointLastResult.title}
            </Text>
            <Text style={styles.pinpointResultScore}>
              +{pinpointLastResult.breakdown.totalScore} PTS
            </Text>
            <View style={styles.pinpointResultMetrics}>
              <Text style={styles.pinpointResultMetricText}>
                Dist: {pinpointLastResult.breakdown.distanceErrorM.toFixed(1)}m
              </Text>
              <Text style={styles.pinpointResultMetricText}>
                Angle: {pinpointLastResult.breakdown.headingErrorDeg.toFixed(1)}°
              </Text>
              <Text style={styles.pinpointResultMetricText}>
                Bonus: {pinpointLastResult.breakdown.clueMultiplier.toFixed(1)}x
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                const isFinal = pinpointLastResult.isFinalRound;
                setPinpointLastResult(null);
                if (isFinal) {
                  void (async () => {
                    await actions.finishPinpointMatch?.();
                    router.replace({ pathname: '/result/[id]', params: { id: gameId } });
                  })();
                } else {
                  setPinpointRoundIndex((idx) => idx + 1);
                  setPinpointSubPhase(
                    pinpointPhotoSource === 'scout_and_swap' ? 'scouting' : 'active',
                  );
                  setPinpointRoundStartedAtMs(Date.now());
                }
              }}
              style={styles.pinpointResultBtn}
            >
              <Text style={styles.pinpointResultBtnText}>
                {pinpointLastResult.isFinalRound ? 'VIEW FINAL RESULTS' : 'NEXT ROUND'}
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Post-Match Return-to-Start Rally Overlay */}
      {state?.game?.status === 'ended' && endRallyS > 0 && !rallySkipped && rallyRemainingS > 0 && (
        <View style={styles.pinpointResultBackdrop}>
          <View style={styles.pinpointResultCard}>
            <Text style={[styles.pinpointResultBadge, { color: colors.accent }]}>
              RETURN TO START
            </Text>
            <Text style={styles.pinpointResultScore}>
              {Math.floor(rallyRemainingS / 60)}:{String(rallyRemainingS % 60).padStart(2, '0')}
            </Text>
            <View style={styles.pinpointResultMetrics}>
              <Text style={styles.pinpointResultMetricText}>
                {ownFix && state.game.area
                  ? `${formatReturnBearing(
                      ownFix.latitude,
                      ownFix.longitude,
                      state.game.area.latitude,
                      state.game.area.longitude,
                      distanceM(ownFix, state.game.area),
                    )} back to start`
                  : 'Head back to the starting point.'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip rally timer and view results"
              onPress={() => {
                triggerHaptic('buttonTap');
                setRallySkipped(true);
              }}
              style={styles.pinpointResultBtn}
            >
              <Text style={styles.pinpointResultBtnText}>VIEW RESULTS</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* SCRAM / Among Us-style Full-Screen Role Reveal at Launch */}
      {roleRevealSummary && (
        <RoleReveal
          visible={roleRevealVisible}
          role={roleRevealSummary.role}
          roleTitle={roleRevealSummary.roleTitle}
          codename={myPlayer?.display_name}
          briefing={roleRevealSummary.briefing}
          intelRules={roleRevealSummary.intelRules}
          teamStats={roleRevealSummary.teamStats}
          ctaLabel={roleRevealSummary.ctaLabel}
          isBlindRandom={isBlindRandomEnabled(state?.game?.mode_params as any)}
          complexity={roleRevealSummary.complexity}
          onAcknowledge={handleAcknowledgeRoleReveal}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  zoomDock: {
    position: 'absolute',
    right: 14,
    top: '50%',
    marginTop: -44,
    width: 42,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    zIndex: 45,
  },
  floorRailDock: {
    position: 'absolute',
    left: 14,
    top: '44%',
    marginTop: -80,
    zIndex: 45,
  },
  zoomBtn: {
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    height: 1,
    width: '100%',
  },
  sosFab: {
    position: 'absolute',
    left: 16,
    bottom: 28,
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    zIndex: 50,
  },
  radioFab: {
    position: 'absolute',
    right: 16,
    bottom: 28,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    zIndex: 50,
  },
  unreadBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  startCodeFab: {
    position: 'absolute',
    right: 74,
    bottom: 28,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    zIndex: 50,
  },
  miniMapBadge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 3,
    alignItems: 'center',
  },
  miniMapBadgeText: {
    color: '#000',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headstartScreen: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    zIndex: 30,
  },
  headstartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headstartStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  headstartCountdownCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
  },
  headstartDirectivesCard: {
    width: '100%',
  },
  directiveCard: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  threatVignette: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 45,
    backgroundColor: 'transparent',
  },
  pinpointResultBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 10, 14, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 999,
  },
  pinpointResultCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#16151D',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#C8FF00',
    padding: 20,
    alignItems: 'center',
  },
  pinpointResultSub: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    letterSpacing: 1,
    color: '#00F0FF',
    marginBottom: 6,
  },
  pinpointResultBadge: {
    fontFamily: 'Archivo-Black',
    fontSize: 18,
    letterSpacing: 1,
    marginBottom: 4,
  },
  pinpointResultScore: {
    fontFamily: 'Archivo-Black',
    fontSize: 32,
    color: '#C8FF00',
    marginBottom: 12,
  },
  pinpointResultMetrics: {
    width: '100%',
    backgroundColor: '#1E1D2A',
    borderRadius: 8,
    padding: 10,
    gap: 4,
    marginBottom: 16,
    alignItems: 'center',
  },
  pinpointResultMetricText: {
    fontFamily: 'SegoeUI-Bold',
    fontSize: 11,
    color: '#94A3B8',
  },
  pinpointResultBtn: {
    width: '100%',
    backgroundColor: '#C8FF00',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  pinpointResultBtnText: {
    fontFamily: 'Archivo-Black',
    fontSize: 13,
    color: '#000000',
    letterSpacing: 1,
  },
});
