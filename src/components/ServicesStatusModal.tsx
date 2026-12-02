import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { triggerHaptic } from '../motion/haptics';
import { useSheetModalAnimation } from '../motion';

export interface ServicesStatusModalProps {
  visible: boolean;
  onClose: () => void;
}

type ProbeState = 'checking' | 'ready' | 'warn' | 'blocked';

interface ServiceProbeItem {
  id: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  state: ProbeState;
  actionLabel?: string;
  onAction?: () => void;
}

export function ServicesStatusModal({ visible, onClose }: ServicesStatusModalProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [cameraPerm, requestCameraPerm] = useCameraPermissions();
  const [probing, setProbing] = useState(false);
  const [fgGranted, setFgGranted] = useState<boolean | null>(null);
  const [bgGranted, setBgGranted] = useState<boolean | null>(null);
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const { mounted, fadeAnim, slideAnim, handleClose } = useSheetModalAnimation(visible, onClose, {
    slideDistance: 380,
  });

  const runProbes = useCallback(async () => {
    setProbing(true);
    try {
      const [fg, bg, notif] = await Promise.all([
        Location.getForegroundPermissionsAsync().catch(() => ({ granted: false })),
        Location.getBackgroundPermissionsAsync().catch(() => ({ granted: false })),
        Notifications.getPermissionsAsync().catch(() => ({ granted: false })),
      ]);

      setFgGranted(Boolean(fg.granted));
      setBgGranted(Boolean(bg.granted));
      setNotifGranted(Boolean(notif.granted));
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      void runProbes();
    }
  }, [visible, runProbes]);

  const items: ServiceProbeItem[] = [
    {
      id: 'gps-fg',
      title: 'Location Access',
      subtitle:
        fgGranted === null
          ? 'Checking location permission...'
          : fgGranted
            ? 'Allowed — required for the map and tagging.'
            : 'Needed to show the map and join games.',
      icon: 'navigate-outline',
      state: fgGranted === null ? 'checking' : fgGranted ? 'ready' : 'blocked',
      actionLabel: fgGranted === false ? 'Allow' : undefined,
      onAction:
        fgGranted === false
          ? () => {
              void Location.requestForegroundPermissionsAsync().then(() => runProbes());
            }
          : undefined,
    },
    {
      id: 'gps-bg',
      title: 'Always-On Location',
      subtitle:
        bgGranted === null
          ? 'Checking background access...'
          : bgGranted
            ? 'Allowed — keeps tracking accurate in your pocket.'
            : 'Optional — lets tracking continue when screen is off.',
      icon: 'radio-outline',
      state: bgGranted === null ? 'checking' : bgGranted ? 'ready' : 'warn',
      actionLabel: bgGranted === false ? 'Settings' : undefined,
      onAction: bgGranted === false ? () => void Linking.openSettings() : undefined,
    },
    {
      id: 'camera',
      title: 'Camera',
      subtitle: cameraPerm?.granted
        ? 'Allowed — ready for QR scans and photo rounds.'
        : 'Optional — needed for QR invites or Pinpoint.',
      icon: 'camera-outline',
      state: cameraPerm?.granted ? 'ready' : 'warn',
      actionLabel: !cameraPerm?.granted ? 'Allow' : undefined,
      onAction: !cameraPerm?.granted ? () => void requestCameraPerm() : undefined,
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle:
        notifGranted === null
          ? 'Checking notification access...'
          : notifGranted
            ? 'Allowed — game start and safety alerts active.'
            : 'Recommended so you never miss game alerts.',
      icon: 'notifications-outline',
      state: notifGranted === null ? 'checking' : notifGranted ? 'ready' : 'warn',
      actionLabel: notifGranted === false ? 'Allow' : undefined,
      onAction:
        notifGranted === false
          ? () => {
              void Notifications.requestPermissionsAsync().then(() => runProbes());
            }
          : undefined,
    },
  ];

  const getBadgeStyle = (state: ProbeState) => {
    if (state === 'ready') return { color: colors.accent, label: 'READY' };
    if (state === 'blocked') return { color: colors.danger, label: 'NEEDED' };
    if (state === 'warn') return { color: colors.warning, label: 'OPTIONAL' };
    return { color: colors.textMuted, label: 'CHECK' };
  };

  return (
    <Modal transparent visible={mounted} animationType="none" statusBarTranslucent onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.backdropDim,
            { opacity: fadeAnim },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderDark,
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.sm,
              paddingBottom: Math.max(insets.bottom, 16) + spacing.md,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={[styles.grabHandle, { backgroundColor: colors.borderDark }]} />

          <View style={styles.headerRow}>
            <Text variant="title" style={{ color: colors.text, fontSize: 18, flex: 1 }}>
              Permissions
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Permissions"
              onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Ionicons name="close" size={18} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 460, marginTop: spacing.md }} showsVerticalScrollIndicator={false}>
            <View style={{ gap: 10 }}>
              {items.map((item) => {
                const badge = getBadgeStyle(item.state);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: colors.borderDark,
                      },
                    ]}
                  >
                    <View style={[styles.iconWrap, { backgroundColor: `${badge.color}18` }]}>
                      <Ionicons name={item.icon} size={18} color={badge.color} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.itemTitleRow}>
                        <Text
                          variant="title"
                          numberOfLines={2}
                          style={{ color: colors.text, fontSize: 13, flex: 1, flexShrink: 1 }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          variant="label"
                          numberOfLines={1}
                          style={{
                            color: badge.color,
                            fontSize: 9.5,
                            letterSpacing: 0.4,
                            flexShrink: 0,
                          }}
                        >
                          {badge.label}
                        </Text>
                      </View>
                      <Text variant="caption" style={{ color: colors.textMuted, marginTop: 2 }}>
                        {item.subtitle}
                      </Text>
                    </View>
                    {item.actionLabel && item.onAction && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          triggerHaptic('buttonTap');
                          item.onAction?.();
                        }}
                        style={[styles.actionPill, { borderColor: badge.color }]}
                      >
                        <Text variant="label" style={{ color: badge.color, fontSize: 10 }}>
                          {item.actionLabel}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.footerRow}>
            <Button
              title="Re-Check"
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              loading={probing}
              onPress={() => {
                triggerHaptic('buttonTap');
                void runProbes();
              }}
            />
            <Button
              title="Settings"
              variant="primary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => {
                triggerHaptic('buttonTap');
                void Linking.openSettings();
              }}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropDim: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    width: '100%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  grabHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  actionPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
});
