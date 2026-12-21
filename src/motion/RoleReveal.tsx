import React, { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

interface RoleVisualTheme {
  bg: string;
  ink: string;
  subInk: string;
  pillBg: string;
  pillBorder: string;
  streak: string;
  ctaBg: string;
  ctaText: string;
  badgeText: string;
  barStyle: 'light-content' | 'dark-content';
}

const ROLE_THEMES: Record<RoleRevealProps['role'], RoleVisualTheme> = {
  hunter: {
    bg: '#E80D2B',
    ink: '#FFFFFF',
    subInk: 'rgba(255, 255, 255, 0.90)',
    pillBg: 'rgba(0, 0, 0, 0.22)',
    pillBorder: 'rgba(255, 255, 255, 0.30)',
    streak: 'rgba(255, 255, 255, 0.09)',
    ctaBg: '#FFFFFF',
    ctaText: '#06060A',
    badgeText: 'HUNTER',
    barStyle: 'light-content',
  },
  double_agent: {
    bg: '#C8102E',
    ink: '#FFFFFF',
    subInk: 'rgba(255, 255, 255, 0.90)',
    pillBg: 'rgba(0, 0, 0, 0.26)',
    pillBorder: 'rgba(255, 184, 0, 0.55)',
    streak: 'rgba(255, 184, 0, 0.11)',
    ctaBg: '#FFB800',
    ctaText: '#06060A',
    badgeText: 'DOUBLE AGENT',
    barStyle: 'light-content',
  },
  runner: {
    bg: '#CCFF00',
    ink: '#06060A',
    subInk: 'rgba(6, 6, 10, 0.80)',
    pillBg: 'rgba(6, 6, 10, 0.10)',
    pillBorder: 'rgba(6, 6, 10, 0.24)',
    streak: 'rgba(6, 6, 10, 0.07)',
    ctaBg: '#06060A',
    ctaText: '#CCFF00',
    badgeText: 'RUNNER',
    barStyle: 'dark-content',
  },
  bodyguard: {
    bg: '#00E676',
    ink: '#06060A',
    subInk: 'rgba(6, 6, 10, 0.82)',
    pillBg: 'rgba(6, 6, 10, 0.10)',
    pillBorder: 'rgba(6, 6, 10, 0.22)',
    streak: 'rgba(6, 6, 10, 0.07)',
    ctaBg: '#06060A',
    ctaText: '#00E676',
    badgeText: 'BODYGUARD',
    barStyle: 'dark-content',
  },
  vip: {
    bg: '#FFB800',
    ink: '#06060A',
    subInk: 'rgba(6, 6, 10, 0.84)',
    pillBg: 'rgba(6, 6, 10, 0.11)',
    pillBorder: 'rgba(6, 6, 10, 0.24)',
    streak: 'rgba(255, 255, 255, 0.16)',
    ctaBg: '#06060A',
    ctaText: '#FFB800',
    badgeText: 'VIP',
    barStyle: 'dark-content',
  },
  operator: {
    bg: '#1D4ED8',
    ink: '#FFFFFF',
    subInk: 'rgba(255, 255, 255, 0.90)',
    pillBg: 'rgba(0, 0, 0, 0.22)',
    pillBorder: 'rgba(255, 255, 255, 0.28)',
    streak: 'rgba(255, 255, 255, 0.08)',
    ctaBg: '#FFFFFF',
    ctaText: '#06060A',
    badgeText: 'OPERATOR',
    barStyle: 'light-content',
  },
  spectator: {
    bg: '#18181F',
    ink: '#FFFFFF',
    subInk: 'rgba(255, 255, 255, 0.82)',
    pillBg: 'rgba(255, 255, 255, 0.08)',
    pillBorder: 'rgba(255, 255, 255, 0.20)',
    streak: 'rgba(255, 255, 255, 0.04)',
    ctaBg: '#FFFFFF',
    ctaText: '#06060A',
    badgeText: 'SPECTATOR',
    barStyle: 'light-content',
  },
};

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
  complexity = 'low',
  onAcknowledge,
}: RoleRevealProps): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'scanning' | 'revealed'>('scanning');

  const [questionScale] = useState(() => new Animated.Value(0.84));
  const [haloScale] = useState(() => new Animated.Value(0.8));
  const [haloOpacity] = useState(() => new Animated.Value(0.7));
  const [floodOpacity] = useState(() => new Animated.Value(0));
  const [floodScale] = useState(() => new Animated.Value(0.96));

  useEffect(() => {
    if (!visible) {
      const resetTimer = setTimeout(() => {
        setPhase('scanning');
      }, 0);
      questionScale.setValue(0.84);
      haloScale.setValue(0.8);
      haloOpacity.setValue(0.7);
      floodOpacity.setValue(0);
      floodScale.setValue(0.96);
      return () => clearTimeout(resetTimer);
    }

    triggerHaptic('roleReveal');

    if (reducedMotion) {
      const immediateTimer = setTimeout(() => {
        setPhase('revealed');
        floodOpacity.setValue(1);
        floodScale.setValue(1);
      }, 0);
      return () => clearTimeout(immediateTimer);
    }

    const mysteryAnim = Animated.parallel([
      Animated.sequence([
        Animated.timing(questionScale, {
          toValue: 1.08,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(questionScale, {
          toValue: 0.96,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(haloScale, {
          toValue: 1.65,
          duration: 1350,
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(haloOpacity, {
          toValue: 0.15,
          duration: 1350,
          useNativeDriver: true,
        }),
      ]),
    ]);

    let cancelled = false;
    mysteryAnim.start(() => {
      if (cancelled) return;
      triggerHaptic('tagConfirmed');
      setPhase('revealed');
      Animated.parallel([
        Animated.timing(floodOpacity, {
          toValue: 1,
          duration: 210,
          useNativeDriver: true,
        }),
        Animated.spring(floodScale, {
          toValue: 1,
          friction: 8,
          tension: 75,
          useNativeDriver: true,
        }),
      ]).start();
    });

    return () => {
      cancelled = true;
      mysteryAnim.stop();
    };
  }, [visible, reducedMotion, questionScale, haloScale, haloOpacity, floodOpacity, floodScale]);

  const theme = ROLE_THEMES[role] || ROLE_THEMES.runner;
  const resolvedCta =
    ctaLabel || (role === 'hunter' ? "GOT IT · LET'S HUNT" : 'GOT IT · START RUNNING');

  const topTag = isBlindRandom
    ? `${theme.badgeText} · SECRET RANDOM`
    : complexity === 'high'
      ? `${theme.badgeText} · SPECIAL ROLE`
      : theme.badgeText;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onAcknowledge}
    >
      <StatusBar barStyle={phase === 'revealed' ? theme.barStyle : 'light-content'} />

      {phase === 'scanning' ? (
        <View
          style={[
            styles.mysteryRoot,
            {
              paddingTop: Math.max(insets.top, 24) + 16,
              paddingBottom: Math.max(insets.bottom, 24) + 18,
            },
          ]}
        >
          <View style={styles.mysteryTopPill}>
            <Text style={styles.mysteryTopPillText}>
              {isBlindRandom ? 'RANDOMIZING TEAMS' : 'ASSIGNING ROLE'}
            </Text>
          </View>

          <View style={styles.mysteryCenterWrap}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.mysteryHaloOuter,
                {
                  transform: [{ scale: haloScale }],
                  opacity: haloOpacity,
                },
              ]}
            />
            <View pointerEvents="none" style={styles.mysteryHaloInner} />
            <Animated.Text
              style={[
                styles.mysteryQuestionMark,
                {
                  transform: [{ scale: questionScale }],
                },
              ]}
            >
              ?
            </Animated.Text>
          </View>

          <View style={styles.mysteryFooter}>
            <Text style={styles.mysteryFooterTitle}>EYES ON YOUR SCREEN</Text>
            <Text style={styles.mysteryFooterSub}>Roles stay locked until everyone launches.</Text>
          </View>
        </View>
      ) : (
        <Animated.View
          style={[
            styles.floodRoot,
            {
              backgroundColor: theme.bg,
              opacity: floodOpacity,
              transform: [{ scale: floodScale }],
              paddingTop: Math.max(insets.top, 24) + 14,
              paddingBottom: Math.max(insets.bottom, 20) + 16,
            },
          ]}
        >
          {/* Diagonal Kinetic Streaks */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <View
              style={[
                styles.streakBar,
                { backgroundColor: theme.streak, top: '12%', right: -90, width: 320, height: 42 },
              ]}
            />
            <View
              style={[
                styles.streakBar,
                { backgroundColor: theme.streak, top: '21%', right: -60, width: 280, height: 18 },
              ]}
            />
            <View
              style={[
                styles.streakBar,
                { backgroundColor: theme.streak, bottom: '24%', left: -90, width: 300, height: 34 },
              ]}
            />
          </View>

          {/* Header Bar */}
          <View style={styles.floodTopRow}>
            <View
              style={[
                styles.floodTagPill,
                { backgroundColor: theme.pillBg, borderColor: theme.pillBorder },
              ]}
            >
              <Text numberOfLines={1} style={[styles.floodTagText, { color: theme.ink }]}>
                {topTag}
              </Text>
            </View>
            {codename ? (
              <View
                style={[
                  styles.floodTagPill,
                  {
                    backgroundColor: theme.pillBg,
                    borderColor: theme.pillBorder,
                    maxWidth: '40%',
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  style={[styles.floodTagText, { color: theme.ink }]}
                >
                  {codename.toUpperCase()}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Colossal Verdict Hero */}
          <View style={styles.floodHero}>
            <Text style={[styles.floodHeadline, { color: theme.ink }]}>{roleTitle}</Text>
            <Text style={[styles.floodBriefing, { color: theme.subInk }]}>{briefing}</Text>
          </View>

          {/* Bottom Stats Strip + Chunky CTA */}
          <View style={styles.floodBottom}>
            {teamStats.length > 0 ? (
              <View style={styles.statsRow}>
                {teamStats.map((stat) => (
                  <View
                    key={stat.label}
                    style={[
                      styles.statChip,
                      { backgroundColor: theme.pillBg, borderColor: theme.pillBorder },
                    ]}
                  >
                    <Text style={[styles.statLabel, { color: theme.subInk }]}>{stat.label}</Text>
                    <Text style={[styles.statValue, { color: theme.ink }]}>{stat.value}</Text>
                  </View>
                ))}
              </View>
            ) : intelRules.length > 0 ? (
              <View style={styles.fallbackRulesWrap}>
                {intelRules.slice(0, 2).map((rule, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.fallbackRulePill,
                      { backgroundColor: theme.pillBg, borderColor: theme.pillBorder },
                    ]}
                  >
                    <Text style={[styles.fallbackRuleText, { color: theme.ink }]}>{rule}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={resolvedCta}
              onPress={onAcknowledge}
              style={({ pressed }) => [
                styles.floodCtaBtn,
                {
                  backgroundColor: theme.ctaBg,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <Text style={[styles.floodCtaText, { color: theme.ctaText }]}>{resolvedCta}</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  mysteryRoot: {
    flex: 1,
    backgroundColor: '#07070E',
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mysteryTopPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 0, 0.42)',
    backgroundColor: 'rgba(255, 184, 0, 0.12)',
  },
  mysteryTopPillText: {
    color: '#FFB800',
    fontFamily: 'Archivo-Bold',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  mysteryCenterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 240,
    height: 240,
  },
  mysteryHaloOuter: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: 'rgba(255, 184, 0, 0.16)',
    borderWidth: 2,
    borderColor: 'rgba(255, 184, 0, 0.45)',
  },
  mysteryHaloInner: {
    position: 'absolute',
    width: 152,
    height: 152,
    borderRadius: 76,
    backgroundColor: 'rgba(255, 184, 0, 0.14)',
  },
  mysteryQuestionMark: {
    fontFamily: 'Archivo-Bold',
    fontSize: 168,
    lineHeight: 184,
    fontWeight: '900',
    color: '#FFB800',
    textShadowColor: 'rgba(255, 138, 0, 0.75)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 28,
  },
  mysteryFooter: {
    alignItems: 'center',
    gap: 4,
  },
  mysteryFooterTitle: {
    color: '#FFFFFF',
    fontFamily: 'Archivo-Bold',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  mysteryFooterSub: {
    color: 'rgba(255, 255, 255, 0.62)',
    fontSize: 12,
    fontWeight: '600',
  },
  floodRoot: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  streakBar: {
    position: 'absolute',
    borderRadius: 24,
    transform: [{ rotate: '-26deg' }],
  },
  floodTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  floodTagPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    flexShrink: 1,
  },
  floodTagText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  floodHero: {
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 12,
  },
  floodHeadline: {
    fontFamily: 'Archivo-Bold',
    fontSize: 74,
    lineHeight: 72,
    fontWeight: '900',
    letterSpacing: -2.4,
  },
  floodBriefing: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
    maxWidth: 360,
  },
  floodBottom: {
    gap: 16,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statChip: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minWidth: 88,
  },
  statLabel: {
    fontFamily: 'Archivo-Bold',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  statValue: {
    fontFamily: 'Archivo-Bold',
    fontSize: 15,
    fontWeight: '900',
    marginTop: 2,
  },
  fallbackRulesWrap: {
    gap: 8,
  },
  fallbackRulePill: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  fallbackRuleText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  floodCtaBtn: {
    height: 58,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  floodCtaText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
