import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useTheme } from '../src/theme/ThemeProvider';
import { Text } from '../src/ui/Text';
import { Card } from '../src/ui/Card';
import { Button } from '../src/ui/Button';
import { Chip } from '../src/ui/Chip';
import { triggerHaptic } from '../src/motion/haptics';
import { formatFloorLabel } from '../src/lib/barometerCore';
import { formatBleSlotHex, type BleOfflineGossipRecord } from '../src/lib/bleMeshCore';
import { useBarometerFloor } from '../src/lib/useBarometerFloor';
import { useBleMesh } from '../src/lib/useBleMesh';
import { distanceM } from '../src/lib/geo';
import { formatReturnBearing } from '../src/lib/publicDiscoveryCore';
import { getOrCreateQrUri } from '../src/lib/qrCache';
import {
  appendOfflineTag,
  clearOfflineBundle,
  computeOfflineMatchClock,
  encodePlayerTagQr,
  loadActiveOfflineBundle,
  OfflineMatchBundle,
  parseOfflineStartUrl,
  parsePlayerTagQr,
  saveOfflineBundle,
} from '../src/lib/offlineStartSync';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function OfflineRoundScreen() {
  const { colors, spacing, radii } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [bundle, setBundle] = useState<OfflineMatchBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ownFix, setOwnFix] = useState<{ latitude: number; longitude: number } | null>(null);
  const [passQrVisible, setPassQrVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [localRole, setLocalRole] = useState<'runner' | 'hunter'>('runner');
  const [currentFloor, setCurrentFloor] = useState(0);
  const [bleGossipTarget, setBleGossipTarget] = useState<number>(0);
  const bleGossipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [deviceSlotKey] = useState(() => `offline-${Math.random().toString(36).slice(2, 10)}`);

  useEffect(() => {
    return () => {
      if (bleGossipTimerRef.current) clearTimeout(bleGossipTimerRef.current);
    };
  }, []);

  const baroState = useBarometerFloor({
    enabled: Boolean(bundle),
    currentFloor,
    minFloor: -3,
    maxFloor: 15,
    floorHeightM: 3.3,
    onAutoFloorChange: setCurrentFloor,
  });

  const handleBleGossip = useCallback((record: BleOfflineGossipRecord) => {
    const label = `${formatBleSlotHex(record.targetSlotHash)} (BLE)`;
    void appendOfflineTag({
      targetName: label,
      targetTeam: 'runner',
      taggedAtMs: record.receivedAtMs,
    }).then((updated) => {
      if (updated) {
        setBundle(updated);
        triggerHaptic('tagConfirmed');
        setScanStatus(`BLE mesh tag synced: ${label}`);
      }
    });
  }, []);

  const bleMesh = useBleMesh({
    enabled: Boolean(bundle),
    gameId: bundle?.gameId || '',
    playerKey: deviceSlotKey,
    team: localRole,
    floor: currentFloor,
    baroCalibrated: baroState.available && baroState.calibrated,
    indoorFloorEnforced: true,
    targetTeam: localRole === 'hunter' ? 'runner' : 'hunter',
    armDistanceM: 12,
    outgoingEventKind: bleGossipTarget ? 'tag_gossip' : 'beacon',
    outgoingTargetHash: bleGossipTarget,
    onTagGossipReceived: handleBleGossip,
  });

  const paramQuery = React.useMemo(() => {
    if (typeof params.g !== 'string' || typeof params.c !== 'string') return null;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === 'string') qs.set(k, v);
    }
    return `ghost-run://start?${qs.toString()}`;
  }, [params]);

  useEffect(() => {
    void (async () => {
      if (paramQuery) {
        const parsed = parseOfflineStartUrl(paramQuery);
        if (parsed) {
          await saveOfflineBundle(parsed);
          setBundle(parsed);
          setLoading(false);
          return;
        }
      }
      const loaded = await loadActiveOfflineBundle();
      setBundle(loaded);
      setLoading(false);
    })();
  }, [paramQuery]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    void (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted) return;
        sub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 3000,
            distanceInterval: 4,
          },
          (pos) => {
            setOwnFix({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          },
        );
      } catch {
        // Offline GPS optional fallback
      }
    })();
    return () => {
      sub?.remove();
    };
  }, []);

  async function handleExitOffline() {
    triggerHaptic('buttonTap');
    await clearOfflineBundle();
    router.replace('/join' as any);
  }

  async function handleOpenScanner() {
    triggerHaptic('buttonTap');
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }
    setScanStatus('');
    setScannerVisible(true);
  }

  async function handlePlayerQrScanned({ data }: { data: string }) {
    if (!bundle) return;
    const parsed = parsePlayerTagQr(data);
    if (!parsed || parsed.gameId !== bundle.gameId) {
      triggerHaptic('error');
      setScanStatus('QR does not match this offline match.');
      return;
    }

    const updated = await appendOfflineTag({
      targetName: parsed.playerName,
      targetTeam: parsed.team,
      taggedAtMs: Date.now(),
    });
    if (updated) setBundle(updated);
    triggerHaptic('tagConfirmed');
    setScannerVisible(false);
    setScanStatus(`Offline tag recorded: ${parsed.playerName}`);
  }

  if (loading) {
    return (
      <View style={[styles.centerScreen, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (!bundle) {
    return (
      <View
        style={[styles.centerScreen, { backgroundColor: colors.background, padding: spacing.xl }]}
      >
        <Ionicons name="cloud-offline-outline" size={44} color={colors.textMuted} />
        <Text variant="title" style={{ color: colors.text, marginTop: spacing.md }}>
          No Active Offline Match
        </Text>
        <Text variant="body" style={{ color: colors.textMuted, textAlign: 'center', marginTop: 6 }}>
          Scan your host&apos;s Start Code QR in Join Game to sync timers and geofence offline.
        </Text>
        <Button
          title="Back to Join Game"
          variant="primary"
          size="md"
          style={{ marginTop: spacing.lg }}
          onPress={() => router.replace('/join' as any)}
        />
      </View>
    );
  }

  const clock = computeOfflineMatchClock(bundle, nowMs);
  const distFromCenter = ownFix ? Math.round(distanceM(ownFix, bundle.area)) : null;
  const outOfBounds = distFromCenter !== null && distFromCenter > bundle.area.radiusM;
  const isOutbreak = bundle.modeId === 'outbreak_horde' && bundle.initialHealthS;
  const liveElapsedS = Math.max(
    0,
    Math.floor((nowMs - bundle.startedAtMs) / 1000) - bundle.headStartS,
  );
  const outbreakBioRemaining = isOutbreak
    ? Math.max(0, (bundle.initialHealthS || 360) - liveElapsedS)
    : null;

  const passQrPayload = encodePlayerTagQr(bundle.gameId, 'OFFLINE-OP', localRole);
  const passQrUri = getOrCreateQrUri(passQrPayload);

  async function handleBleArmedTag() {
    if (!bundle || !bleMesh.evaluation.closestPeer) return;
    const target = bleMesh.evaluation.closestPeer;
    const label = formatBleSlotHex(target.slotHash);
    const updated = await appendOfflineTag({
      targetName: label,
      targetTeam: target.team,
      taggedAtMs: Date.now(),
      distanceM: target.distanceM,
    });
    if (updated) setBundle(updated);
    setBleGossipTarget(target.slotHash);
    if (bleGossipTimerRef.current) clearTimeout(bleGossipTimerRef.current);
    bleGossipTimerRef.current = setTimeout(() => setBleGossipTarget(0), 12_000);
    triggerHaptic('tagConfirmed');
    setScanStatus(`BLE tag confirmed (${Math.round(target.distanceM)}m): ${label}`);
  }

  const phaseLabel =
    clock.phase === 'head_start'
      ? 'HEAD START'
      : clock.phase === 'live'
        ? 'LIVE MATCH'
        : clock.phase === 'end_rally'
          ? 'RETURN TO START'
          : 'MATCH COMPLETE';

  const phaseColor =
    clock.phase === 'head_start'
      ? colors.warning
      : clock.phase === 'live'
        ? colors.accent
        : clock.phase === 'end_rally'
          ? colors.primary
          : colors.textMuted;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.topBar,
          {
            paddingHorizontal: spacing.lg,
            paddingTop: Math.max(insets.top, 16) + 8,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.warning} />
          <Text variant="label" style={{ color: colors.warning, letterSpacing: 1 }}>
            OFFLINE SYNC • {bundle.code}
          </Text>
        </View>
        <Button
          title="Leave"
          variant="secondary"
          size="sm"
          onPress={() => void handleExitOffline()}
        />
      </View>

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: Math.max(insets.bottom, 20) + 24,
          gap: spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card
          variant="elevated"
          style={{ padding: spacing.lg, borderColor: phaseColor, alignItems: 'center' }}
        >
          <Chip label={phaseLabel} variant="accent" size="sm" />
          <Text
            variant="display"
            style={{
              color: colors.text,
              fontSize: 48,
              lineHeight: 54,
              marginTop: spacing.sm,
              fontVariant: ['tabular-nums'],
            }}
          >
            {formatClock(clock.phaseSecondsLeft)}
          </Text>
          <Text variant="caption" style={{ color: colors.textMuted, marginTop: 4 }}>
            {bundle.modeName} • Next Ping Check in {clock.nextPingInS}s
          </Text>
        </Card>

        {outbreakBioRemaining !== null && (
          <Card
            variant="default"
            style={{
              padding: spacing.md,
              borderColor: outbreakBioRemaining < 60 ? colors.danger : colors.borderDark,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text variant="label" style={{ color: colors.accent }}>
                BIO-LIFESPAN (LOCAL CLOCK)
              </Text>
              <Text
                variant="title"
                style={{ color: outbreakBioRemaining < 60 ? colors.danger : colors.text }}
              >
                {outbreakBioRemaining}s
              </Text>
            </View>
          </Card>
        )}

        <Card
          variant="default"
          style={{
            padding: spacing.md,
            borderColor: outOfBounds ? colors.danger : colors.borderDark,
          }}
        >
          <Text
            variant="label"
            style={{ color: outOfBounds ? colors.danger : colors.primary, marginBottom: 6 }}
          >
            {outOfBounds ? 'OUT OF BOUNDS' : 'ARENA PERIMETER'}
          </Text>
          <Text variant="body" style={{ color: colors.text }}>
            {distFromCenter !== null && ownFix
              ? `${formatReturnBearing(
                  ownFix.latitude,
                  ownFix.longitude,
                  bundle.area.latitude,
                  bundle.area.longitude,
                  distFromCenter,
                )} from center • Limit ${bundle.area.radiusM}m`
              : `Center radius ${bundle.area.radiusM}m (awaiting local GPS fix)`}
          </Text>
        </Card>

        <Card variant="default" style={{ padding: spacing.md, gap: spacing.sm }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <Text
              variant="label"
              numberOfLines={1}
              style={{ color: colors.accent, flex: 1, flexShrink: 1 }}
            >
              BLE PROXIMITY MESH
            </Text>
            <View style={{ flexShrink: 0 }}>
              <Chip
                label={`FLOOR ${formatFloorLabel(currentFloor)}${baroState.available ? ' · BARO' : ''}`}
                variant="default"
                size="sm"
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title={localRole === 'runner' ? 'Side: Runner' : 'Side: Hunter'}
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => {
                triggerHaptic('buttonTap');
                setLocalRole((r) => (r === 'runner' ? 'hunter' : 'runner'));
              }}
            />
            <Button
              title="-1F"
              variant="secondary"
              size="sm"
              onPress={() => setCurrentFloor((f) => Math.max(-3, f - 1))}
            />
            <Button
              title="+1F"
              variant="secondary"
              size="sm"
              onPress={() => setCurrentFloor((f) => Math.min(15, f + 1))}
            />
          </View>

          {bleMesh.nativeSupported && bleMesh.meshState?.reason === 'missing_permissions' ? (
            <Button
              title="Enable Bluetooth Mesh"
              variant="primary"
              size="sm"
              onPress={() => void bleMesh.requestPermissionsAndStart()}
            />
          ) : bleMesh.nativeSupported && bleMesh.meshState?.reason === 'bluetooth_disabled' ? (
            <Text variant="caption" style={{ color: colors.warning }}>
              Bluetooth is turned off. Enable device Bluetooth to start BLE Proximity Mesh.
            </Text>
          ) : (
            <Text variant="caption" style={{ color: colors.textMuted }}>
              {bleMesh.evaluation.reason}
              {bleMesh.meshState?.scanning
                ? bleMesh.meshState.advertising
                  ? ' (Scanning & Advertising)'
                  : ' (Scanning active)'
                : ''}
            </Text>
          )}

          {bleMesh.peers.length > 0 && (
            <View style={{ gap: 6 }}>
              {bleMesh.peers.slice(0, 4).map((peer) => {
                const delta = peer.floor - currentFloor;
                const floorNote =
                  delta === 0 ? 'SAME FLOOR' : delta > 0 ? `+${delta}F` : `${delta}F`;
                return (
                  <View
                    key={peer.slotHash}
                    style={[
                      styles.tagRow,
                      { borderColor: colors.borderDark, borderRadius: radii.sm },
                    ]}
                  >
                    <Text variant="caption" style={{ color: colors.text, fontWeight: '700' }}>
                      {formatBleSlotHex(peer.slotHash)} • {peer.team.toUpperCase()}
                    </Text>
                    <Text
                      variant="caption"
                      style={{ color: delta === 0 ? colors.accent : colors.warning }}
                    >
                      ~{Math.max(1, Math.round(peer.distanceM))}m • {floorNote}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}

          {localRole === 'hunter' && bleMesh.evaluation.armed && bleMesh.evaluation.closestPeer && (
            <Button
              title={`Confirm BLE Tag (~${Math.max(1, Math.round(bleMesh.evaluation.closestPeer.distanceM))}m)`}
              variant="primary"
              size="md"
              onPress={() => void handleBleArmedTag()}
            />
          )}
        </Card>

        <Card variant="default" style={{ padding: spacing.md, gap: spacing.sm }}>
          <Text variant="label" style={{ color: colors.textMuted }}>
            IN-PERSON QR PROXIMITY TAGS
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Scan Player QR"
              variant="primary"
              size="md"
              style={{ flex: 1 }}
              onPress={() => void handleOpenScanner()}
            />
            <Button
              title="My Pass QR"
              variant="secondary"
              size="md"
              style={{ flex: 1 }}
              onPress={() => {
                triggerHaptic('buttonTap');
                setPassQrVisible(true);
              }}
            />
          </View>
          {scanStatus !== '' && (
            <Text variant="caption" style={{ color: colors.accent }}>
              {scanStatus}
            </Text>
          )}
          {(bundle.offlineTags || []).length > 0 && (
            <View style={{ marginTop: 6, gap: 6 }}>
              {(bundle.offlineTags || []).map((tag, idx) => (
                <View
                  key={`${tag.targetName}-${idx}`}
                  style={[
                    styles.tagRow,
                    { borderColor: colors.borderDark, borderRadius: radii.sm },
                  ]}
                >
                  <Text variant="body" style={{ color: colors.text, fontSize: 13 }}>
                    Tagged {tag.targetName}
                  </Text>
                  <Text variant="caption" style={{ color: colors.textMuted }}>
                    {new Date(tag.taggedAtMs).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Player Pass QR Modal */}
      <Modal
        visible={passQrVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPassQrVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Card
            variant="elevated"
            style={{ padding: spacing.xl, alignItems: 'center', width: '86%' }}
          >
            <Text variant="title" style={{ color: colors.text, marginBottom: spacing.sm }}>
              Player Tag Pass
            </Text>
            {passQrUri && (
              <View style={styles.qrWhiteBox}>
                <Image source={{ uri: passQrUri }} style={{ width: 190, height: 190 }} />
              </View>
            )}
            <Text
              variant="caption"
              style={{ color: colors.textMuted, marginTop: spacing.sm, textAlign: 'center' }}
            >
              Let a hunter scan this when tagged offline to verify your elimination locally.
            </Text>
            <Button
              title="Close"
              variant="secondary"
              size="md"
              style={{ marginTop: spacing.md, width: '100%' }}
              onPress={() => setPassQrVisible(false)}
            />
          </Card>
        </View>
      </Modal>

      {/* Camera QR Scanner Modal */}
      <Modal
        visible={scannerVisible}
        animationType="slide"
        onRequestClose={() => setScannerVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handlePlayerQrScanned}
          />
          <View style={[styles.scanOverlayTop, { paddingTop: Math.max(insets.top, 20) }]}>
            <Button
              title="Cancel"
              variant="secondary"
              size="sm"
              onPress={() => setScannerVisible(false)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centerScreen: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrWhiteBox: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  scanOverlayTop: {
    paddingHorizontal: 20,
    alignItems: 'flex-start',
  },
});
