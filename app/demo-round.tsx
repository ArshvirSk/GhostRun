import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Camera, GeoJSONSource, Layer, Map as MapLibreMap, type CameraRef } from '../src/lib/map';
import { circleRing, distanceM, projectPoint } from '../src/lib/geo';
import { useTheme } from '../src/theme/ThemeProvider';
import { Text } from '../src/ui/Text';
import { Card } from '../src/ui/Card';
import { Button } from '../src/ui/Button';
import { Chip } from '../src/ui/Chip';
import { TacticalRadarCanvas } from '../src/game-shell/TacticalRadarCanvas';
import { triggerHaptic } from '../src/motion/haptics';
import { playSound } from '../src/lib/audio';
import { getLeftHandedHudPreference } from '../src/lib/accessibility';
import { useTranslation } from '../src/lib/useTranslation';
import {
  attemptDemoTag,
  createDemoRoundState,
  DEFAULT_DEMO_CENTER,
  moveDemoPlayer,
  stepDemoRound,
  triggerDemoCloak,
  triggerDemoHeat,
  type DemoRole,
  type DemoRoundState,
} from '../src/lib/demoRoundCore';
import type { GamePlayer, RoundPing } from '../src/game-shell/types';

const DAY_MAP_STYLE =
  process.env.EXPO_PUBLIC_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty';
const DARK_MAP_STYLE =
  process.env.EXPO_PUBLIC_MAP_DARK_STYLE_URL || 'https://tiles.openfreemap.org/styles/dark';

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DemoRoundScreen() {
  const { colors, isDark, spacing, radii } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);

  const [selectedRole, setSelectedRole] = useState<DemoRole>('runner');
  const [viewMode, setViewMode] = useState<'map' | 'radar'>('map');
  const [useGps, setUseGps] = useState(true);
  const [demoState, setDemoState] = useState<DemoRoundState | null>(null);
  const [bannerError, setBannerError] = useState('');
  const [starting, setStarting] = useState(false);
  const [leftHandedHud, setLeftHandedHud] = useState(false);

  useEffect(() => {
    void getLeftHandedHudPreference().then(setLeftHandedHud);
  }, []);

  const demoOutcome = demoState?.outcome ?? null;

  // Simulation 1-second tick loop
  useEffect(() => {
    if (demoOutcome !== 'ongoing') return;
    const timer = setInterval(() => {
      setDemoState((prev) => {
        if (!prev || prev.outcome !== 'ongoing') return prev;
        const next = stepDemoRound(prev, 1);
        if (next.outcome === 'runner_caught' || next.outcome === 'hunter_timeout') {
          triggerHaptic('error');
          playSound('defeat');
        } else if (next.outcome === 'runner_survived' || next.outcome === 'hunter_swept') {
          triggerHaptic('tagConfirmed');
          playSound('victory');
        } else if (next.elapsedS >= next.headStartS && next.elapsedS % next.pingIntervalS === 0) {
          triggerHaptic('pingArrival');
          playSound('ping');
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [demoOutcome]);

  // Optional live GPS tracking when enabled outdoors
  useEffect(() => {
    if (demoOutcome !== 'ongoing' || !useGps) return;
    let active = true;
    let sub: Location.LocationSubscription | null = null;

    void (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || !active) return;
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: 2000, distanceInterval: 2 },
          (pos) => {
            if (!active) return;
            setDemoState((prev) =>
              prev
                ? moveDemoPlayer(
                    prev,
                    { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
                    pos.coords.heading ?? undefined,
                  )
                : prev,
            );
          },
        );
      } catch {
        // Virtual park mode remains usable with D-pad controls
      }
    })();

    return () => {
      active = false;
      sub?.remove();
    };
  }, [demoOutcome, useGps]);

  async function handleStartDemo(role: DemoRole) {
    setStarting(true);
    setBannerError('');
    triggerHaptic('buttonTap');
    let center = DEFAULT_DEMO_CENTER;
    let gpsActive = false;

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const last = await Location.getLastKnownPositionAsync().catch(() => null);
        if (last?.coords) {
          center = { latitude: last.coords.latitude, longitude: last.coords.longitude };
        }
        if (useGps) {
          const pos = await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
          ]);
          if (pos?.coords) {
            center = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
          }
          gpsActive = true;
        }
      }
    } catch {
      gpsActive = false;
    }

    setUseGps(gpsActive);
    setSelectedRole(role);
    setDemoState(createDemoRoundState(role, center));
    playSound('siren_release');
    setStarting(false);
  }

  function handleStepMove(bearingDegValue: number, meters: number = 14) {
    setDemoState((prev) => {
      if (!prev || prev.outcome !== 'ongoing') return prev;
      const nextPos = projectPoint(prev.playerPos, meters, bearingDegValue);
      return moveDemoPlayer(prev, nextPos, bearingDegValue);
    });
    triggerHaptic('buttonTap');
  }

  function handleHeat() {
    if (!demoState) return;
    const res = triggerDemoHeat(demoState);
    if (!res.ok) {
      setBannerError(res.error || 'HEAT unavailable');
      triggerHaptic('error');
      return;
    }
    setBannerError('');
    setDemoState(res.state);
    const hot = res.state.lastHeatResult?.hot;
    triggerHaptic(hot ? 'heatHot' : 'heatCold');
    playSound(hot ? 'heat_hot' : 'heat_cold');
  }

  function handleCloak() {
    if (!demoState) return;
    const res = triggerDemoCloak(demoState);
    if (!res.ok) {
      setBannerError(res.error || 'Cloak unavailable');
      triggerHaptic('error');
      return;
    }
    setBannerError('');
    setDemoState(res.state);
    triggerHaptic('roleReveal');
    playSound('whisper');
  }

  function handleAttemptTag() {
    if (!demoState) return;
    const res = attemptDemoTag(demoState);
    if (res.error) {
      setBannerError(res.error);
      triggerHaptic('error');
      return;
    }
    setBannerError('');
    setDemoState(res.state);
    triggerHaptic('tagConfirmed');
    playSound('tag');
  }

  const playerLat = demoState?.playerPos.latitude;
  const playerLng = demoState?.playerPos.longitude;

  // Keep MapLibre camera centered on player position updates
  useEffect(() => {
    if (
      playerLat === undefined ||
      playerLng === undefined ||
      viewMode !== 'map' ||
      !cameraRef.current
    )
      return;
    cameraRef.current.easeTo({
      center: [playerLng, playerLat],
      duration: 300,
      easing: 'linear',
    });
  }, [playerLat, playerLng, viewMode]);

  const radarPlayers: GamePlayer[] = useMemo(() => {
    if (!demoState) return [];
    return demoState.bots.map((b) => ({
      id: b.id,
      user_id: b.id,
      display_name: b.callsign,
      color: b.role === 'hunter' ? colors.danger : colors.primary,
      team: b.role,
      status: b.tagged ? 'tagged' : 'active',
      is_ready: true,
    }));
  }, [demoState, colors.danger, colors.primary]);

  const radarPings: RoundPing[] = useMemo(() => {
    if (!demoState) return [];
    return demoState.bots
      .filter((b) => !b.tagged && (b.lastPingPosition || demoState.role === 'runner'))
      .map((b, idx) => ({
        id: idx + 1,
        seq: idx + 1,
        player_id: b.id,
        longitude: (b.lastPingPosition || b.position).longitude,
        latitude: (b.lastPingPosition || b.position).latitude,
        accuracy_m: 12,
        position_age_s:
          b.lastPingAtS !== null ? Math.max(0, demoState.elapsedS - b.lastPingAtS) : 0,
        reason: 'scheduled' as const,
        released_at: new Date().toISOString(),
      }));
  }, [demoState]);

  const botGeoJson = useMemo(() => {
    if (!demoState) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    return {
      type: 'FeatureCollection' as const,
      features: demoState.bots
        .filter((b) => !b.tagged)
        .map((b) => {
          const shown = demoState.role === 'hunter' ? b.lastPingPosition || b.position : b.position;
          return {
            type: 'Feature' as const,
            properties: { id: b.id, label: b.callsign },
            geometry: {
              type: 'Point' as const,
              coordinates: [shown.longitude, shown.latitude],
            },
          };
        }),
    };
  }, [demoState]);

  const playerGeoJson = useMemo(() => {
    if (!demoState) {
      return { type: 'FeatureCollection' as const, features: [] };
    }
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: { role: demoState.role },
          geometry: {
            type: 'Point' as const,
            coordinates: [demoState.playerPos.longitude, demoState.playerPos.latitude],
          },
        },
      ],
    };
  }, [demoState]);

  if (!demoState) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background,
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
      >
        <View style={[styles.topBar, { paddingHorizontal: spacing.lg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={[styles.iconButton, { backgroundColor: colors.surface }]}
          >
            <Ionicons name="arrow-back" size={20} color={colors.textMuted} />
          </Pressable>
          <Chip label="SOLO TRAINING SIM" variant="accent" size="sm" />
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: 16 }}>
          <Text variant="display" style={{ color: colors.text }}>
            {t('demo.title')}
          </Text>
          <Text variant="body" style={{ color: colors.textMuted, lineHeight: 21 }}>
            Test real radar pings, HEAT proximity scans, Cloak jamming, and 22m capture rules right
            now — solo on your phone, indoors with virtual controls or outside with live GPS.
          </Text>

          <Card variant="default" style={{ padding: spacing.md, gap: 10 }}>
            <Text variant="label" style={{ color: colors.accent }}>
              PICK YOUR SIDE
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  setSelectedRole('runner');
                }}
                style={[
                  styles.roleChoiceCard,
                  {
                    borderColor: selectedRole === 'runner' ? colors.primary : colors.borderDark,
                    backgroundColor:
                      selectedRole === 'runner' ? `${colors.primary}18` : colors.surfaceElevated,
                  },
                ]}
              >
                <Ionicons
                  name="flash-outline"
                  size={24}
                  color={selectedRole === 'runner' ? colors.primary : colors.textMuted}
                />
                <Text variant="title" style={{ color: colors.text, marginTop: 8 }}>
                  Runner
                </Text>
                <Text variant="caption" style={{ color: colors.textMuted, marginTop: 4 }}>
                  Evade 3 Hunter bots for 3 minutes. Use Cloak to jam radar pings.
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  setSelectedRole('hunter');
                }}
                style={[
                  styles.roleChoiceCard,
                  {
                    borderColor: selectedRole === 'hunter' ? colors.danger : colors.borderDark,
                    backgroundColor:
                      selectedRole === 'hunter' ? `${colors.danger}18` : colors.surfaceElevated,
                  },
                ]}
              >
                <Ionicons
                  name="locate-outline"
                  size={24}
                  color={selectedRole === 'hunter' ? colors.danger : colors.textMuted}
                />
                <Text variant="title" style={{ color: colors.text, marginTop: 8 }}>
                  Hunter
                </Text>
                <Text variant="caption" style={{ color: colors.textMuted, marginTop: 4 }}>
                  Follow sonar pings, sweep with HEAT, and tag all 3 Runner bots.
                </Text>
              </Pressable>
            </View>
          </Card>

          <Card variant="default" style={{ padding: spacing.md, gap: 10 }}>
            <Text variant="label" style={{ color: colors.textMuted }}>
              MOVEMENT MODE
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  setUseGps(true);
                }}
                style={[
                  styles.modeChipBtn,
                  {
                    borderColor: useGps ? colors.accent : colors.borderDark,
                    backgroundColor: useGps ? `${colors.accent}20` : colors.surfaceElevated,
                  },
                ]}
              >
                <Text variant="caption" style={{ color: colors.text, fontWeight: '700' }}>
                  Live Outdoor GPS
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  setUseGps(false);
                }}
                style={[
                  styles.modeChipBtn,
                  {
                    borderColor: !useGps ? colors.accent : colors.borderDark,
                    backgroundColor: !useGps ? `${colors.accent}20` : colors.surfaceElevated,
                  },
                ]}
              >
                <Text variant="caption" style={{ color: colors.text, fontWeight: '700' }}>
                  Indoors / Virtual D-Pad
                </Text>
              </Pressable>
            </View>
          </Card>

          <Button
            title={
              starting
                ? 'Launching bots...'
                : selectedRole === 'runner'
                  ? t('demo.start_runner')
                  : t('demo.start_hunter')
            }
            variant="primary"
            size="lg"
            loading={starting}
            onPress={() => void handleStartDemo(selectedRole)}
          />
        </ScrollView>
      </View>
    );
  }

  const remainingS = Math.max(0, demoState.durationS - demoState.elapsedS);
  const inHeadstart = demoState.elapsedS < demoState.headStartS;
  const isCloaked = demoState.cloakUntilS !== null && demoState.elapsedS <= demoState.cloakUntilS;
  const nextPingS =
    demoState.pingIntervalS -
    (demoState.elapsedS % demoState.pingIntervalS || demoState.pingIntervalS);
  const nearestEnemyM = demoState.bots
    .filter((b) => !b.tagged)
    .reduce((best, b) => Math.min(best, distanceM(demoState.playerPos, b.position)), Infinity);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Live Canvas: MapLibre OR Blackout Radar */}
      {viewMode === 'radar' ? (
        <View style={StyleSheet.absoluteFill}>
          <TacticalRadarCanvas
            area={{
              latitude: demoState.center.latitude,
              longitude: demoState.center.longitude,
              radius_m: demoState.radiusM,
            }}
            ownFix={demoState.playerPos}
            userHeading={demoState.playerHeadingDeg}
            pings={radarPings}
            players={radarPlayers}
            myRole={demoState.role}
            tagRadiusM={demoState.tagRadiusM}
          />
        </View>
      ) : (
        <MapLibreMap
          attribution={false}
          compass={false}
          logo={false}
          mapStyle={isDark ? DARK_MAP_STYLE : DAY_MAP_STYLE}
          style={StyleSheet.absoluteFill}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: [demoState.playerPos.longitude, demoState.playerPos.latitude],
              zoom: 16,
            }}
          />
          <GeoJSONSource id="demo-arena" data={circleRing(demoState.center, demoState.radiusM)}>
            <Layer
              id="demo-arena-fill"
              type="fill"
              paint={{ 'fill-color': colors.accent, 'fill-opacity': 0.08 }}
            />
            <Layer
              id="demo-arena-line"
              type="line"
              paint={{ 'line-color': colors.accent, 'line-width': 2 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="demo-bots" data={botGeoJson}>
            <Layer
              id="demo-bots-halo"
              type="circle"
              paint={{
                'circle-radius': 18,
                'circle-color': demoState.role === 'hunter' ? colors.primary : colors.danger,
                'circle-opacity': 0.25,
              }}
            />
            <Layer
              id="demo-bots-dot"
              type="circle"
              paint={{
                'circle-radius': 7,
                'circle-color': demoState.role === 'hunter' ? colors.primary : colors.danger,
                'circle-stroke-width': 2,
                'circle-stroke-color': '#FFFFFF',
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="demo-player" data={playerGeoJson}>
            <Layer
              id="demo-player-dot"
              type="circle"
              paint={{
                'circle-radius': 9,
                'circle-color': demoState.role === 'runner' ? colors.primary : colors.hunter,
                'circle-stroke-width': 2.5,
                'circle-stroke-color': '#FFFFFF',
              }}
            />
          </GeoJSONSource>
        </MapLibreMap>
      )}

      {/* Top HUD Bar */}
      <View
        style={[
          styles.hudTop,
          { paddingTop: Math.max(insets.top, 12) + 4, paddingHorizontal: spacing.md },
        ]}
      >
        <View
          style={[
            styles.hudBar,
            { backgroundColor: colors.surface, borderColor: colors.borderDark },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Exit Demo"
            onPress={() => router.back()}
            style={styles.hudCloseBtn}
          >
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              variant="label"
              style={{ color: colors.accent, fontSize: 10 }}
            >
              {inHeadstart ? 'HEADSTART' : demoState.role.toUpperCase()} · DEMO
            </Text>
            <Text variant="mono" style={{ color: colors.text, fontSize: 18, fontWeight: '800' }}>
              {formatClock(remainingS)}
            </Text>
          </View>
          <Chip
            label={isCloaked ? 'CLOAKED' : `PING ${nextPingS}s`}
            variant={isCloaked ? 'accent' : 'default'}
            size="sm"
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              triggerHaptic('buttonTap');
              setViewMode((m) => (m === 'map' ? 'radar' : 'map'));
            }}
            style={[
              styles.hudSwitchBtn,
              { backgroundColor: `${colors.accent}22`, borderColor: colors.accent },
            ]}
          >
            <Text
              variant="caption"
              style={{ color: colors.accent, fontWeight: '800', fontSize: 11 }}
            >
              {viewMode === 'map' ? 'RADAR' : 'MAP'}
            </Text>
          </Pressable>
        </View>

        {bannerError ? (
          <View style={[styles.eventPill, { backgroundColor: colors.danger, marginTop: 8 }]}>
            <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: '700' }}>
              {bannerError}
            </Text>
          </View>
        ) : demoState.events[0] ? (
          <View
            style={[
              styles.eventPill,
              { backgroundColor: colors.surface, borderColor: colors.borderDark, marginTop: 8 },
            ]}
          >
            <Text variant="caption" style={{ color: colors.text, fontWeight: '600' }}>
              {demoState.events[0].text}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Controls + Virtual D-Pad */}
      <View
        style={[
          styles.hudBottom,
          { paddingBottom: Math.max(insets.bottom, 12) + 8, paddingHorizontal: spacing.md },
        ]}
      >
        {/* Indoor D-Pad + Distance readout */}
        <View style={[styles.dpadRow, leftHandedHud && { flexDirection: 'row-reverse' }]}>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: colors.surface, borderColor: colors.borderDark },
            ]}
          >
            <Text variant="caption" style={{ color: colors.textMuted, fontSize: 11 }}>
              Nearest bot:{' '}
              <Text variant="mono" style={{ color: colors.text, fontWeight: '800' }}>
                {Number.isFinite(nearestEnemyM) ? `${Math.round(nearestEnemyM)}m` : '--'}
              </Text>
            </Text>
            <Text variant="caption" style={{ color: colors.textMuted, fontSize: 11 }}>
              Active bots: {demoState.bots.filter((b) => !b.tagged).length}/3
            </Text>
          </View>

          <View style={styles.dpadCluster}>
            {(['W', 'N', 'S', 'E'] as const).map((dir) => {
              const deg = dir === 'N' ? 0 : dir === 'E' ? 90 : dir === 'S' ? 180 : 270;
              return (
                <Pressable
                  key={dir}
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${dir}`}
                  onPress={() => handleStepMove(deg)}
                  style={[
                    styles.dpadBtn,
                    { backgroundColor: colors.surface, borderColor: colors.borderDark },
                  ]}
                >
                  <Text variant="caption" style={{ color: colors.text, fontWeight: '800' }}>
                    {dir}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.actionRow, leftHandedHud && { flexDirection: 'row-reverse' }]}>
          <Button
            title={`HEAT (${demoState.heatCharges})`}
            variant="secondary"
            size="md"
            style={{ flex: 1 }}
            onPress={handleHeat}
          />
          {demoState.role === 'runner' ? (
            <Button
              title={`CLOAK (${demoState.cloakCharges})`}
              variant="primary"
              size="md"
              style={{ flex: 1 }}
              onPress={handleCloak}
            />
          ) : (
            <Button
              title="TAG TARGET"
              variant="primary"
              size="md"
              style={{ flex: 1 }}
              onPress={handleAttemptTag}
            />
          )}
        </View>
      </View>

      {/* End-of-Round Outcome Overlay */}
      {demoState.outcome !== 'ongoing' && (
        <View style={styles.recapBackdrop}>
          <Card
            variant="elevated"
            style={[
              styles.recapCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                borderRadius: radii.card,
                padding: spacing.lg,
              },
            ]}
          >
            <Chip
              label={
                demoState.outcome === 'runner_survived' || demoState.outcome === 'hunter_swept'
                  ? 'VICTORY'
                  : 'CAPTURED / TIME UP'
              }
              variant={
                demoState.outcome === 'runner_survived' || demoState.outcome === 'hunter_swept'
                  ? 'accent'
                  : 'danger'
              }
              size="sm"
            />
            <Text variant="display" style={{ color: colors.text, marginTop: 10 }}>
              {demoState.outcome === 'runner_survived'
                ? 'Escaped the Bots'
                : demoState.outcome === 'hunter_swept'
                  ? 'Clean Bot Sweep'
                  : demoState.outcome === 'runner_caught'
                    ? 'Hunter Bot Caught You'
                    : 'Runners Escaped'}
            </Text>
            <Text variant="body" style={{ color: colors.textMuted, marginTop: 6 }}>
              {Math.round(demoState.playerDistanceMovedM)}m moved · {demoState.pingsSurvived} pings
              cleared · {demoState.tagsCount} captures
            </Text>
            <View style={{ gap: 10, marginTop: 18 }}>
              <Button
                title="Host Real Squad Match"
                variant="primary"
                size="lg"
                onPress={() => router.replace('/host/mode' as any)}
              />
              <Button
                title="Play Demo Again"
                variant="secondary"
                size="md"
                onPress={() => setDemoState(null)}
              />
            </View>
          </Card>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleChoiceCard: {
    flex: 1,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  modeChipBtn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  hudTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  hudBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 18,
    borderWidth: 1,
  },
  hudCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudSwitchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  eventPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  hudBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    gap: 10,
  },
  dpadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusPill: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  dpadCluster: {
    flexDirection: 'row',
    gap: 6,
  },
  dpadBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  recapBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,10,14,0.78)',
    justifyContent: 'center',
    padding: 20,
  },
  recapCard: {
    borderWidth: 1,
  },
});
