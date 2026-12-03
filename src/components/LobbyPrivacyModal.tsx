import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { triggerHaptic } from '../motion/haptics';
import { useSheetModalAnimation } from '../motion';

interface LobbyPrivacyModalProps {
  visible: boolean;
  shareWithCrew: boolean;
  onSelectOption: (share: boolean) => void;
  onClose: () => void;
}

export function LobbyPrivacyModal({
  visible,
  shareWithCrew,
  onSelectOption,
  onClose,
}: LobbyPrivacyModalProps) {
  const insets = useSafeAreaInsets();
  const { mounted, fadeAnim, slideAnim, handleClose } = useSheetModalAnimation(visible, onClose, {
    slideDistance: 360,
  });

  return (
    <Modal
      transparent
      statusBarTranslucent
      animationType="none"
      visible={mounted}
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(5, 7, 10, 0.72)', opacity: fadeAnim },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.dialogCard,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.grabHandle} />
          {/* Title & Close */}
          <View style={styles.topRow}>
            <Text style={[styles.title, { marginBottom: 0 }]}>Replay Privacy</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={() => {
                triggerHaptic('buttonTap');
                handleClose();
              }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={18} color="#9CA3AF" />
            </Pressable>
          </View>

          <Text style={[styles.description, { marginTop: 4 }]}>
            Show your route in replay?
          </Text>

          {/* Choice Cards */}
          <View style={styles.optionsList}>
            {/* Option: Keep Private (Default) */}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                onSelectOption(false);
              }}
              style={[
                styles.optionCard,
                {
                  backgroundColor: !shareWithCrew ? 'rgba(163, 230, 53, 0.08)' : '#1C1C28',
                  borderColor: !shareWithCrew ? '#A3E635' : '#2A2A38',
                },
              ]}
            >
              <View
                style={[
                  styles.optionIconCircle,
                  { backgroundColor: !shareWithCrew ? 'rgba(163, 230, 53, 0.2)' : '#262634' },
                ]}
              >
                <Ionicons
                  name="eye-off-outline"
                  size={18}
                  color={!shareWithCrew ? '#A3E635' : '#9CA3AF'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, !shareWithCrew && { color: '#A3E635' }]}>
                  Keep Private
                </Text>
                <Text style={styles.optionSubtitle}>
                  Only you see route
                </Text>
              </View>
              <Ionicons
                name={!shareWithCrew ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={!shareWithCrew ? '#A3E635' : '#52525B'}
              />
            </Pressable>

            {/* Option: Share with Crew */}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                onSelectOption(true);
              }}
              style={[
                styles.optionCard,
                {
                  backgroundColor: shareWithCrew ? 'rgba(163, 230, 53, 0.08)' : '#1C1C28',
                  borderColor: shareWithCrew ? '#A3E635' : '#2A2A38',
                },
              ]}
            >
              <View
                style={[
                  styles.optionIconCircle,
                  { backgroundColor: shareWithCrew ? 'rgba(163, 230, 53, 0.2)' : '#262634' },
                ]}
              >
                <Ionicons
                  name="share-social-outline"
                  size={18}
                  color={shareWithCrew ? '#A3E635' : '#9CA3AF'}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionTitle, shareWithCrew && { color: '#A3E635' }]}>
                  Share with Crew
                </Text>
                <Text style={styles.optionSubtitle}>
                  Visible in match replay
                </Text>
              </View>
              <Ionicons
                name={shareWithCrew ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={shareWithCrew ? '#A3E635' : '#52525B'}
              />
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
  },
  dialogCard: {
    width: '100%',
    backgroundColor: '#161622',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#2E2E3E',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 10,
  },
  grabHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#3F3F46',
    alignSelf: 'center',
    marginBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(163, 230, 53, 0.15)',
    borderColor: '#A3E635',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    color: '#A3E635',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1F1F2C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 20,
    fontFamily: 'Archivo-Bold',
    fontWeight: '900',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  description: {
    color: '#9CA3AF',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 18,
  },
  optionsList: {
    gap: 10,
    marginBottom: 18,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  optionIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: 'Archivo-Bold',
    fontWeight: '800',
  },
  optionSubtitle: {
    color: '#71717A',
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
  defaultPill: {
    backgroundColor: 'rgba(163, 230, 53, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  defaultPillText: {
    color: '#A3E635',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#4B5563',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    borderColor: '#A3E635',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#A3E635',
  },
  closeBottomBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: '#222230',
    borderWidth: 1,
    borderColor: '#343446',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBottomBtnText: {
    color: '#E4E4E7',
    fontSize: 13,
    fontFamily: 'Archivo-Bold',
    fontWeight: '800',
    letterSpacing: 1,
  },
});
