import React, { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { RoleRevealStat } from '../lib/blindTeamsCore';
import { Text } from '../ui/Text';
import { useReducedMotion } from './reduced-motion';
import { triggerHaptic } from './haptics';

export interface RoleRevealProps {
  visible: boolean;
  role: 'runner' | 'hunter' | 'operator' | 'vip' | 'bodyguard' | 'double_agent' | 'spectator';
  roleTitle: string;
  codename?: string;
  briefing: string;
  intelRules?: string[];
  teamStats?: RoleRevealStat[];
  ctaLabel?: string;
  isBlindRandom?: boolean;
  complexity?: 'low' | 'high';
  onAcknowledge: () => void;
}

interface TacticalTheme {
  voidBg: string;
  glowTop: string;
  glowMid: string;
  neon: string;
  neonDim: string;
  surface: string;
  border: string;
  ctaBg: string;
  ctaText: string;
  clearanceTag: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const GHOSTRUN_ROLE_THEMES: Record<RoleRevealProps['role'], TacticalTheme> = {
  hunter: {
    voidBg: '#090205',
    glowTop: 'rgba(255, 31, 75, 0.34)',
    glowMid: 'rgba(255, 31, 75, 0.08)',
    neon: '#FF1F4B',
    neonDim: 'rgba(255, 31, 75, 0.22)',
    surface: 'rgba(28, 8, 14, 0.86)',
    border: 'rgba(255, 31, 75, 0.45)',
    ctaBg: '#FF1F4B',
    ctaText: '#FFFFFF',
    clearanceTag: 'CLEARANCE // HUNTER',
    icon: 'locate',
  },
  double_agent: {
    voidBg: '#0C0306',
    glowTop: 'rgba(255, 31, 75, 0.28)',
    glowMid: 'rgba(255, 184, 0, 0.10)',
    neon: '#FF3B5C',
    neonDim: 'rgba(255, 184, 0, 0.20)',
    surface: 'rgba(24, 10, 14, 0.88)',
    border: 'rgba(255, 184, 0, 0.5)',
    ctaBg: '#FFB800',
    ctaText: '#05050A',
    clearanceTag: 'COVERT // DOUBLE AGENT',
    icon: 'git-branch',
  },
  runner: {
    voidBg: '#050902',
    glowTop: 'rgba(204, 255, 0, 0.26)',
    glowMid: 'rgba(204, 255, 0, 0.06)',
    neon: '#CCFF00',
    neonDim: 'rgba(204, 255, 0, 0.18)',
    surface: 'rgba(13, 19, 8, 0.88)',
    border: 'rgba(204, 255, 0, 0.42)',
    ctaBg: '#CCFF00',
    ctaText: '#05050A',
    clearanceTag: 'CLEARANCE // RUNNER',
    icon: 'eye-off',
  },
  bodyguard: {
    voidBg: '#020A07',
    glowTop: 'rgba(0, 230, 118, 0.26)',
    glowMid: 'rgba(0, 230, 118, 0.06)',
    neon: '#00E676',
    neonDim: 'rgba(0, 230, 118, 0.18)',
    surface: 'rgba(8, 20, 14, 0.88)',
    border: 'rgba(0, 230, 118, 0.42)',
    ctaBg: '#00E676',
    ctaText: '#05050A',
    clearanceTag: 'DETAIL // BODYGUARD',
    icon: 'shield-checkmark',
  },
  vip: {
    voidBg: '#0C0801',
    glowTop: 'rgba(255, 184, 0, 0.28)',
    glowMid: 'rgba(255, 184, 0, 0.07)',
    neon: '#FFB800',
    neonDim: 'rgba(255, 184, 0, 0.18)',
    surface: 'rgba(22, 16, 6, 0.88)',
    border: 'rgba(255, 184, 0, 0.45)',
    ctaBg: '#FFB800',
    ctaText: '#05050A',
    clearanceTag: 'PRIORITY // VIP',
    icon: 'star',
  },
  operator: {
    voidBg: '#03060F',
    glowTop: 'rgba(59, 130, 246, 0.30)',
    glowMid: 'rgba(59, 130, 246, 0.08)',
    neon: '#60A5FA',
    neonDim: 'rgba(96, 165, 250, 0.20)',
    surface: 'rgba(10, 16, 30, 0.88)',
    border: 'rgba(96, 165, 250, 0.45)',
    ctaBg: '#3B82F6',
    ctaText: '#FFFFFF',
    clearanceTag: 'LINK // OVERWATCH',
    icon: 'radio',
  },
  spectator: {
    voidBg: '#08080D',
    glowTop: 'rgba(167, 139, 250, 0.22)',
    glowMid: 'rgba(167, 139, 250, 0.05)',
    neon: '#A78BFA',
    neonDim: 'rgba(167, 139, 250, 0.16)',
    surface: 'rgba(16, 16, 24, 0.88)',
    border: 'rgba(167, 139, 250, 0.36)',
    ctaBg: '#A78BFA',
    ctaText: '#05050A',
    clearanceTag: 'OBSERVER',
    icon: 'eye',
  },
};

function CornerReticle({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.cornerTL, { borderColor: color }]} />
      <View style={[styles.cornerTR, { borderColor: color }]} />
      <View style={[styles.cornerBL, { borderColor: color }]} />
      <View style={[styles.cornerBR, { borderColor: color }]} />
    </View>
  );
}

export function RoleReveal({
  visible,
  role,
  roleTitle,
  codename,
  briefing,
  intelRules = [],
  teamStats = [],
  ctaLabel,
  isBlindRandom = false,
  onAcknowledge,
}: RoleRevealProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'scanning' | 'revealed'>('scanning');

  const [reticleScale] = useState(() => new Animated.Value(0.75));
  const [pulseRingScale] = useState(() => new Animated.Value(0.55));
  const [pulseRingOpacity] = useState(() => new Animated.Value(0.85));
  const [revealOpacity] = useState(() => new Animated.Value(0));
  const [revealTranslateY] = useState(() => new Animated.Value(18));

  useEffect(() => {
    if (!visible) {
      const resetTimer = setTimeout(() => {
        setPhase('scanning');
      }, 0);
      reticleScale.setValue(0.75);
      pulseRingScale.setValue(0.55);
      pulseRingOpacity.setValue(0.85);
      revealOpacity.setValue(0);
      revealTranslateY.setValue(18);
      return () => clearTimeout(resetTimer);
    }

    triggerHaptic('roleReveal');

    if (reducedMotion) {
      const immediateTimer = setTimeout(() => {
        setPhase('revealed');
        revealOpacity.setValue(1);
        revealTranslateY.setValue(0);
      }, 0);
      return () => clearTimeout(immediateTimer);
    }

    const scanAnim = Animated.parallel([
      Animated.spring(reticleScale, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: true,
      }),
      Animated.timing(pulseRingScale, {
        toValue: 2.2,
        duration: 1350,
        useNativeDriver: true,
      }),
      Animated.timing(pulseRingOpacity, {
        toValue: 0,
        duration: 1350,
        useNativeDriver: true,
      }),
    ]);

    let cancelled = false;
    scanAnim.start(() => {
      if (cancelled) return;
      triggerHaptic('tagConfirmed');
      setPhase('revealed');
      Animated.parallel([
        Animated.timing(revealOpacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.spring(revealTranslateY, {
          toValue: 0,
          friction: 8,
          tension: 70,
          useNativeDriver: true,
        }),
      ]).start();
    });

    return () => {
      cancelled = true;
      scanAnim.stop();
    };
  }, [
    visible,
    reducedMotion,
    reticleScale,
    pulseRingScale,
    pulseRingOpacity,
    revealOpacity,
    revealTranslateY,
  ]);

  const theme = GHOSTRUN_ROLE_THEMES[role] || GHOSTRUN_ROLE_THEMES.runner;
  const resolvedCta = ctaLabel || (role === 'hunter' ? 'ENGAGE HUNT' : 'GO DARK');
  const titleLines = roleTitle.split('\n');
  const topLine = titleLines[0] || roleTitle;
  const accentLine = titleLines.length > 1 ? titleLines.slice(1).join(' ') : null;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onAcknowledge}
    >
      <StatusBar barStyle="light-content" />

      {phase === 'scanning' ? (
        <View
          style={[
            styles.scanRoot,
            {
              paddingTop: Math.max(insets.top, 24) + 16,
              paddingBottom: Math.max(insets.bottom, 24) + 18,
            },
          ]}
        >
          {/* Tactical Background Sonar Grid */}
          <View pointerEvents="none" style={styles.radarGridBackdrop}>
            <View style={styles.radarRingOuter} />
            <View style={styles.radarRingMid} />
            <View style={styles.radarCrosshairV} />
            <View style={styles.radarCrosshairH} />
          </View>

          <View style={styles.scanTopPill}>
            <View style={styles.scanLiveDot} />
            <Text style={styles.scanTopPillText}>
              {isBlindRandom ? 'BLIND DEPLOY // RANDOMIZING' : 'ENCRYPTED ASSIGNMENT'}
            </Text>
          </View>

          <View style={styles.scanReticleCenter}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.scanWaveRing,
                {
                  transform: [{ scale: pulseRingScale }],
                  opacity: pulseRingOpacity,
                },
              ]}
            />
            <Animated.View
              style={[styles.scanReticleFrame, { transform: [{ scale: reticleScale }] }]}
            >
              <CornerReticle color="#A78BFA" />
              <Text style={styles.scanMysteryGlyph}>?</Text>
            </Animated.View>
          </View>

          <View style={styles.scanFooter}>
            <Text style={styles.scanFooterTitle}>EYES ON YOUR SCREEN ONLY</Text>
            <Text style={styles.scanFooterSub}>Acquiring role clearance…</Text>
          </View>
        </View>
      ) : (
        <Animated.View
          style={[
            styles.verdictRoot,
            {
              backgroundColor: theme.voidBg,
              opacity: revealOpacity,
              paddingTop: Math.max(insets.top, 24) + 14,
              paddingBottom: Math.max(insets.bottom, 20) + 16,
            },
          ]}
        >
          {/* Role Neon Glow Atmosphere + Radar Watermark */}
          <LinearGradient
            colors={[theme.glowTop, theme.glowMid, theme.voidBg]}
            locations={[0, 0.48, 0.92]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          <View pointerEvents="none" style={styles.verdictRadarWatermark}>
            <View style={[styles.verdictRadarRingLg, { borderColor: theme.neonDim }]} />
            <View style={[styles.verdictRadarRingSm, { borderColor: theme.neonDim }]} />
            <View style={[styles.verdictCrosshairH, { backgroundColor: theme.neonDim }]} />
          </View>

          {/* Header Bar */}
          <View style={styles.verdictHeader}>
            <View
              style={[
                styles.clearanceBadge,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons name={theme.icon} size={13} color={theme.neon} />
              <Text numberOfLines={1} style={[styles.clearanceText, { color: theme.neon }]}>
                {theme.clearanceTag}
              </Text>
            </View>
            {codename ? (
              <View
                style={[
                  styles.codenameBadge,
                  { backgroundColor: theme.surface, borderColor: 'rgba(255,255,255,0.16)' },
                ]}
              >
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.codenameText}>
                  {codename.toUpperCase()}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Center Tactical Dossier */}
          <Animated.View
            style={[styles.verdictCenter, { transform: [{ translateY: revealTranslateY }] }]}
          >
            {isBlindRandom && (
              <Text style={[styles.secretStamp, { color: theme.neon }]}>SECRET RANDOM DRAW</Text>
            )}

            <View style={styles.headlineBlock}>
              <Text style={styles.headlinePrimary}>{topLine}</Text>
              {accentLine ? (
                <Text
                  style={[
                    styles.headlineAccent,
                    { color: theme.neon, textShadowColor: theme.glowTop },
                  ]}
                >
                  {accentLine}
                </Text>
              ) : null}
            </View>

            <Text style={styles.briefingText}>{briefing}</Text>
          </Animated.View>

          {/* Bottom HUD Card + Tactical CTA */}
          <View style={styles.verdictFooter}>
            {teamStats.length > 0 ? (
              <View
                style={[
                  styles.hudStatsPanel,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <CornerReticle color={theme.neon} />
                {teamStats.map((stat, idx) => (
                  <View
                    key={stat.label}
                    style={[
                      styles.hudStatCell,
                      idx > 0 && { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.1)' },
                    ]}
                  >
                    <Text numberOfLines={1} style={styles.hudStatLabel}>
                      {stat.label}
                    </Text>
                    <Text style={[styles.hudStatValue, { color: theme.neon }]}>{stat.value}</Text>
                  </View>
                ))}
              </View>
            ) : intelRules.length > 0 ? (
              <View
                style={[
                  styles.fallbackPanel,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <CornerReticle color={theme.neon} />
                {intelRules.slice(0, 2).map((rule, idx) => (
                  <View key={idx} style={styles.fallbackRow}>
                    <View style={[styles.fallbackDot, { backgroundColor: theme.neon }]} />
                    <Text style={styles.fallbackText}>{rule}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={resolvedCta}
              onPress={onAcknowledge}
              style={({ pressed }) => [
                styles.tacticalCtaBtn,
                {
                  backgroundColor: theme.ctaBg,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <Ionicons name={theme.icon} size={18} color={theme.ctaText} />
              <Text style={[styles.tacticalCtaText, { color: theme.ctaText }]}>{resolvedCta}</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  scanRoot: {
    flex: 1,
    backgroundColor: '#05050A',
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  radarGridBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarRingOuter: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.14)',
  },
  radarRingMid: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.22)',
  },
  radarCrosshairV: {
    position: 'absolute',
    width: 1,
    height: 380,
    backgroundColor: 'rgba(167, 139, 250, 0.12)',
  },
  radarCrosshairH: {
    position: 'absolute',
    width: 380,
    height: 1,
    backgroundColor: 'rgba(167, 139, 250, 0.12)',
  },
  scanTopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.42)',
    backgroundColor: 'rgba(20, 18, 34, 0.85)',
  },
  scanLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#CCFF00',
  },
  scanTopPillText: {
    color: '#E9D5FF',
    fontFamily: 'Archivo-Bold',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  scanReticleCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 210,
    height: 210,
  },
  scanWaveRing: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 2,
    borderColor: '#CCFF00',
  },
  scanReticleFrame: {
    width: 154,
    height: 154,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18, 16, 30, 0.86)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.3)',
  },
  scanMysteryGlyph: {
    fontFamily: 'Archivo-Bold',
    fontSize: 108,
    lineHeight: 118,
    fontWeight: '900',
    color: '#CCFF00',
    textShadowColor: 'rgba(204, 255, 0, 0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
  },
  scanFooter: {
    alignItems: 'center',
    gap: 4,
  },
  scanFooterTitle: {
    color: '#FFFFFF',
    fontFamily: 'Archivo-Bold',
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  scanFooterSub: {
    color: '#8E8E98',
    fontSize: 12,
    fontWeight: '600',
  },
  verdictRoot: {
    flex: 1,
    paddingHorizontal: 22,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  verdictRadarWatermark: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verdictRadarRingLg: {
    position: 'absolute',
    width: 440,
    height: 440,
    borderRadius: 220,
    borderWidth: 1,
    right: -130,
    top: '22%',
  },
  verdictRadarRingSm: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    borderWidth: 1,
    right: -40,
    top: '31%',
  },
  verdictCrosshairH: {
    position: 'absolute',
    width: '100%',
    height: 1,
    top: '44%',
    opacity: 0.45,
  },
  verdictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  clearanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    flexShrink: 1,
  },
  clearanceText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  codenameBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    maxWidth: '38%',
  },
  codenameText: {
    color: '#D4D4D8',
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  verdictCenter: {
    justifyContent: 'center',
    gap: 14,
  },
  secretStamp: {
    fontFamily: 'Archivo-Bold',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2,
  },
  headlineBlock: {
    gap: 0,
  },
  headlinePrimary: {
    color: '#F8FAFC',
    fontFamily: 'Archivo-Bold',
    fontSize: 66,
    lineHeight: 64,
    fontWeight: '900',
    letterSpacing: -2,
  },
  headlineAccent: {
    fontFamily: 'Archivo-Bold',
    fontSize: 68,
    lineHeight: 68,
    fontWeight: '900',
    letterSpacing: -2,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 24,
  },
  briefingText: {
    color: 'rgba(248, 250, 252, 0.84)',
    fontSize: 16.5,
    lineHeight: 24,
    fontWeight: '500',
    maxWidth: 350,
  },
  verdictFooter: {
    gap: 14,
  },
  hudStatsPanel: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    position: 'relative',
  },
  hudStatCell: {
    flex: 1,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudStatLabel: {
    color: '#9CA3AF',
    fontFamily: 'Archivo-Bold',
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  hudStatValue: {
    fontFamily: 'Archivo-Bold',
    fontSize: 16,
    fontWeight: '900',
    marginTop: 3,
  },
  fallbackPanel: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
    position: 'relative',
  },
  fallbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fallbackDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  fallbackText: {
    flex: 1,
    color: '#E4E4E7',
    fontSize: 13,
    fontWeight: '600',
  },
  tacticalCtaBtn: {
    height: 54,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
  },
  tacticalCtaText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  cornerTL: {
    position: 'absolute',
    top: -1,
    left: -1,
    width: 11,
    height: 11,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 11,
    height: 11,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    position: 'absolute',
    bottom: -1,
    left: -1,
    width: 11,
    height: 11,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 11,
    height: 11,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 4,
  },
});
