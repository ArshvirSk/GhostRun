import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { saveCapturedCardPng, shareCapturedCard } from '../lib/cardShare';
import { Text } from '../ui/Text';
import { triggerHaptic } from '../motion/haptics';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = Math.min(SCREEN_WIDTH - 68, 290);
const CARD_HEIGHT = Math.round(CARD_WIDTH * 1.4);
const DRAG_RANGE = 115;

// Recessed micro-matrix grid mimicking Volume Hologram security backing (9 cols x 9 rows)
const GRID_ROWS = Array.from({ length: 9 }, (_, r) => r);
const GRID_COLS = Array.from({ length: 9 }, (_, c) => c);

// Holographic laser palette matching holospot Volume Hologram (reflection type)
const HOLO_GREEN_CORE = '#25F46E';
const HOLO_GREEN_MID = '#10C952';
const HOLO_GREEN_DEEP = '#0B6E30';
const HOLO_AMBER_FLARE = 'rgba(205, 132, 24, 0.24)';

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

/**
 * Interactive 3D Volume Hologram card modeled after holospot's reflection hologram:
 * matte obsidian card slab, recessed parallax dot matrix, volumetric depth-layered
 * emerald laser subject with off-axis attenuation, and glass specular sweep.
 */
export function HoloBadgeModal({
  visible,
  badge,
  earnedAt,
  operativeTag,
  onClose,
}: HoloBadgeModalProps) {
  const insets = useSafeAreaInsets();
  const cardRef = useRef<any>(null);
  const [mounted, setMounted] = useState(visible);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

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
        tension: 90,
        friction: 11,
        useNativeDriver: true,
      }).start();

      idleAnim.setValue(0);
      const hoverLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(idleAnim, {
            toValue: 1,
            duration: 3200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(idleAnim, {
            toValue: -1,
            duration: 3200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );
      hoverLoop.start();
      return () => hoverLoop.stop();
    } else if (mounted) {
      Animated.timing(openAnim, {
        toValue: 0,
        duration: 150,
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
            friction: 10,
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
              tension: 62,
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
              tension: 62,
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

  const handleShare = async () => {
    if (!badge || sharing) return;
    triggerHaptic('buttonTap');
    setSharing(true);
    try {
      await shareCapturedCard({
        cardRef,
        dialogTitle: `GhostRun Badge - ${badge.title}`,
        fallbackTitle: `Unlocked ${badge.title} on GhostRun`,
        fallbackMessage: `I unlocked the "${badge.title}" badge on GhostRun! (${badge.description})`,
      });
    } finally {
      setSharing(false);
    }
  };

  const handleSave = async () => {
    if (!badge || sharing) return;
    triggerHaptic('tagConfirmed');
    setSharing(true);
    try {
      const ok = await saveCapturedCardPng(cardRef, `GhostRun_badge_${badge.id}.png`);
      if (ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2200);
      } else {
        Alert.alert('Save Failed', 'Could not save badge image.');
      }
    } finally {
      setSharing(false);
    }
  };

  if (!mounted || !badge) return null;

  const unlockDateLabel = formatUnlockDate(earnedAt);

  // 3D card perspective transforms
  const tiltYFromPan = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: ['-22deg', '22deg'],
    extrapolate: 'clamp',
  });
  const tiltXFromPan = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: ['18deg', '-18deg'],
    extrapolate: 'clamp',
  });
  const idleTiltY = idleAnim.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-2.5deg', '2.5deg'],
  });
  const flipRotateY = flipAnim.interpolate({
    inputRange: [0, 180],
    outputRange: ['0deg', '180deg'],
  });

  const translateX = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-16, 16],
    extrapolate: 'clamp',
  });
  const translateY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-16, 16],
    extrapolate: 'clamp',
  });
  const touchScale = liftAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.035],
  });

  // Recessed matrix + multi-depth volume hologram parallax inside the dark window
  const matrixShiftX = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [9, -9],
    extrapolate: 'clamp',
  });
  const matrixShiftY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [9, -9],
    extrapolate: 'clamp',
  });

  const deepSubjectX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [26, -26],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({ inputRange: [-1, 1], outputRange: [3, -3] })
  );
  const deepSubjectY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [22, -22],
    extrapolate: 'clamp',
  });

  const midSubjectX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [17, -17],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({ inputRange: [-1, 1], outputRange: [2, -2] })
  );
  const midSubjectY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [14, -14],
    extrapolate: 'clamp',
  });

  const surfaceSubjectX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [10, -10],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({ inputRange: [-1, 1], outputRange: [1, -1] })
  );
  const surfaceSubjectY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [8, -8],
    extrapolate: 'clamp',
  });

  // Reflection hologram intensity falls off realistically at steep off-axis angles (Image 7 -> Image 9)
  const beamOpacity = pan.x.interpolate({
    inputRange: [-DRAG_RANGE, -DRAG_RANGE * 0.45, 0, DRAG_RANGE * 0.45, DRAG_RANGE],
    outputRange: [0.42, 0.85, 1, 0.85, 0.42],
    extrapolate: 'clamp',
  });
  const flareOpacity = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, 0, DRAG_RANGE],
    outputRange: [0.22, 0.72, 0.35],
    extrapolate: 'clamp',
  });

  // Subtle surface glass specular sheen sliding over the deep hologram
  const surfaceSheenX = Animated.add(
    pan.x.interpolate({
      inputRange: [-DRAG_RANGE, DRAG_RANGE],
      outputRange: [-110, 110],
      extrapolate: 'clamp',
    }),
    idleAnim.interpolate({ inputRange: [-1, 1], outputRange: [-24, 24] })
  );
  const surfaceSheenY = pan.y.interpolate({
    inputRange: [-DRAG_RANGE, DRAG_RANGE],
    outputRange: [-90, 90],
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

        {/* Top Bar: Flip + Close */}
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Flip badge card"
            onPress={handleFlip}
            style={({ pressed }) => [
              styles.flipBtn,
              pressed && { opacity: 0.78, transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name="sync-outline" size={14} color="#E5E7EB" />
            <Text style={styles.flipBtnText}>{isFlipped ? 'Front' : 'Flip'}</Text>
          </Pressable>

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
            <Ionicons name="close" size={20} color="#E5E7EB" />
          </Pressable>
        </View>

        {/* Interactive 3D Matte Obsidian Card Slab */}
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
                { scale: openAnim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
                { scale: touchScale },
                { rotateX: tiltXFromPan },
                { rotateY: tiltYFromPan },
                { rotateY: idleTiltY },
                { rotateY: flipRotateY },
              ],
            },
          ]}
        >
          <View ref={cardRef} collapsable={false} style={styles.cardBody}>
            {/* Subtle Dark Matte Card Brushed Finish */}
            <LinearGradient
              colors={['#15181B', '#0C0E10', '#090A0C']}
              start={{ x: 0.15, y: 0 }}
              end={{ x: 0.85, y: 1 }}
              style={StyleSheet.absoluteFill}
            />

            {/* Glossy Surface Reflection Sliding Over the Card */}
            <Animated.View
              pointerEvents="none"
              style={[
                styles.surfaceSheenWrap,
                {
                  transform: [
                    { translateX: surfaceSheenX },
                    { translateY: surfaceSheenY },
                    { rotate: '-24deg' },
                  ],
                },
              ]}
            >
              <LinearGradient
                colors={[
                  'transparent',
                  'rgba(255, 255, 255, 0.03)',
                  'rgba(255, 255, 255, 0.09)',
                  'rgba(255, 255, 255, 0.03)',
                  'transparent',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>

            {/* FRONT FACE */}
            <Animated.View
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[styles.cardFace, { opacity: frontOpacity }]}
            >
              {/* Subtle Header */}
              <View style={styles.faceHeader}>
                <Text style={styles.eyebrowText}>{badge.category.toUpperCase()}</Text>
                <View style={styles.verifiedDot} />
              </View>

              {/* Volume Hologram Recessed Optical Window */}
              <View style={styles.holoWindow}>
                <LinearGradient
                  colors={['#030804', '#051208', '#020603']}
                  start={{ x: 0.2, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />

                {/* Recessed Security Matrix Grid */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.matrixLayer,
                    {
                      opacity: beamOpacity,
                      transform: [{ translateX: matrixShiftX }, { translateY: matrixShiftY }],
                    },
                  ]}
                >
                  {GRID_ROWS.map((row) => (
                    <View key={row} style={styles.matrixRow}>
                      {GRID_COLS.map((col) => (
                        <View key={col} style={styles.matrixTile} />
                      ))}
                    </View>
                  ))}
                </Animated.View>

                {/* Upper Reference Amber-Gold Diffraction Flare (Images 7 & 8) */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.amberFlareLayer,
                    {
                      opacity: flareOpacity,
                      transform: [{ translateX: deepSubjectX }, { translateY: deepSubjectY }],
                    },
                  ]}
                >
                  <LinearGradient
                    colors={['transparent', HOLO_AMBER_FLARE, 'rgba(205, 132, 24, 0.08)', 'transparent']}
                    locations={[0, 0.35, 0.58, 1]}
                    start={{ x: 0.1, y: 0.1 }}
                    end={{ x: 0.9, y: 0.9 }}
                    style={StyleSheet.absoluteFill}
                  />
                </Animated.View>

                {/* Volumetric Depth Layer 1: Deep Laser Shadow */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.subjectLayer,
                    {
                      opacity: Animated.multiply(beamOpacity, 0.32),
                      transform: [
                        { translateX: deepSubjectX },
                        { translateY: deepSubjectY },
                        { scale: 1.07 },
                      ],
                    },
                  ]}
                >
                  <Ionicons name={badge.icon as any} size={114} color={HOLO_GREEN_DEEP} />
                </Animated.View>

                {/* Volumetric Depth Layer 2: Luminous Emerald Core */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.subjectLayer,
                    styles.subjectGlow,
                    {
                      opacity: beamOpacity,
                      transform: [{ translateX: midSubjectX }, { translateY: midSubjectY }],
                    },
                  ]}
                >
                  <Ionicons name={badge.icon as any} size={110} color={HOLO_GREEN_MID} />
                </Animated.View>

                {/* Volumetric Depth Layer 3: Sharp Near-Surface Highlight */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.subjectLayer,
                    {
                      opacity: Animated.multiply(beamOpacity, 0.92),
                      transform: [{ translateX: surfaceSubjectX }, { translateY: surfaceSubjectY }],
                    },
                  ]}
                >
                  <Ionicons name={badge.icon as any} size={108} color={HOLO_GREEN_CORE} />
                </Animated.View>

                {/* Window Edge Vignette */}
                <LinearGradient
                  pointerEvents="none"
                  colors={['rgba(4,6,5,0.65)', 'transparent', 'transparent', 'rgba(4,6,5,0.75)']}
                  locations={[0, 0.18, 0.82, 1]}
                  style={StyleSheet.absoluteFill}
                />
              </View>

              {/* Engraved Card Typography */}
              <View style={styles.titleBlock}>
                <Text style={styles.cardTitle}>{badge.title}</Text>
                <Text style={styles.cardDesc} numberOfLines={2}>
                  {badge.description}
                </Text>
              </View>

              {/* Minimal Hairline Footer */}
              <View style={styles.faceFooter}>
                <Text style={styles.footerMeta}>{unlockDateLabel}</Text>
                <Text style={styles.footerBrand}>GHOSTRUN</Text>
              </View>
            </Animated.View>

            {/* BACK FACE */}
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
                <Text style={styles.eyebrowText}>VOLUME HOLOGRAM</Text>
                <Ionicons name="shield-checkmark-outline" size={16} color={HOLO_GREEN_MID} />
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
                  <Text style={[styles.backSpecValue, { color: HOLO_GREEN_CORE }]}>
                    {badge.id.toUpperCase()}
                  </Text>
                </View>
              </View>

              <View style={styles.faceFooter}>
                <Text style={styles.footerMeta}>REFLECTION FILM</Text>
                <Text style={styles.footerBrand}>GHOSTRUN</Text>
              </View>
            </Animated.View>
          </View>
        </Animated.View>

        {/* Hint + Duolingo-Style Circular Share Tray */}
        <View style={styles.bottomArea}>
          <Text style={styles.hintText}>Drag to tilt & shift angle</Text>

          <View style={styles.shareTrayContainer}>
            <Text style={styles.shareSectionLabel}>
              {sharing ? 'PREPARING...' : savedNotice ? 'SAVED' : 'SHARE'}
            </Text>

            <View style={styles.appsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share on WhatsApp"
                disabled={sharing}
                onPress={() => void handleShare()}
                style={({ pressed }) => [styles.appItem, (pressed || sharing) && { opacity: 0.65 }]}
              >
                <View style={[styles.appCircle, { backgroundColor: '#25D366' }]}>
                  <Ionicons name="logo-whatsapp" size={24} color="#FFFFFF" />
                </View>
                <Text style={styles.appLabel}>WhatsApp</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share on X"
                disabled={sharing}
                onPress={() => void handleShare()}
                style={({ pressed }) => [styles.appItem, (pressed || sharing) && { opacity: 0.65 }]}
              >
                <View style={[styles.appCircle, styles.appCircleDark]}>
                  <Ionicons name="logo-twitter" size={20} color="#FFFFFF" />
                </View>
                <Text style={styles.appLabel}>X</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share via Messages"
                disabled={sharing}
                onPress={() => void handleShare()}
                style={({ pressed }) => [styles.appItem, (pressed || sharing) && { opacity: 0.65 }]}
              >
                <View style={[styles.appCircle, { backgroundColor: '#007AFF' }]}>
                  <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
                </View>
                <Text style={styles.appLabel}>Messages</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save Badge Image"
                disabled={sharing}
                onPress={() => void handleSave()}
                style={({ pressed }) => [styles.appItem, (pressed || sharing) && { opacity: 0.65 }]}
              >
                <View style={[styles.appCircle, styles.appCircleDark]}>
                  {sharing ? (
                    <ActivityIndicator size="small" color="#E5E7EB" />
                  ) : (
                    <Ionicons
                      name={savedNotice ? 'checkmark' : 'download-outline'}
                      size={20}
                      color={savedNotice ? HOLO_GREEN_CORE : '#E5E7EB'}
                    />
                  )}
                </View>
                <Text style={styles.appLabel}>{savedNotice ? 'Saved' : 'Save'}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="More share options"
                disabled={sharing}
                onPress={() => void handleShare()}
                style={({ pressed }) => [styles.appItem, (pressed || sharing) && { opacity: 0.65 }]}
              >
                <View style={[styles.appCircle, styles.appCircleDark]}>
                  <Ionicons name="ellipsis-horizontal" size={20} color="#E5E7EB" />
                </View>
                <Text style={styles.appLabel}>More</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 8, 0.92)',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardStage: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.65,
    shadowRadius: 28,
    elevation: 20,
  },
  cardBody: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
    backgroundColor: '#0B0D0F',
  },
  surfaceSheenWrap: {
    position: 'absolute',
    width: CARD_WIDTH * 2.2,
    height: CARD_HEIGHT * 2.2,
    top: -CARD_HEIGHT * 0.6,
    left: -CARD_WIDTH * 0.6,
    zIndex: 10,
  },
  cardFace: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    padding: 18,
    justifyContent: 'space-between',
  },
  cardBackFace: {
    backgroundColor: '#0B0D0F',
  },
  faceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrowText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: 'rgba(229, 231, 235, 0.52)',
  },
  verifiedDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: HOLO_GREEN_MID,
    shadowColor: HOLO_GREEN_CORE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  holoWindow: {
    height: Math.round(CARD_HEIGHT * 0.56),
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(37, 244, 110, 0.16)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#030804',
  },
  matrixLayer: {
    position: 'absolute',
    width: '130%',
    height: '130%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  matrixRow: {
    flexDirection: 'row',
    gap: 10,
  },
  matrixTile: {
    width: 14,
    height: 14,
    borderRadius: 2,
    backgroundColor: 'rgba(16, 201, 82, 0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(37, 244, 110, 0.07)',
  },
  amberFlareLayer: {
    position: 'absolute',
    width: '160%',
    height: '160%',
    top: '-30%',
    left: '-30%',
    transform: [{ rotate: '-18deg' }],
  },
  subjectLayer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectGlow: {
    shadowColor: HOLO_GREEN_CORE,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 22,
  },
  titleBlock: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  cardTitle: {
    fontFamily: 'Archivo-Bold',
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: '#F3F4F6',
    textAlign: 'center',
  },
  cardDesc: {
    fontFamily: 'SegoeUI-Regular',
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(229, 231, 235, 0.58)',
    textAlign: 'center',
  },
  faceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  footerMeta: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(229, 231, 235, 0.45)',
  },
  footerBrand: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: 'rgba(37, 244, 110, 0.72)',
  },
  backSpecList: {
    gap: 14,
    paddingHorizontal: 2,
  },
  backSpecRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.07)',
    paddingBottom: 8,
  },
  backSpecLabel: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: 'rgba(229, 231, 235, 0.46)',
  },
  backSpecValue: {
    fontFamily: 'Archivo-Bold',
    fontSize: 12,
    fontWeight: '700',
    color: '#F3F4F6',
  },
  bottomArea: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 4,
  },
  hintText: {
    fontFamily: 'SegoeUI-Regular',
    fontSize: 12,
    color: 'rgba(229, 231, 235, 0.48)',
  },
  flipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  flipBtnText: {
    fontFamily: 'Archivo-Bold',
    fontSize: 12,
    fontWeight: '700',
    color: '#E5E7EB',
  },
  shareTrayContainer: {
    width: '100%',
    alignItems: 'center',
  },
  shareSectionLabel: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
    color: 'rgba(229, 231, 235, 0.48)',
    marginBottom: 12,
  },
  appsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 4,
  },
  appItem: {
    alignItems: 'center',
    minWidth: 52,
  },
  appCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  appCircleDark: {
    backgroundColor: '#171B22',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  appLabel: {
    fontFamily: 'SegoeUI-SemiBold',
    fontSize: 11,
    fontWeight: '600',
    color: '#E5E7EB',
  },
});
