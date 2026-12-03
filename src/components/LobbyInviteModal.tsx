import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  StyleSheet,
  Pressable,
  Share,
  Image,
  ActivityIndicator,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { triggerHaptic } from '../motion/haptics';
import { useSheetModalAnimation } from '../motion';
import { buildInvitePayload, normalizeRoomCode } from '../lib/invite';
import { getCachedQrUri, getOrCreateQrUri, pregenerateQrUri } from '../lib/qrCache';

interface LobbyInviteModalProps {
  visible: boolean;
  code: string;
  modeName?: string;
  modeId?: string;
  playerCount?: number;
  onClose: () => void;
}

export function LobbyInviteModal({
  visible,
  code,
  modeName = 'Classic Chase',
  modeId = 'classic_chase',
  playerCount,
  onClose,
}: LobbyInviteModalProps) {
  const insets = useSafeAreaInsets();
  const { colors, spacing, radii } = useTheme();
  const { mounted, fadeAnim, slideAnim, handleClose } = useSheetModalAnimation(visible, onClose, {
    slideDistance: 460,
  });
  const cleanCode = normalizeRoomCode(code);

  const payload = buildInvitePayload({
    code: cleanCode,
    modeId,
    modeName,
    playerCount,
  });

  // Pre-load or synchronously generate QR code with 0ms delay (no waiting or spinner)
  const [qrUri, setQrUri] = useState<string | null>(() => {
    return cleanCode ? getOrCreateQrUri(payload.webLink) : null;
  });
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (cleanCode && payload.webLink) {
      const uri = getOrCreateQrUri(payload.webLink);
      if (uri) setQrUri(uri);
    }
  }, [cleanCode, payload.webLink]);

  async function handleShare() {
    triggerHaptic('buttonTap');
    try {
      await Share.share({
        title: payload.title,
        message: payload.message,
        url: payload.webLink,
      });
    } catch {
      // User cancelled share or dismissed
    }
  }

  async function handleCopyOrShare(type: 'code' | 'link') {
    triggerHaptic('buttonTap');
    const textToShare = type === 'code' ? cleanCode : payload.webLink;

    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard
    ) {
      try {
        await navigator.clipboard.writeText(textToShare);
        if (type === 'code') {
          setCopiedCode(true);
          setTimeout(() => setCopiedCode(false), 2000);
        } else {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2000);
        }
        return;
      } catch {
        // Fallback to share
      }
    }

    try {
      await Share.share({
        message: textToShare,
        url: type === 'link' ? payload.webLink : undefined,
      });
    } catch {
      // User cancelled
    }
  }

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(0, 0, 0, 0.72)', opacity: fadeAnim },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>
        <Animated.View
          style={{
            width: '100%',
            transform: [{ translateY: slideAnim }],
          }}
        >
          <Card
            variant="elevated"
            style={[
              styles.container,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                borderTopLeftRadius: 24,
                borderTopRightRadius: 24,
                paddingHorizontal: spacing.xl,
                paddingTop: 10,
                paddingBottom: Math.max(insets.bottom, 16) + 12,
              },
            ]}
          >
            <View style={[styles.grabHandle, { backgroundColor: colors.borderDark }]} />
            {/* Header */}
            <View style={styles.header}>
              <Text variant="title" style={{ color: colors.text }}>
                Invite Players
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close invite modal"
                onPress={handleClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          {/* Code Banner */}
          <View
            style={[
              styles.codeBox,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderDark,
                borderRadius: radii.md,
                marginTop: spacing.md,
              },
            ]}
          >
            <View>
              <Text variant="label" style={{ color: colors.textMuted, fontSize: 10 }}>
                ROOM CODE
              </Text>
              <Text variant="display" style={{ color: colors.text, letterSpacing: 4 }}>
                {cleanCode}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share room code"
              onPress={() => void handleCopyOrShare('code')}
              style={[
                styles.copyBtn,
                {
                  backgroundColor: copiedCode ? colors.primary : colors.surfaceElevated,
                  borderColor: colors.borderDark,
                },
              ]}
            >
              <Ionicons
                name={copiedCode ? 'checkmark' : 'share-outline'}
                size={16}
                color={copiedCode ? '#000' : colors.text}
              />
              <Text
                variant="label"
                style={{
                  color: copiedCode ? '#000' : colors.text,
                  marginLeft: 4,
                  fontSize: 11,
                }}
              >
                {copiedCode ? 'COPIED' : 'CODE'}
              </Text>
            </Pressable>
          </View>

          {/* QR Code Container */}
          <View style={[styles.qrContainer, { marginTop: spacing.md }]}>
            {qrUri ? (
              <View style={[styles.qrWrapper, { borderRadius: radii.md }]}>
                <Image source={{ uri: qrUri }} style={styles.qrImage} />
              </View>
            ) : (
              <View style={[styles.qrLoading, { backgroundColor: colors.surfaceElevated, borderRadius: radii.md }]}>
                <ActivityIndicator color={colors.primary} size="large" />
                <Text variant="body" style={{ color: colors.textMuted, marginTop: 8 }}>
                  Generating QR Code…
                </Text>
              </View>
            )}
            <Text variant="body" style={{ color: colors.textMuted, fontSize: 12, marginTop: 8 }}>
              Scan QR to join
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            <Button
              title="Share Full Invite Sheet"
              variant="primary"
              size="lg"
              onPress={() => void handleShare()}
            />
            <Button
              title={copiedLink ? 'Link Copied!' : 'Share Direct Join Link'}
              variant="secondary"
              size="md"
              onPress={() => void handleCopyOrShare('link')}
            />
          </View>
        </Card>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
  },
  container: {
    width: '100%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  grabHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  codeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
  },
  qrContainer: {
    alignItems: 'center',
  },
  qrWrapper: {
    padding: 10,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  qrImage: {
    width: 180,
    height: 180,
  },
  qrLoading: {
    width: 180,
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
