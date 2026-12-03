import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BadgeDefinition } from '../lib/badges';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from '../ui/Text';
import { triggerHaptic } from '../motion/haptics';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = Math.min(SCREEN_WIDTH - 64, 300);
const CARD_HEIGHT = Math.round(CARD_WIDTH * 1.42);
const DRAG_RANGE = 110;

const CATEGORY_COLORS: Record<BadgeDefinition['category'], readonly [string, string]> = {
  milestone: ['#00F5FF', '#7928CA'],
  survival: ['#C7F36B', '#10B981'],
  tracking: ['#FF5C00', '#FBBF24'],
  endurance: ['#38BDF8', '#A855F7'],
};

const SPARKLE_POSITIONS: ReadonlyArray<{
  top: string;
  left: string;
  size: number;
  phase: number;
}> = [
  { top: '12%', left: '16%', size: 5, phase: 1 },
  { top: '19%', left: '78%', size: 6, phase: -1 },
  { top: '28%', left: '34%', size: 4, phase: 1 },
  { top: '32%', left: '84%', size: 5, phase: -1 },
  { top: '44%', left: '14%', size: 6, phase: 1 },
  { top: '48%', left: '66%', size: 4, phase: -1 },
  { top: '59%', left: '24%', size: 5, phase: -1 },
  { top: '63%', left: '81%', size: 6, phase: 1 },
  { top: '74%', left: '42%', size: 4, phase: 1 },
  { top: '78%', left: '18%', size: 5, phase: -1 },
  { top: '84%', left: '73%', size: 5, phase: 1 },
  { top: '23%', left: '54%', size: 4, phase: -1 },
];

export interface HoloBadgeModalProps {
  visible: boolean;
  badge: BadgeDefinition | null;
  earnedAt?: string | null;
  operativeTag?: string;
  onClose: () => void;
}

function formatUnlockDate(raw?: string | null): string {
  if (!raw) return 'VERIFIED';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return 'VERIFIED';
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function HoloBadgeModal({
  visible,
  badge,
  earnedAt,
  operativeTag,
  onClose,
}: HoloBadgeModalProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [isFlipped, setIsFlipped] = useState(false);

  const openAnim = useRef(new Animated.Value(0)).current;
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const liftAnim = useRef(new Animated.Value(0)).current;
  const flipAnim = useRef(new Animated.Value(0)).current;
  const idleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setIsFlipped(false);
      pan.setValue({ x: 0, y: 0 });
      liftAnim.setValue(0);
      flipAnim.setValue(0);
      openAnim.setValue(0);

      Animated.spring(openAnim, {
        toValue: 1,
        tension: 85,
        friction: 10,
        useNativeDriver: true,
      }).start();

      idleAnim.setValue(0);
      const shimmerLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(idleAnim, {
            toValue: 1,
            duration: 2800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(idleAnim, {
            toValue: -1,
            duration: 2800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      shimmerLoop.start();
      return () => shimmerLoop.stop();
    } else if (mounted) {
      Animated.timing(openAnim, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, openAnim, pan, liftAnim, flipAnim, idleAnim]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          triggerHaptic('buttonTap');
          Animated.spring(liftAnim, {
            toValue: 1,
            tension: 120,
            friction: 9,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderMove: (_evt, gesture) => {
          const clampedX = Math.max(-DRAG_RANGE, Math.min(DRAG_RANGE, gesture.dx));
          const clampedY = Math.max(-DRAG_RANGE, Math.min(DRAG_RANGE, gesture.dy));
          pan.setValue({ x: clampedX, y: clampedY });
        },
        onPanResponderRelease: () => {
          Animated.parallel([
            Animated.spring(pan, {
              toValue: { x: 0, y: 0 },
              tension: 65,
              friction: 8,
              useNativeDriver: true,
            }),
            Animated.spring(liftAnim, {
              toValue: 0,
              tension: 90,
              friction: 9,
              useNativeDriver: true,
            }),
          ]).start();
        },
        onPanResponderTerminate: () => {
          Animated.parallel([
            Animated.spring(pan, {
              toValue: { x: 0, y: 0 },
              tension: 65,
              friction: 8,
              useNativeDriver: true,
            }),
            Animated.spring(liftAnim, {
              toValue: 0,
              tension: 90,
              friction: 9,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    [pan, liftAnim]
  );

  const handleFlip = () => {
    triggerHaptic('buttonTap');
    const next = !isFlipped;
    setIsFlipped(next);
    Animated.spring(flipAnim, {
      toValue: next ? 180 : 0,
      tension: 60,
      friction: 9,
      useNativeDriver: true,
    }).start();
  };

  if (!mounted || !badge) return null;

  const [catPrimary, catSecondary] = CATEGORY_COLORS[badge.category] ?? [
    colors.primary,
    colors.accent,
  ];
  const unlockDateLabel = formatUnlockDate(earnedAt);

  // 3D tilt angles from drag + gentle ambient float
  const tiltYFromPan = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: ['-24deg', '24deg'],
    extrapolate: 'clamp',
  });
  const tiltXFromPan = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: ['20deg', '-20deg'],
    extrapolate: 'clamp',
  });
  const idleTiltY = idleAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-4deg', '4deg'],
  });
  const flipRotateY = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['0deg', '180deg'],
  });

  const translateX = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-18, 18],
    extrapolate: 'clamp',
  });
  const translateY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-18, 18],
    extrapolate: 'clamp',
  });
  const touchScale = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.045],
  });

  // Holographic diffraction & glare transforms driven by drag + idle wave
  const holoShiftX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [-95, 95],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({
      inputRange: [-1, 1],
      outputRange: [-28, 28],
    })
  );
  const holoShiftY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-80, 80],
    extrapolate: 'clamp',
  });
  const counterShiftX = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [75, -75],
    extrapolate: 'clamp',
  });
  const glareX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [-120, 120],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({
      inputRange: [-1, 1],
      outputRange: [-40, 40],
    })
  );
  const glareY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-110, 110],
    extrapolate: 'clamp',
  });
  const emblemParallaxX = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [12, -12],
    extrapolate: 'clamp',
  });
  const emblemParallaxY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [10, -10],
    extrapolate: 'clamp',
  });

  const frontOpacity = flipAnim.interpolate({
    inputRange: [0, 88, 92, 180],
    outputRange: [1, 1, 0, 0],
    extrapolate: 'clamp',
  });
  const backOpacity = flipAnim.interpolate({
    inputRange: [0, 88, 92, 180],
    outputRange: [0, 0, 1, 1],
    extrapolate: 'clamp',
  });

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View
        style={[
          styles.backdrop,
          {
            opacity: openAnim,
            paddingTop: Math.max(insets.top, 20),
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close holographic badge card"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />

        {/* Top Minimal Action Bar */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => {
              triggerHaptic('buttonTap');
              onClose();
            }}
            style={styles.topCircleBtn}
            hitSlop={10}
          >
            <Ionicons name="close" size={20} color="#FFFFFF" />
          </Pressable>
        </View>

        {/* Interactive 3D Holographic Card Stage */}
        <Animated.View
          {...panResponder.panHandlers}
          style={[
            styles.cardStage,
            {
              opacity: openAnim,
              transform: [
                { perspective: 950 },
                { translateX },
                { translateY },
                { scale: openAnim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
                { scale: touchScale },
                { rotateX: tiltXFromPan },
                { rotateY: tiltYFromPan },
                { rotateY: idleTiltY },
                { rotateY: flipRotateY },
              ],
            },
          ]}
        >
          {/* Prismatic Diffraction Frame */}
          <LinearGradient
            colors={[catPrimary, '#7928CA', '#FF0080', '#C7F36B', '#FBBF24', catSecondary]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.prismRim}
          >
            <View style={styles.cardInnerShell}>
              {/* Layer 2: Primary Spectral Diffraction Foil */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.holoSpectrumLayer,
                  {
                    transform: [
                      { translateX: holoShiftX },
                      { translateY: holoShiftY },
                      { rotate: '-28deg' },
                    ],
                  },
                ]}
              >
                <LinearGradient
                  colors={[
                    'transparent',
                    'rgba(0, 245, 255, 0.28)',
                    'rgba(121, 40, 202, 0.30)',
                    'rgba(255, 0, 128, 0.24)',
                    'rgba(199, 243, 107, 0.30)',
                    'rgba(251, 191, 36, 0.26)',
                    'transparent',
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              {/* Layer 3: Cross-Angle Interference Foil Wave */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.holoCrossLayer,
                  {
                    transform: [{ translateX: counterShiftX }, { rotate: '22deg' }],
                  },
                ]}
              >
                <LinearGradient
                  colors={[
                    'transparent',
                    'rgba(199, 243, 107, 0.16)',
                    'rgba(0, 245, 255, 0.22)',
                    'rgba(168, 85, 247, 0.20)',
                    'transparent',
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              {/* Layer 4: Sparkle Facets (holospot-style diffraction glints) */}
              <Animated.View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  {
                    transform: [
                      { translateX: emblemParallaxX },
                      { translateY: emblemParallaxY },
                    ],
                  },
                ]}
              >
                {SPARKLE_POSITIONS.map((sp, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.sparkleDot,
                      {
                        top: sp.top as any,
                        left: sp.left as any,
                        width: sp.size,
                        height: sp.size,
                        backgroundColor: idx % 2 === 0 ? '#FFFFFF' : catPrimary,
                        opacity: 0.45 + (idx % 3) * 0.18,
                      },
                    ]}
                  />
                ))}
              </Animated.View>

              {/* Layer 5: Specular Glare Spotlight */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.glareSpotlight,
                  {
                    transform: [{ translateX: glareX }, { translateY: glareY }],
                  },
                ]}
              >
                <LinearGradient
                  colors={[
                    'transparent',
                    'rgba(255, 255, 255, 0.06)',
                    'rgba(255, 255, 255, 0.24)',
                    'rgba(255, 255, 255, 0.06)',
                    'transparent',
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              {/* FRONT FACE */}
              <Animated.View
                pointerEvents={isFlipped ? 'none' : 'auto'}
                style={[styles.cardFace, { opacity: frontOpacity }]}
              >
                {/* Header Row: Category + Verified Stamp */}
                <View style={styles.faceHeader}>
                  <View
                    style={[
                      styles.categoryBadge,
                      {
                        borderColor: catPrimary,
                        backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      },
                    ]}
                  >
                    <Text style={[styles.categoryText, { color: catPrimary }]}>
                      {badge.category.toUpperCase()}
                    </Text>
                  </View>
                  <Ionicons name="checkmark-circle" size={18} color={catSecondary} />
                </View>

                {/* Parallax Raised Emblem Medallion */}
                <Animated.View
                  style={[
                    styles.emblemStage,
                    {
                      transform: [
                        { translateX: emblemParallaxX },
                        { translateY: emblemParallaxY },
                      ],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[catPrimary, catSecondary]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.emblemOuterRing}
                  >
                    <View style={styles.emblemInnerCore}>
                      <Ionicons
                        name={badge.icon as any}
                        size={54}
                        color={catPrimary}
                      />
                    </View>
                  </LinearGradient>
                </Animated.View>

                {/* Badge Title & Description */}
                <View style={styles.titleBlock}>
                  <Text style={styles.cardTitle}>{badge.title.toUpperCase()}</Text>
                  <Text style={styles.cardDesc} numberOfLines={3}>
                    {badge.description}
                  </Text>
                </View>

                {/* Footer Verification Strip */}
                <View style={styles.faceFooter}>
                  <Text style={styles.footerMeta}>{unlockDateLabel}</Text>
                  <Text style={[styles.footerBrand, { color: catPrimary }]}>GHOSTRUN</Text>
                </View>
              </Animated.View>

              {/* BACK FACE (Rotated 180deg inside frame so text reads forwards when card flips) */}
              <Animated.View
                pointerEvents={isFlipped ? 'auto' : 'none'}
                style={[
                  styles.cardFace,
                  styles.cardBackFace,
                  {
                    opacity: backOpacity,
                    transform: [{ rotateY: '180deg' }],
                  },
                ]}
              >
                <View style={styles.faceHeader}>
                  <Text style={[styles.categoryText, { color: catPrimary }]}>
                    GHOSTRUN // HOLO
                  </Text>
                  <Ionicons name="shield-checkmark" size={18} color={catSecondary} />
                </View>

                <View style={styles.backSpecList}>
                  <View style={styles.backSpecRow}>
                    <Text style={styles.backSpecLabel}>BADGE</Text>
                    <Text style={styles.backSpecValue}>{badge.title}</Text>
                  </View>
                  <View style={styles.backSpecRow}>
                    <Text style={styles.backSpecLabel}>CATEGORY</Text>
                    <Text style={styles.backSpecValue}>{badge.category.toUpperCase()}</Text>
                  </View>
                  <View style={styles.backSpecRow}>
                    <Text style={styles.backSpecLabel}>UNLOCKED</Text>
                    <Text style={styles.backSpecValue}>{unlockDateLabel}</Text>
                  </View>
                  {Boolean(operativeTag) && (
                    <View style={styles.backSpecRow}>
                      <Text style={styles.backSpecLabel}>OPERATIVE</Text>
                      <Text style={styles.backSpecValue}>{operativeTag}</Text>
                    </View>
                  )}
                  <View style={styles.backSpecRow}>
                    <Text style={styles.backSpecLabel}>ID</Text>
                    <Text style={[styles.backSpecValue, { color: catPrimary }]}>
                      {badge.id.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.faceFooter}>
                  <Text style={styles.footerMeta}>VERIFIED RECORD</Text>
                  <Text style={[styles.footerBrand, { color: catSecondary }]}>PRISM FOIL</Text>
                </View>
              </Animated.View>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Bottom Interactive Controls */}
        <View style={styles.controlsBar}>
          <Text style={styles.hintText}>Drag to tilt in 3D</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Flip badge card"
            onPress={handleFlip}
            style={({ pressed }) => [
              styles.flipBtn,
              pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name="sync-outline" size={16} color="#FFFFFF" />
            <Text style={styles.flipBtnText}>{isFlipped ? 'Front' : 'Flip'}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 7, 13, 0.90)',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  topCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardStage: {
    width: CARD_WIDTH + 6,
    height: CARD_HEIGHT + 6,
    shadowColor: '#00F5FF',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
    elevation: 18,
  },
  prismRim: {
    flex: 1,
    borderRadius: 26,
    padding: 3,
  },
  cardInnerShell: {
    flex: 1,
    borderRadius: 23,
    backgroundColor: '#0A0D16',
    overflow: 'hidden',
  },
  holoSpectrumLayer: {
    position: 'absolute',
    width: CARD_WIDTH * 2.2,
    height: CARD_HEIGHT * 2.2,
    top: -CARD_HEIGHT * 0.6,
    left: -CARD_WIDTH * 0.6,
  },
  holoCrossLayer: {
    position: 'absolute',
    width: CARD_WIDTH * 2.4,
    height: CARD_HEIGHT * 2.4,
    top: -CARD_HEIGHT * 0.7,
    left: -CARD_WIDTH * 0.7,
  },
  sparkleDot: {
    position: 'absolute',
    borderRadius: 999,
    transform: [{ rotate: '45deg' }],
  },
  glareSpotlight: {
    position: 'absolute',
    width: CARD_WIDTH * 2.2,
    height: CARD_HEIGHT * 2.2,
    top: -CARD_HEIGHT * 0.6,
    left: -CARD_WIDTH * 0.6,
  },
  cardFace: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    padding: 20,
    justifyContent: 'space-between',
  },
  cardBackFace: {
    backgroundColor: 'rgba(8, 11, 20, 0.72)',
  },
  faceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  emblemStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  emblemOuterRing: {
    width: 124,
    height: 124,
    borderRadius: 62,
    padding: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
  },
  emblemInnerCore: {
    width: '100%',
    height: '100%',
    borderRadius: 60,
    backgroundColor: 'rgba(11, 15, 26, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontFamily: 'Archivo-Black',
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  cardDesc: {
    fontFamily: 'SegoeUI-Regular',
    fontSize: 12,
    lineHeight: 17,
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  faceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
  footerMeta: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(255, 255, 255, 0.60)',
  },
  footerBrand: {
    fontFamily: 'Archivo-Black',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  backSpecList: {
    gap: 14,
    paddingHorizontal: 4,
  },
  backSpecRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    paddingBottom: 8,
  },
  backSpecLabel: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: 'rgba(255, 255, 255, 0.52)',
  },
  backSpecValue: {
    fontFamily: 'Archivo-Bold',
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  controlsBar: {
    alignItems: 'center',
    gap: 12,
    paddingBottom: 8,
  },
  hintText: {
    fontFamily: 'SegoeUI-Regular',
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.64)',
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.20)',
  },
  flipBtnText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
