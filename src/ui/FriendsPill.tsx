import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { triggerHaptic } from '../motion/haptics';

export type FriendsPillSize = 'sm' | 'md';

export interface FriendsPillProps {
  /** Total friend count displayed beside the icon circle. */
  count: number;
  /** Optional incoming friend requests count to highlight the pill border. */
  pendingCount?: number;
  /** Visual size preset matching header icon buttons ('md') or card rows ('sm'). */
  size?: FriendsPillSize;
  /** Optional press handler; omit when nested inside an outer Pressable card. */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Elongated capsule displaying a circular Friends icon on the left
 * beside the friend count inside the outer pill.
 */
export function FriendsPill({
  count,
  pendingCount = 0,
  size = 'md',
  onPress,
  accessibilityLabel,
  style,
}: FriendsPillProps) {
  const { colors, isDark } = useTheme();
  const isSmall = size === 'sm';
  const hasPending = pendingCount > 0;

  const pillStyles: StyleProp<ViewStyle> = [
    styles.pill,
    isSmall ? styles.pillSm : styles.pillMd,
    {
      backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
      borderColor: hasPending ? (colors.accent || '#F59E0B') : colors.border,
    },
    style,
  ];

  const innerContent = (
    <>
      <View
        style={[
          styles.iconCircle,
          isSmall ? styles.iconCircleSm : styles.iconCircleMd,
          {
            backgroundColor: isDark ? colors.surface : colors.background,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0, 0, 0, 0.10)',
          },
        ]}
      >
        <Ionicons
          name="people-outline"
          size={isSmall ? 14 : 17}
          color={colors.primary}
        />
      </View>
      <Text
        style={[
          styles.countText,
          isSmall ? styles.countTextSm : styles.countTextMd,
          { color: colors.text },
        ]}
      >
        {count}
      </Text>
    </>
  );

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel ?? `Friends Hub, ${count} friend${count === 1 ? '' : 's'}`
        }
        onPress={() => {
          triggerHaptic('buttonTap');
          onPress();
        }}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={({ pressed }) => [
          pillStyles,
          pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
        ]}
      >
        {innerContent}
      </Pressable>
    );
  }

  return <View style={pillStyles}>{innerContent}</View>;
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
  },
  pillMd: {
    height: 40,
    paddingLeft: 3,
    paddingRight: 11,
    gap: 7,
  },
  pillSm: {
    height: 32,
    paddingLeft: 3,
    paddingRight: 10,
    gap: 6,
  },
  iconCircle: {
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleMd: {
    width: 32,
    height: 32,
  },
  iconCircleSm: {
    width: 24,
    height: 24,
  },
  countText: {
    fontFamily: 'Archivo-Black',
    fontWeight: '900',
    includeFontPadding: false,
    textAlign: 'center',
  },
  countTextMd: {
    fontSize: 13,
  },
  countTextSm: {
    fontSize: 12,
  },
});
