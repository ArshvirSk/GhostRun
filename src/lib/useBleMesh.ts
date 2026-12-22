import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type BleCapabilities,
  type BleStartResult,
  getBleCapabilities,
  isBleMeshEnabled,
  isBleNativeSupported,
  requestBleMeshPermissions,
  startBleMesh,
  stopBleMesh,
  subscribeBlePackets,
  updateBleMeshFrame,
} from './bleMesh';
import {
  type BleArmingEvaluation,
  type BleEventKind,
  type BleOfflineGossipRecord,
  type BlePeerTrack,
  type BleTeamRole,
  encodeBleFrameBase64,
  evaluateBleTagArming,
  hashGameId32,
  hashPlayerSlot16,
  ingestBlePacket,
  mergeOfflineGossipRecord,
} from './bleMeshCore';

export interface UseBleMeshOptions {
  enabled: boolean;
  gameId: string;
  playerKey: string;
  team: BleTeamRole;
  floor: number;
  baroCalibrated?: boolean;
  indoorFloorEnforced?: boolean;
  targetTeam?: BleTeamRole | 'any';
  armDistanceM?: number;
  cloaked?: boolean;
  outgoingEventKind?: BleEventKind;
  outgoingTargetHash?: number;
  onTagGossipReceived?: (record: BleOfflineGossipRecord) => void;
}

export interface UseBleMeshResult {
  nativeSupported: boolean;
  capabilities: BleCapabilities | null;
  meshState: BleStartResult | null;
  peers: BlePeerTrack[];
  evaluation: BleArmingEvaluation;
  gossipQueue: BleOfflineGossipRecord[];
  requestPermissionsAndStart: () => Promise<boolean>;
}

/**
 * Live phone-to-phone BLE proximity & offline tag gossip hook.
 * Safe no-op in Web / iOS / headless Node while active on native Android builds.
 */
export function useBleMesh(options: UseBleMeshOptions): UseBleMeshResult {
  const {
    enabled,
    gameId,
    playerKey,
    team,
    floor,
    baroCalibrated = false,
    indoorFloorEnforced = false,
    targetTeam = 'runner',
    armDistanceM = 12,
    cloaked = false,
    outgoingEventKind = 'beacon',
    outgoingTargetHash = 0,
    onTagGossipReceived,
  } = options;

  const [capabilities, setCapabilities] = useState<BleCapabilities | null>(null);
  const [meshState, setMeshState] = useState<BleStartResult | null>(null);
  const [peersMap, setPeersMap] = useState<Record<number, BlePeerTrack>>({});
  const [gossipQueue, setGossipQueue] = useState<BleOfflineGossipRecord[]>([]);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [retryTrigger, setRetryTrigger] = useState(0);

  const seqRef = useRef(0);
  const peersRef = useRef<Record<number, BlePeerTrack>>({});
  const onGossipRef = useRef(onTagGossipReceived);

  useEffect(() => {
    onGossipRef.current = onTagGossipReceived;
  }, [onTagGossipReceived]);

  const gameHash = useMemo(() => hashGameId32(gameId), [gameId]);
  const ownSlotHash = useMemo(() => hashPlayerSlot16(playerKey), [playerKey]);
  const nativeSupported = isBleNativeSupported();
  const isActive = Boolean(enabled && gameId && playerKey && nativeSupported);

  const buildNextFrame = useCallback(() => {
    seqRef.current = (seqRef.current + 1) & 0xff;
    return encodeBleFrameBase64({
      gameHash,
      slotHash: ownSlotHash,
      team,
      floor,
      seq: seqRef.current,
      eventKind: outgoingEventKind,
      eventTargetHash: outgoingTargetHash,
      baroCalibrated,
      cloaked,
    });
  }, [
    gameHash,
    ownSlotHash,
    team,
    floor,
    outgoingEventKind,
    outgoingTargetHash,
    baroCalibrated,
    cloaked,
  ]);

  const buildNextFrameRef = useRef(buildNextFrame);
  useEffect(() => {
    buildNextFrameRef.current = buildNextFrame;
  }, [buildNextFrame]);

  // Refresh expiry timer every 3s so lost peers drop cleanly even when no packets arrive
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setTickNow(Date.now()), 3000);
    return () => clearInterval(t);
  }, [enabled]);

  // Start / stop native BLE advertiser + scanner
  useEffect(() => {
    if (!isActive) return;

    let cancelled = false;
    let sub: { remove: () => void } | null = null;

    void (async () => {
      const prefEnabled = await isBleMeshEnabled();
      if (cancelled || !prefEnabled) return;

      const caps = await getBleCapabilities();
      if (cancelled) return;
      setCapabilities(caps);

      if (!caps.hasBle || !caps.isEnabled || !caps.hasPermissions) {
        setMeshState({
          scanning: false,
          advertising: false,
          reason: !caps.hasBle
            ? 'no_ble_hardware'
            : !caps.isEnabled
              ? 'bluetooth_disabled'
              : 'missing_permissions',
        });
        return;
      }

      sub = subscribeBlePackets((packet) => {
        if (cancelled) return;
        const res = ingestBlePacket({
          peers: peersRef.current,
          packet,
          expectedGameHash: gameHash,
          ownSlotHash,
          nowMs: Date.now(),
        });
        peersRef.current = res.peers;
        setPeersMap(res.peers);

        if (res.gossipRecord) {
          setGossipQueue((prev) => {
            const merged = mergeOfflineGossipRecord(prev, res.gossipRecord!);
            if (merged.added) {
              onGossipRef.current?.(res.gossipRecord!);
            }
            return merged.queue;
          });
        }
      });

      const started = await startBleMesh(buildNextFrameRef.current());
      if (!cancelled) setMeshState(started);
    })();

    return () => {
      cancelled = true;
      sub?.remove();
      peersRef.current = {};
      void stopBleMesh();
    };
  }, [isActive, gameHash, ownSlotHash, retryTrigger]);

  // Push updated frame whenever floor / cloak / gossip payload changes while mesh is active
  useEffect(() => {
    if (!isActive || !meshState?.scanning) return;
    void updateBleMeshFrame(buildNextFrame());
  }, [isActive, meshState?.scanning, buildNextFrame]);

  const requestPermissionsAndStart = useCallback(async (): Promise<boolean> => {
    const res = await requestBleMeshPermissions();
    const caps = await getBleCapabilities();
    setCapabilities(caps);
    setRetryTrigger((n) => n + 1);
    return res === 'granted' && caps.hasPermissions;
  }, []);

  const effectivePeersMap = useMemo(() => (isActive ? peersMap : {}), [isActive, peersMap]);
  const effectiveMeshState = isActive ? meshState : null;

  const evaluation = useMemo(
    () =>
      evaluateBleTagArming(effectivePeersMap, {
        myFloor: floor,
        indoorFloorEnforced,
        targetTeam,
        armDistanceM,
        nowMs: tickNow,
      }),
    [effectivePeersMap, floor, indoorFloorEnforced, targetTeam, armDistanceM, tickNow],
  );

  const peers = useMemo(
    () => Object.values(effectivePeersMap).sort((a, b) => a.distanceM - b.distanceM),
    [effectivePeersMap],
  );

  return {
    nativeSupported,
    capabilities,
    meshState: effectiveMeshState,
    peers,
    evaluation,
    gossipQueue,
    requestPermissionsAndStart,
  };
}
