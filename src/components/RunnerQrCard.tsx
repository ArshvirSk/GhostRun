import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { generateQrBmpDataUrl } from '../lib/qrCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetModalAnimation } from '../motion';

import { supabase } from '../lib/supabase';

type QrResponse = {
  token: string;
  expires_at: string;
  ttl_s: number;
};

export function RunnerQrCard({
  gameId,
  visible,
  onClose,
}: {
  gameId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { mounted, fadeAnim, slideAnim, handleClose } = useSheetModalAnimation(visible, onClose, {
    slideDistance: 420,
  });
  const [token, setToken] = useState<string | null>(null);
  const [qrUri, setQrUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [secondsRemaining, setSecondsRemaining] = useState(20);
  const [errorMsg, setErrorMsg] = useState('');
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const fetchTokenRef = useRef<() => Promise<void>>(async () => {});

  const fetchToken = useCallback(async () => {
    if (!supabase || !gameId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('qr_token', { game_id: gameId });
      if (!mountedRef.current) return;
      if (error) {
        setErrorMsg(error.message);
        setLoading(false);
        return;
      }

      const res = data as QrResponse;
      setToken(res.token);
      setErrorMsg('');

      const uri = generateQrBmpDataUrl(res.token, {
        margin: 1,
        moduleScale: 6,
      });
      if (!mountedRef.current) return;
      setQrUri(uri);
      setLoading(false);

      const expMs = Date.parse(res.expires_at);
      const remainingSec = Math.max(1, Math.round((expMs - Date.now()) / 1000));
      setSecondsRemaining(remainingSec);

      // Schedule next fetch 3 seconds before current token expires
      const refreshInMs = Math.max(2000, (remainingSec - 3) * 1000);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        void fetchTokenRef.current();
      }, refreshInMs);
    } catch (err) {
      if (mountedRef.current) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to generate QR token');
        setLoading(false);
      }
    }
  }, [gameId]);

  useEffect(() => {
    fetchTokenRef.current = fetchToken;
  }, [fetchToken]);

  useEffect(() => {
    mountedRef.current = true;
    if (visible) {
      void fetchTokenRef.current();
    }
    return () => {
      mountedRef.current = false;
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [fetchToken, visible]);

  // Tick down seconds remaining
  useEffect(() => {
    if (!visible || !token) return;
    const interval = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [token, visible]);

  return (
    <Modal
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
      transparent
      visible={mounted}
    >
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(15, 23, 42, 0.72)', opacity: fadeAnim },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.card,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.grabHandle} />
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <MaterialCommunityIcons color="#0F172A" name="qrcode" size={24} />
              <Text style={styles.title}>Runner Tag Code</Text>
            </View>
            <Pressable
              accessibilityLabel="Close QR Code"
              accessibilityRole="button"
              onPress={handleClose}
              style={styles.closeBtn}
            >
              <Ionicons color="#64748B" name="close" size={20} />
            </Pressable>
          </View>

          <Text style={styles.instructions}>Show hunter to confirm tag.</Text>

          <View style={styles.qrContainer}>
            {loading ? (
              <ActivityIndicator color="#1D4ED8" size="large" style={{ marginVertical: 40 }} />
            ) : errorMsg !== '' ? (
              <Text style={styles.errorText}>{errorMsg}</Text>
            ) : qrUri ? (
              <Image
                accessibilityLabel="Rotating Runner QR Code"
                source={{ uri: qrUri }}
                style={styles.qrImage}
              />
            ) : null}
          </View>

          <View style={styles.timerRow}>
            <Ionicons color="#3B82F6" name="sync" size={16} />
            <Text style={styles.timerText}>
              Refreshes in <Text style={styles.bold}>{secondsRemaining}s</Text>
            </Text>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  card: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 10,
    width: '100%',
  },
  grabHandle: {
    alignSelf: 'center',
    backgroundColor: '#CBD5E1',
    borderRadius: 2,
    height: 4,
    marginBottom: 12,
    width: 36,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    width: '100%',
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  title: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 4,
  },
  instructions: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16,
    textAlign: 'center',
  },
  qrContainer: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    padding: 16,
  },
  qrImage: {
    borderRadius: 8,
    height: 220,
    width: 220,
  },
  timerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
  },
  timerText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '500',
  },
  bold: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  errorText: {
    color: '#B91C1C',
    fontSize: 13,
    padding: 20,
    textAlign: 'center',
  },
  doneBtn: {
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 12,
    justifyContent: 'center',
    marginTop: 20,
    minHeight: 46,
    width: '100%',
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
