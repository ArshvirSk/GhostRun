import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
      const rafId = requestAnimationFrame(() => {
        void runProbes();
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [visible, runProbes]);

  const items: ServiceProbeItem[] = [
    {
      id: 'gps-fg',
      title: 'Location',
      subtitle: 'Map & tagging',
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
      title: 'Background GPS',
      subtitle: 'Works while locked',
      icon: 'radio-outline',
      state: bgGranted === null ? 'checking' : bgGranted ? 'ready' : 'warn',
      actionLabel: bgGranted === false ? 'Settings' : undefined,
      onAction: bgGranted === false ? () => void Linking.openSettings() : undefined,
    },
    {
      id: 'camera',
      title: 'Camera',
      subtitle: 'QR & photo rounds',
      icon: 'camera-outline',
      state: cameraPerm?.granted ? 'ready' : 'warn',
      actionLabel: !cameraPerm?.granted ? 'Allow' : undefined,
      onAction: !cameraPerm?.granted ? () => void requestCameraPerm() : undefined,
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle: 'Match alerts',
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

  const getStateColor = (state: ProbeState) => {
    if (state === 'ready') return colors.accent;
    if (state === 'blocked') return colors.danger;
    if (state === 'warn') return colors.warning;
    return colors.textMuted;
  };

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdropDim, { opacity: fadeAnim }]}>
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

          <ScrollView
            style={{ maxHeight: 460, marginTop: spacing.md }}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ gap: 8 }}>
              {items.map((item) => {
                const statusColor = getStateColor(item.state);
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
                    <View style={[styles.iconWrap, { backgroundColor: `${statusColor}18` }]}>
                      <Ionicons name={item.icon} size={18} color={statusColor} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        variant="title"
                        numberOfLines={1}
                        style={{ color: colors.text, fontSize: 14 }}
                      >
                        {item.title}
                      </Text>
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        style={{ color: colors.textMuted, marginTop: 1 }}
                      >
                        {item.subtitle}
                      </Text>
                    </View>
                    {item.actionLabel && item.onAction ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          triggerHaptic('buttonTap');
                          item.onAction?.();
                        }}
                        style={[styles.actionPill, { borderColor: statusColor }]}
                      >
                        <Text variant="label" style={{ color: statusColor, fontSize: 11 }}>
                          {item.actionLabel}
                        </Text>
                      </Pressable>
                    ) : (
                      <Ionicons
                        name={
                          item.state === 'ready'
                            ? 'checkmark-circle'
                            : item.state === 'checking'
                              ? 'ellipsis-horizontal'
                              : 'alert-circle'
                        }
                        size={22}
                        color={statusColor}
                        accessibilityLabel={
                          item.state === 'ready'
                            ? `${item.title} enabled`
                            : item.state === 'checking'
                              ? `Checking ${item.title}`
                              : `${item.title} disabled`
                        }
                      />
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
