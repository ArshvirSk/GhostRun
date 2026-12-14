/**
 * GhostRun v3.0 Outbreak Horde Mode — Tactical HUD Widgets
 *
 * Implements:
 * 1. BioHealthBarWidget: Lifespan countdown bar with emerald/amber/crimson danger auras and distress alerts.
 * 2. AbilityDrawerWidget: Persistent dock for 1-tap bio-currency purchases (Cloak, Haste, Decoy).
 * 3. ZombieInfectButtonWidget: Red tactile action button for Zombie players to infect nearby survivors.
 * 4. AntidoteNearbyBannerWidget: Tactical overlay guiding runners toward nearby antidote drops.
 */

import React, { memo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../ui/Text';
import { useTheme } from '../../theme/ThemeProvider';
import { triggerHaptic } from '../../motion/haptics';
import { GeoJSONSource, Layer } from '../../lib/map';
import { circleRing, type PointCollection } from '../../lib/geo';
import type { HudWidget, HudWidgetProps } from '../types';
import { AbilityType, CoinPowerupId, OUTBREAK_ABILITIES, OUTBREAK_COIN_POWERUPS } from './types';
import { haversineDistanceM } from './zoneEngine';

/**
 * 1. BioHealthBarWidget (Top Banner Slot)
 * Displays real-time bio-lifespan countdown and biological distress status.
 */
export const BioHealthBarWidget = memo(function BioHealthBarWidget({ state }: HudWidgetProps) {
  const { colors, radii } = useTheme();

  // Extract outbreak state or fallback to default
  const modeData = (state?.game as any)?.mode_data;
  const bioHealthSeconds = modeData?.bio_health_seconds ?? 300;
  const maxHealth = modeData?.max_health_seconds ?? 360;
  const healthPercent = Math.min(100, Math.max(0, (bioHealthSeconds / maxHealth) * 100));
  const powerupsEnabled = Boolean(
    (state?.game?.mode_params as any)?.outbreak_horde?.powerups_enabled,
  );
  const myCoins = state?.players?.find((p) => p.id === state?.my_player_id)?.coins ?? 0;

  const isDistressed = bioHealthSeconds < 60;
  const isCritical = bioHealthSeconds < 30;

  const barColor = isCritical ? colors.danger : isDistressed ? colors.warning : colors.accent;

  return (
    <View
      style={[
        styles.healthBanner,
        {
          backgroundColor: colors.surface,
          borderColor: isCritical ? colors.danger : colors.borderDark,
          borderRadius: radii.md,
        },
      ]}
    >
      <View style={styles.healthHeader}>
        <View style={styles.healthLabelRow}>
          <Ionicons
            name={isDistressed ? 'warning-outline' : 'shield-checkmark-outline'}
            size={14}
            color={barColor}
          />
          <Text variant="label" style={[styles.healthTitle, { color: barColor }]}>
            {isDistressed ? 'BIO-DISTRESS ACTIVE' : 'BIO-LIFESPAN'}
          </Text>
        </View>
        <View style={styles.healthMetricsRow}>
          {powerupsEnabled && (
            <View
              style={[
                styles.coinPill,
                {
                  backgroundColor: 'rgba(245, 158, 11, 0.16)',
                  borderColor: colors.warning,
                  borderRadius: radii.pill,
                },
              ]}
            >
              <Ionicons name="cash-outline" size={12} color={colors.warning} />
              <Text
                variant="label"
                style={{ color: colors.warning, fontSize: 11, fontWeight: '800' }}
              >
                {myCoins}
              </Text>
            </View>
          )}
          <Text variant="label" style={[styles.healthValue, { color: colors.text }]}>
            {Math.ceil(bioHealthSeconds)}s
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.gaugeTrack,
          { backgroundColor: colors.surfaceElevated, borderRadius: radii.full },
        ]}
      >
        <View
          style={[
            styles.gaugeFill,
            {
              width: `${healthPercent}%`,
              backgroundColor: barColor,
              borderRadius: radii.full,
            },
          ]}
        />
      </View>

      {isDistressed && (
        <Text variant="caption" style={[styles.distressNotice, { color: colors.danger }]}>
          Distress ping broadcasting to nearby zombies. Find an antidote station.
        </Text>
      )}
    </View>
  );
});

/**
 * 2. AbilityDrawerWidget (Actions Slot)
 * Quick-trigger dock for buying survival abilities with bio-lifespan seconds.
 */
export const AbilityDrawerWidget = memo(function AbilityDrawerWidget({
  state,
  actions,
}: HudWidgetProps) {
  const { colors, radii } = useTheme();
  const [activeAbility, setActiveAbility] = useState<AbilityType | null>(null);
  const [buyingCoinId, setBuyingCoinId] = useState<CoinPowerupId | null>(null);

  const modeData = (state?.game as any)?.mode_data;
  const currentHealth = modeData?.bio_health_seconds ?? 300;
  const powerupsEnabled = Boolean(
    (state?.game?.mode_params as any)?.outbreak_horde?.powerups_enabled,
  );
  const myCoins = state?.players?.find((p) => p.id === state?.my_player_id)?.coins ?? 0;

  const abilityConfigs: {
    type: AbilityType;
    coinId: CoinPowerupId;
    label: string;
    activeLabel: string;
    icon: keyof typeof Ionicons.glyphMap;
    activeColor: string;
    activeBg: string;
  }[] = [
    {
      type: 'cloak',
      coinId: 'coin_cloak',
      label: 'CLOAK',
      activeLabel: 'CLOAKED',
      icon: 'eye-off-outline',
      activeColor: colors.primary,
      activeBg: 'rgba(168, 85, 247, 0.25)',
    },
    {
      type: 'haste',
      coinId: 'coin_haste',
      label: 'HASTE',
      activeLabel: 'HASTED',
      icon: 'flash-outline',
      activeColor: colors.accent,
      activeBg: 'rgba(16, 185, 129, 0.25)',
    },
    {
      type: 'decoy',
      coinId: 'coin_decoy',
      label: 'DECOY',
      activeLabel: 'DECOY SENT',
      icon: 'radio-outline',
      activeColor: colors.warning,
      activeBg: 'rgba(245, 158, 11, 0.25)',
    },
  ];

  const handleAbilityTap = async (cfg: (typeof abilityConfigs)[number]) => {
    if (powerupsEnabled && typeof actions.buyCoinPowerup === 'function') {
      const coinDef = OUTBREAK_COIN_POWERUPS[cfg.coinId];
      if (myCoins < coinDef.costCoins) {
        triggerHaptic('error');
        return;
      }
      triggerHaptic('buttonTap');
      setBuyingCoinId(cfg.coinId);
      const res = await actions.buyCoinPowerup(cfg.coinId);
      setBuyingCoinId(null);
      if (!res.ok) {
        triggerHaptic('error');
        return;
      }
      setActiveAbility(cfg.type);
      if (coinDef.durationS > 0) {
        setTimeout(() => setActiveAbility(null), coinDef.durationS * 1000);
      } else {
        setTimeout(() => setActiveAbility(null), 2000);
      }
      return;
    }

    const ability = OUTBREAK_ABILITIES[cfg.type];
    if (currentHealth <= ability.costHp) {
      triggerHaptic('error');
      return;
    }

    triggerHaptic('buttonTap');
    if (typeof (actions as any)?.deductBioHealth === 'function') {
      (actions as any).deductBioHealth(ability.costHp);
    }
    setActiveAbility(cfg.type);
    setTimeout(
      () => {
        setActiveAbility(null);
      },
      Math.max(2, ability.durationS) * 1000,
    );
  };

  return (
    <View style={styles.abilitiesContainer}>
      {abilityConfigs.map((cfg) => {
        const coinDef = OUTBREAK_COIN_POWERUPS[cfg.coinId];
        const hpDef = OUTBREAK_ABILITIES[cfg.type];
        const isActive = activeAbility === cfg.type || buyingCoinId === cfg.coinId;
        const canAfford = powerupsEnabled
          ? myCoins >= coinDef.costCoins
          : currentHealth > hpDef.costHp;
        const costSuffix = powerupsEnabled ? `${coinDef.costCoins}C` : `-${hpDef.costHp}s`;

        return (
          <Pressable
            key={cfg.type}
            accessibilityRole="button"
            accessibilityLabel={
              powerupsEnabled
                ? `Buy ${cfg.label} for ${coinDef.costCoins} coins`
                : `Activate ${cfg.label} for ${hpDef.costHp} health seconds`
            }
            disabled={!canAfford || activeAbility === cfg.type || buyingCoinId !== null}
            onPress={() => void handleAbilityTap(cfg)}
            style={[
              styles.abilityButton,
              {
                backgroundColor: isActive
                  ? cfg.activeBg
                  : !canAfford
                    ? colors.surfaceElevated
                    : colors.surface,
                borderColor: isActive ? cfg.activeColor : colors.borderDark,
                borderRadius: radii.pill,
              },
            ]}
          >
            <Ionicons
              name={cfg.icon}
              size={14}
              color={isActive ? cfg.activeColor : colors.textMuted}
            />
            <Text
              variant="label"
              style={[
                styles.abilityText,
                {
                  color: isActive ? cfg.activeColor : !canAfford ? colors.textMuted : colors.text,
                },
              ]}
            >
              {activeAbility === cfg.type ? cfg.activeLabel : `${cfg.label} ${costSuffix}`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

/**
 * 3. ZombieInfectButtonWidget (Actions Slot)
 * Zombie swarm attack button to tag and convert live survivors.
 */
export const ZombieInfectButtonWidget = memo(function ZombieInfectButtonWidget({
  actions,
}: HudWidgetProps) {
  const [infecting, setInfecting] = useState(false);

  const handleInfect = async () => {
    setInfecting(true);
    triggerHaptic('tagConfirmed');
    await actions.attemptTag();
    setInfecting(false);
  };

  return (
    <Pressable
      accessibilityLabel="Infect nearby human survivor"
      accessibilityRole="button"
      disabled={infecting}
      onPress={handleInfect}
      style={styles.infectButton}
    >
      {infecting ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <>
          <Ionicons name="skull-outline" size={18} color="#FFFFFF" />
          <Text variant="label" style={styles.infectText}>
            INFECT SURVIVOR
          </Text>
        </>
      )}
    </Pressable>
  );
});

/**
 * 4. AntidoteNearbyBannerWidget (Overlay Slot)
 * Shows proximity notification when approaching an Antidote station.
 */
export const AntidoteNearbyBannerWidget = memo(function AntidoteNearbyBannerWidget({
  state,
  actions,
  ownFix,
}: HudWidgetProps) {
  const { colors, radii } = useTheme();
  const [claimingCoin, setClaimingCoin] = useState(false);
  const modeData = (state?.game as any)?.mode_data;
  const nearestAntidoteDistM = modeData?.nearest_antidote_m ?? null;

  const coinCaches: {
    id: string;
    latitude: number;
    longitude: number;
    radius_m?: number;
    coin_value?: number;
  }[] = (state?.game as any)?.outbreak_coins || modeData?.coin_caches || [];

  let nearbyCoin: (typeof coinCaches)[number] | null = null;
  let nearbyCoinDistM = Infinity;
  if (ownFix && coinCaches.length > 0) {
    for (const c of coinCaches) {
      const dist = haversineDistanceM(
        { latitude: ownFix.latitude, longitude: ownFix.longitude },
        { latitude: c.latitude, longitude: c.longitude },
      );
      if (dist <= Math.max(25, c.radius_m || 20) && dist < nearbyCoinDistM) {
        nearbyCoin = c;
        nearbyCoinDistM = dist;
      }
    }
  }

  const showAntidote = nearestAntidoteDistM !== null && nearestAntidoteDistM <= 60;
  if (!showAntidote && !nearbyCoin) {
    return null;
  }

  return (
    <View style={{ gap: 6 }}>
      {showAntidote && (
        <View
          style={[
            styles.antidoteBanner,
            {
              backgroundColor: 'rgba(16, 185, 129, 0.15)',
              borderColor: colors.accent,
              borderRadius: radii.md,
            },
          ]}
        >
          <Ionicons name="medkit-outline" size={16} color={colors.accent} />
          <Text variant="label" style={[styles.antidoteText, { color: colors.accent }]}>
            ANTIDOTE STATION NEARBY • {Math.round(nearestAntidoteDistM!)}M
          </Text>
        </View>
      )}
      {nearbyCoin && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Claim nearby coin cache"
          disabled={claimingCoin}
          onPress={async () => {
            if (!actions.claimOutbreakCoin) return;
            setClaimingCoin(true);
            triggerHaptic('tagConfirmed');
            await actions.claimOutbreakCoin(nearbyCoin!.id);
            setClaimingCoin(false);
          }}
          style={[
            styles.antidoteBanner,
            {
              backgroundColor: 'rgba(245, 158, 11, 0.18)',
              borderColor: colors.warning,
              borderRadius: radii.md,
              justifyContent: 'space-between',
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="cash-outline" size={16} color={colors.warning} />
            <Text variant="label" style={[styles.antidoteText, { color: colors.warning }]}>
              COIN CACHE • {Math.round(nearbyCoinDistM)}M
            </Text>
          </View>
          <Text variant="label" style={[styles.antidoteText, { color: colors.warning }]}>
            {claimingCoin ? 'CLAIMING...' : `CLAIM +${nearbyCoin.coin_value ?? 50}`}
          </Text>
        </Pressable>
      )}
    </View>
  );
});

/**
 * 5. OutbreakZonesMapLayer (MapLayer Slot)
 * Renders procedural Antidote, Drop Pod, and Coin Cache zones on the MapLibre tactical canvas.
 */
export const OutbreakZonesMapLayer = memo(function OutbreakZonesMapLayer({
  state,
}: HudWidgetProps) {
  const dynamicZones: any[] = (state?.game as any)?.mode_data?.dynamic_zones || [];
  const coinCaches: any[] = (state?.game as any)?.outbreak_coins || [];
  const allZones = [
    ...dynamicZones,
    ...coinCaches.map((c) => ({ ...c, type: 'coin_cache', radius_m: c.radius_m || 20 })),
  ];
  if (allZones.length === 0) return null;

  return (
    <>
      {allZones.map((z, idx) => {
        const ring = circleRing({ longitude: z.longitude, latitude: z.latitude }, z.radius_m || 20);
        const point: PointCollection = {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'Point',
                coordinates: [z.longitude, z.latitude],
              },
              properties: {},
            },
          ],
        };
        const color =
          z.type === 'antidote' ? '#10B981' : z.type === 'coin_cache' ? '#F59E0B' : '#00F0FF';
        const keyPrefix = `outbreak-zone-${z.id || idx}`;

        return (
          <React.Fragment key={keyPrefix}>
            <GeoJSONSource id={`${keyPrefix}-ring`} data={ring}>
              <Layer
                id={`${keyPrefix}-fill`}
                type="fill"
                paint={{ 'fill-color': color, 'fill-opacity': 0.15 }}
              />
              <Layer
                id={`${keyPrefix}-line`}
                type="line"
                paint={{ 'line-color': color, 'line-width': 2, 'line-dasharray': [2, 2] }}
              />
            </GeoJSONSource>
            <GeoJSONSource id={`${keyPrefix}-point`} data={point}>
              <Layer
                id={`${keyPrefix}-circle`}
                type="circle"
                paint={{
                  'circle-radius': 7,
                  'circle-color': color,
                  'circle-stroke-width': 2,
                  'circle-stroke-color': '#FFFFFF',
                }}
              />
            </GeoJSONSource>
          </React.Fragment>
        );
      })}
    </>
  );
});

export const outbreakHordeWidgets: HudWidget[] = [
  {
    id: 'outbreak_bio_health',
    slot: 'banner',
    roles: ['runner'],
    phases: ['live'],
    priority: 1,
    Component: BioHealthBarWidget,
  },
  {
    id: 'outbreak_ability_drawer',
    slot: 'actions',
    roles: ['runner'],
    phases: ['live'],
    priority: 1,
    Component: AbilityDrawerWidget,
  },
  {
    id: 'outbreak_zombie_infect',
    slot: 'actions',
    roles: ['hunter'],
    phases: ['live'],
    priority: 1,
    Component: ZombieInfectButtonWidget,
  },
  {
    id: 'outbreak_antidote_proximity',
    slot: 'banner',
    roles: ['runner'],
    phases: ['live'],
    priority: 2,
    Component: AntidoteNearbyBannerWidget,
  },
  {
    id: 'outbreak_zones_map_layer',
    slot: 'mapLayer',
    roles: ['runner', 'hunter'],
    phases: ['head_start', 'live'],
    priority: 1,
    Component: OutbreakZonesMapLayer,
  },
];

const styles = StyleSheet.create({
  healthBanner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    marginHorizontal: 12,
    marginTop: 6,
  },
  healthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  healthLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  healthTitle: {
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  healthValue: {
    fontWeight: '900',
    fontSize: 14,
  },
  healthMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  gaugeTrack: {
    height: 6,
    width: '100%',
    overflow: 'hidden',
  },
  gaugeFill: {
    height: '100%',
  },
  distressNotice: {
    marginTop: 6,
    fontSize: 10,
    fontWeight: '700',
  },
  abilitiesContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  abilityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  abilityText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  infectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 24,
    elevation: 4,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
  },
  infectText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 13,
    letterSpacing: 1,
  },
  antidoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  antidoteText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
});
