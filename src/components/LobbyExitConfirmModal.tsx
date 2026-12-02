import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { triggerHaptic } from '../motion/haptics';
import { useDialogModalAnimation } from '../motion';

interface LobbyExitConfirmModalProps {
  visible: boolean;
  isHost: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}

export function LobbyExitConfirmModal({
  visible,
  isHost,
  onConfirm,
  onCancel,
  busy = false,
}: LobbyExitConfirmModalProps) {
  const { mounted, fadeAnim, scaleAnim, handleClose } = useDialogModalAnimation(visible, onCancel);

  const title = isHost ? 'Cancel Game?' : 'Leave Game?';
  const description = isHost
    ? 'As the host, leaving will cancel the game for everyone in this lobby.'
    : 'Are you sure you want to leave this lobby? Your spot will open up.';
  const confirmText = isHost ? 'Cancel Game' : 'Leave Game';
  const cancelText = isHost ? 'Keep Lobby' : 'Stay';

  return (
    <Modal
      transparent
      animationType="none"
      visible={mounted}
      onRequestClose={handleClose}
    >
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(5, 7, 10, 0.82)', opacity: fadeAnim },
          ]}
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <Animated.View
          style={[
            styles.dialogCard,
            { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
          ]}
        >
          {/* Header */}
          <View style={styles.topRow}>
            <Text style={[styles.title, { marginBottom: 0 }]}>{title}</Text>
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

          <Text style={[styles.description, { marginTop: 10 }]}>{description}</Text>

          {/* Actions Stack */}
          <View style={styles.actionsStack}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => {
                triggerHaptic('buttonTap');
                onConfirm();
              }}
              style={[
                styles.confirmBtn,
                { backgroundColor: '#EF4444' },
                busy && { opacity: 0.6 },
              ]}
            >
              <Ionicons name={isHost ? 'trash-outline' : 'log-out-outline'} size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.confirmBtnText}>{confirmText}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                handleClose();
              }}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelBtnText}>{cancelText}</Text>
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
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#161622',
    borderWidth: 1.5,
    borderColor: '#2E2E3E',
    borderRadius: 20,
    padding: 22,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 12,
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
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgeText: {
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
    marginBottom: 22,
  },
  actionsStack: {
    gap: 10,
  },
  confirmBtn: {
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: 'Archivo-Bold',
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  cancelBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#222230',
    borderWidth: 1,
    borderColor: '#343446',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    color: '#E4E4E7',
    fontSize: 13,
    fontFamily: 'Archivo-Bold',
    fontWeight: '800',
    letterSpacing: 0.8,
  },
});
