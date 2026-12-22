import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  Pressable,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system/legacy';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlayer,
} from 'expo-audio';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from '../ui/Text';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { triggerHaptic } from '../motion/haptics';
import { useSheetModalAnimation } from '../motion';
import { supabase } from '../lib/supabase';
import {
  RADIO_QUICK_CHIPS,
  sanitizeRadioMessage,
  checkRadioRateLimit,
  filterBlockedMessages,
  TeamMessage,
  MAX_RADIO_MESSAGE_LENGTH,
  MAX_VOICE_CLIP_SECONDS,
  DEFAULT_VOICE_WAVEFORM,
  normalizeVoiceWaveform,
  validateVoicePayload,
  formatVoiceDuration,
  getNowMs,
} from '../lib/teamRadio';

interface TeamRadioSheetProps {
  visible: boolean;
  gameId: string;
  myTeam: 'runner' | 'hunter' | string;
  myUserId?: string;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}

export function TeamRadioSheet({
  visible,
  gameId,
  myTeam,
  myUserId,
  onClose,
  onUnreadChange,
}: TeamRadioSheetProps) {
  const { colors, spacing, radii } = useTheme();
  const { mounted, fadeAnim, slideAnim, handleClose } = useSheetModalAnimation(visible, onClose, {
    slideDistance: 500,
  });
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<Set<string>>(new Set());
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [selectedMessage, setSelectedMessage] = useState<TeamMessage | null>(null);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [reportReason, setReportReason] = useState('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);

  const sendHistoryRef = useRef<number[]>([]);
  const scrollViewRef = useRef<any>(null);
  const recordStartedAtRef = useRef<number>(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activePlayerRef = useRef<AudioPlayer | null>(null);

  const audioRecorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (activePlayerRef.current) {
        try {
          activePlayerRef.current.pause();
          activePlayerRef.current.remove();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Load blocked users
  useEffect(() => {
    if (!supabase || !myUserId) return;
    void supabase
      .from('blocks')
      .select('blocked_user_id')
      .eq('user_id', myUserId)
      .then(({ data }) => {
        if (data) {
          setBlockedUsers(new Set(data.map((r: any) => r.blocked_user_id)));
        }
      });
  }, [myUserId]);

  // Load existing messages & subscribe to realtime
  useEffect(() => {
    if (!supabase || !gameId) return;

    void supabase
      .from('team_messages')
      .select('*')
      .eq('game_id', gameId)
      .eq('team', myTeam)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (!error && data) {
          setMessages(data as TeamMessage[]);
        }
      });

    const channel = supabase
      .channel(`radio_${gameId}_${myTeam}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'team_messages',
          filter: `game_id=eq.${gameId}`,
        },
        (payload: { new: TeamMessage }) => {
          if (payload.new && payload.new.team === myTeam) {
            setMessages((prev) => [...prev, payload.new]);
            if (!visible && onUnreadChange) {
              onUnreadChange(1);
            }
          }
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [gameId, myTeam, visible, onUnreadChange]);

  const visibleMessages = filterBlockedMessages(messages, blockedUsers);

  async function handleSend(kind: 'text' | 'chip', body: string) {
    if (!supabase || sending) return;
    setStatusError('');

    const rateCheck = checkRadioRateLimit(sendHistoryRef.current);
    if (!rateCheck.allowed) {
      triggerHaptic('error');
      setStatusError(`Cooldown active: wait ${Math.ceil(rateCheck.waitMs / 1000)}s`);
      return;
    }

    const { cleanText, isValid, error } = sanitizeRadioMessage(body);
    if (!isValid) {
      triggerHaptic('error');
      setStatusError(error || 'Invalid message');
      return;
    }

    setSending(true);
    triggerHaptic('buttonTap');

    try {
      const { data, error: rpcErr } = await supabase.rpc('send_team_message', {
        p_game_id: gameId,
        p_kind: kind,
        p_body: cleanText,
      });

      if (rpcErr) {
        setStatusError(rpcErr.message);
        triggerHaptic('error');
      } else {
        const sentAt = new Date().getTime();
        sendHistoryRef.current.push(sentAt);
        if (kind === 'text') setInputText('');
        if (data) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data as TeamMessage];
          });
        }
      }
    } catch (e: any) {
      setStatusError(e.message || 'Failed to dispatch radio transmission');
    } finally {
      setSending(false);
    }
  }

  async function handleStartPtt() {
    if (sending || isRecording) return;
    setStatusError('');

    const rateCheck = checkRadioRateLimit(sendHistoryRef.current);
    if (!rateCheck.allowed) {
      triggerHaptic('error');
      setStatusError(`Cooldown active: wait ${Math.ceil(rateCheck.waitMs / 1000)}s`);
      return;
    }

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setStatusError('Microphone permission required for Push-to-Talk voice notes.');
        triggerHaptic('error');
        return;
      }

      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      recordStartedAtRef.current = getNowMs();
      setRecordingSec(1);
      setIsRecording(true);
      triggerHaptic('buttonTap');

      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      recordTimerRef.current = setInterval(() => {
        const elapsed = Math.max(1, Math.round((getNowMs() - recordStartedAtRef.current) / 1000));
        setRecordingSec(elapsed);
        if (elapsed >= MAX_VOICE_CLIP_SECONDS) {
          void handleStopAndSendPtt();
        }
      }, 250);
    } catch (err: any) {
      setIsRecording(false);
      setStatusError(err?.message || 'Microphone unavailable on this build.');
      triggerHaptic('error');
    }
  }

  async function handleStopAndSendPtt() {
    if (!isRecording) return;
    setIsRecording(false);
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }

    const durationSec = (getNowMs() - recordStartedAtRef.current) / 1000;
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      return;
    }

    const uri = audioRecorder.uri;
    if (!uri || !supabase || !myUserId) return;
    if (durationSec < 0.4) {
      setStatusError('Hold Push-to-Talk for at least 0.5s.');
      return;
    }

    setSending(true);
    try {
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) {
        setStatusError('Recorded voice clip missing.');
        return;
      }

      const ext = uri.split('.').pop()?.toLowerCase() || 'm4a';
      const contentType = ext === '3gp' ? 'audio/3gpp' : 'audio/mp4';
      const storagePath = `${myUserId}/${gameId}/${getNowMs()}.${ext}`;
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

      const { error: uploadErr } = await supabase.storage
        .from('radio-voice')
        .upload(storagePath, bytes, { contentType, upsert: false });

      if (uploadErr) {
        setStatusError(uploadErr.message);
        triggerHaptic('error');
        return;
      }

      const { data: pub } = supabase.storage.from('radio-voice').getPublicUrl(storagePath);
      const check = validateVoicePayload(pub.publicUrl, durationSec);
      if (!check.ok) {
        setStatusError(check.error || 'Voice note invalid.');
        return;
      }

      const waveform = normalizeVoiceWaveform(
        Array.from(
          { length: 10 },
          (_, idx) => 0.35 + ((idx * 19 + Math.round(durationSec * 7)) % 6) * 0.11,
        ),
      );

      const { data, error: rpcErr } = await supabase.rpc('send_team_message', {
        p_game_id: gameId,
        p_kind: 'voice',
        p_body: `Voice note (${check.durationS}s)`,
        p_audio_url: pub.publicUrl,
        p_audio_duration_s: check.durationS,
        p_waveform: waveform,
      });

      if (rpcErr) {
        setStatusError(rpcErr.message);
        triggerHaptic('error');
      } else {
        sendHistoryRef.current.push(getNowMs());
        triggerHaptic('tagConfirmed');
        if (data) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data as TeamMessage];
          });
        }
      }
    } catch (e: any) {
      setStatusError(e?.message || 'Failed to upload voice clip.');
      triggerHaptic('error');
    } finally {
      setSending(false);
      setRecordingSec(0);
    }
  }

  function handleTogglePlayVoice(msg: TeamMessage) {
    if (!msg.audio_url) return;
    triggerHaptic('buttonTap');
    if (playingMsgId === msg.id && activePlayerRef.current) {
      activePlayerRef.current.pause();
      setPlayingMsgId(null);
      return;
    }
    try {
      if (activePlayerRef.current) {
        activePlayerRef.current.pause();
        activePlayerRef.current.remove();
      }
      const player = createAudioPlayer({ uri: msg.audio_url });
      activePlayerRef.current = player;
      setPlayingMsgId(msg.id);
      player.play();
      setTimeout(
        () => {
          setPlayingMsgId((curr) => (curr === msg.id ? null : curr));
        },
        ((msg.audio_duration_s || 4) + 0.5) * 1000,
      );
    } catch {
      setPlayingMsgId(null);
    }
  }

  async function handleBlockUser(targetUserId: string) {
    if (!supabase) return;
    triggerHaptic('error');
    try {
      await supabase.rpc('block_user', { p_target_user_id: targetUserId });
      setBlockedUsers((prev) => new Set([...prev, targetUserId]));
      setSelectedMessage(null);
      Alert.alert('Player Blocked', 'Messages from this user are now hidden.');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  }

  async function handleSubmitReport() {
    if (!supabase || !selectedMessage) return;
    triggerHaptic('buttonTap');
    try {
      await supabase.rpc('report_player', {
        p_reported_user_id: selectedMessage.sender_user_id,
        p_game_id: gameId,
        p_message_id: selectedMessage.id,
        p_reason: reportReason,
        p_details: reportDetails,
      });
      setReportModalVisible(false);
      setSelectedMessage(null);
      setReportDetails('');
      Alert.alert(
        'Report Submitted',
        'Thank you for reporting. Our moderation system will review this promptly.',
      );
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  }

  const insets = useSafeAreaInsets();
  const teamColor = myTeam === 'hunter' ? colors.danger : colors.primary;

  return (
    <Modal
      visible={mounted}
      animationType="none"
      transparent
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        {/* Smooth Fading Backdrop */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: 'rgba(0,0,0,0.65)', opacity: fadeAnim },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View style={{ transform: [{ translateY: slideAnim }] }}>
          <Card
            variant="elevated"
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                borderTopLeftRadius: radii.card,
                borderTopRightRadius: radii.card,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.titleWrap}>
                <View style={[styles.signalDot, { backgroundColor: teamColor }]} />
                <View>
                  <Text variant="label" style={{ color: teamColor, letterSpacing: 1.5 }}>
                    {myTeam.toUpperCase()} TEAM CHAT
                  </Text>
                  <Text variant="caption" style={{ color: colors.textMuted }}>
                    Teammates only
                  </Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close Radio"
                onPress={() => {
                  triggerHaptic('buttonTap');
                  handleClose();
                }}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
              >
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            {/* Messages Scroll View */}
            <ScrollView
              ref={scrollViewRef}
              style={styles.messageList}
              contentContainerStyle={{ padding: spacing.md, gap: spacing.sm }}
              onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
            >
              {visibleMessages.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Ionicons name="radio-outline" size={36} color={colors.textMuted} />
                  <Text variant="body" style={{ color: colors.textMuted, marginTop: 8 }}>
                    No messages yet. Tap a quick callout below to start.
                  </Text>
                </View>
              ) : (
                visibleMessages.map((msg) => {
                  const isMe = msg.sender_user_id === myUserId;
                  const isChip = msg.kind === 'chip';
                  const isVoice = msg.kind === 'voice';
                  const wave = normalizeVoiceWaveform(msg.waveform || DEFAULT_VOICE_WAVEFORM);
                  const isPlayingThis = playingMsgId === msg.id;

                  return (
                    <Pressable
                      key={msg.id}
                      onLongPress={() => {
                        if (!isMe) setSelectedMessage(msg);
                      }}
                      style={[
                        styles.msgBubble,
                        isMe ? styles.myMsgBubble : styles.theirMsgBubble,
                        {
                          backgroundColor: colors.surfaceElevated,
                          borderColor: isChip || isVoice ? teamColor : colors.borderDark,
                        },
                      ]}
                    >
                      {!isMe && (
                        <Text
                          variant="label"
                          style={{ color: teamColor, fontSize: 10, marginBottom: 2 }}
                        >
                          {msg.sender_name}
                        </Text>
                      )}
                      {isVoice ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Play voice message"
                          onPress={() => handleTogglePlayVoice(msg)}
                          style={styles.voiceRow}
                        >
                          <View
                            style={[
                              styles.voicePlayBtn,
                              { backgroundColor: `${teamColor}25`, borderColor: teamColor },
                            ]}
                          >
                            <Ionicons
                              name={isPlayingThis ? 'pause' : 'play'}
                              size={14}
                              color={teamColor}
                            />
                          </View>
                          <View style={styles.voiceBars}>
                            {wave.map((bar, idx) => (
                              <View
                                key={idx}
                                style={[
                                  styles.voiceBar,
                                  {
                                    height: Math.round(6 + bar * 18),
                                    backgroundColor: isPlayingThis ? teamColor : colors.textMuted,
                                  },
                                ]}
                              />
                            ))}
                          </View>
                          <Text variant="mono" style={{ color: colors.textMuted, fontSize: 11 }}>
                            {formatVoiceDuration(msg.audio_duration_s)}
                          </Text>
                        </Pressable>
                      ) : (
                        <Text
                          variant="body"
                          style={{
                            color: colors.text,
                            fontWeight: isChip ? '700' : '400',
                          }}
                        >
                          {msg.body}
                        </Text>
                      )}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            {/* Quick Chips Row */}
            <View style={styles.chipsRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md }}
              >
                {RADIO_QUICK_CHIPS.map((chip) => (
                  <Pressable
                    key={chip.id}
                    disabled={sending}
                    onPress={() => void handleSend('chip', chip.label)}
                    style={[
                      styles.chipBtn,
                      {
                        backgroundColor: colors.surfaceElevated,
                        borderColor: chip.intent === 'danger' ? colors.danger : colors.borderDark,
                      },
                    ]}
                  >
                    <Text
                      variant="label"
                      style={{
                        color: chip.intent === 'danger' ? colors.danger : colors.text,
                        fontSize: 11,
                      }}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>

            {/* Status / Error */}
            {statusError !== '' && (
              <Text
                variant="caption"
                style={{ color: colors.danger, textAlign: 'center', marginVertical: 4 }}
              >
                {statusError}
              </Text>
            )}

            {/* Text + Push-to-Talk Input Row */}
            <View
              style={[
                styles.inputRow,
                { borderColor: colors.borderDark, paddingBottom: Math.max(insets.bottom, 12) },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hold to record Push-to-Talk voice clip"
                disabled={sending}
                onPressIn={() => void handleStartPtt()}
                onPressOut={() => void handleStopAndSendPtt()}
                style={[
                  styles.pttBtn,
                  {
                    backgroundColor: isRecording ? colors.danger : colors.surfaceElevated,
                    borderColor: isRecording ? colors.danger : teamColor,
                  },
                ]}
              >
                <Ionicons
                  name={isRecording ? 'mic' : 'mic-outline'}
                  size={18}
                  color={isRecording ? '#FFFFFF' : teamColor}
                />
                {isRecording && (
                  <Text
                    variant="mono"
                    style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}
                  >
                    {recordingSec}s
                  </Text>
                )}
              </Pressable>
              <TextInput
                style={[
                  styles.input,
                  { color: colors.text, backgroundColor: colors.surfaceElevated },
                ]}
                placeholder={isRecording ? 'Recording Push-to-Talk…' : 'Type transmission…'}
                placeholderTextColor={colors.textMuted}
                value={inputText}
                onChangeText={setInputText}
                maxLength={MAX_RADIO_MESSAGE_LENGTH}
                returnKeyType="send"
                onSubmitEditing={() => {
                  if (inputText.trim()) void handleSend('text', inputText);
                }}
              />
              <Button
                title="Send"
                size="sm"
                variant="primary"
                disabled={!inputText.trim() || sending}
                loading={sending}
                onPress={() => void handleSend('text', inputText)}
              />
            </View>
          </Card>
        </Animated.View>
      </KeyboardAvoidingView>

      {/* Message Moderation Action Sheet (Inline Overlay to avoid nested Modal issues) */}
      {selectedMessage && !reportModalVisible && (
        <View style={[StyleSheet.absoluteFill, styles.modOverlay]}>
          <Card
            variant="elevated"
            style={[
              styles.modCard,
              { backgroundColor: colors.surface, borderColor: colors.borderDark },
            ]}
          >
            <Text variant="title" style={{ color: colors.text, marginBottom: spacing.xs }}>
              Message Actions
            </Text>
            <Text variant="body" style={{ color: colors.textMuted, marginBottom: spacing.md }}>
              From {selectedMessage.sender_name}
            </Text>

            <View style={{ gap: spacing.sm }}>
              <Button
                title="Report Player"
                variant="secondary"
                onPress={() => setReportModalVisible(true)}
              />
              <Button
                title="Block Player"
                variant="danger"
                onPress={() => void handleBlockUser(selectedMessage.sender_user_id)}
              />
              <Button title="Cancel" variant="secondary" onPress={() => setSelectedMessage(null)} />
            </View>
          </Card>
        </View>
      )}

      {/* Report Modal (Inline Overlay inside TeamRadioSheet Modal) */}
      {reportModalVisible && (
        <View style={[StyleSheet.absoluteFill, styles.modOverlay]}>
          <Card
            variant="elevated"
            style={[
              styles.modCard,
              { backgroundColor: colors.surface, borderColor: colors.borderDark },
            ]}
          >
            <Text variant="title" style={{ color: colors.text, marginBottom: spacing.xs }}>
              Report Player
            </Text>
            <Text variant="body" style={{ color: colors.textMuted, marginBottom: spacing.md }}>
              Select a reason for reporting this message:
            </Text>

            <View style={styles.reasonRow}>
              {[
                { key: 'harassment', label: 'HARASSMENT' },
                { key: 'spam', label: 'SPAM' },
                { key: 'hate_speech', label: 'HATE SPEECH' },
                { key: 'other', label: 'OTHER' },
              ].map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => setReportReason(item.key)}
                  style={[
                    styles.reasonChip,
                    {
                      backgroundColor:
                        reportReason === item.key ? colors.primary : colors.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    variant="label"
                    style={{
                      color: reportReason === item.key ? '#000' : colors.text,
                      fontSize: 11,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={[
                styles.detailsInput,
                {
                  color: colors.text,
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderDark,
                },
              ]}
              placeholder="Optional details…"
              placeholderTextColor={colors.textMuted}
              value={reportDetails}
              onChangeText={setReportDetails}
              multiline
              maxLength={300}
            />

            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
              <Button
                title="Submit"
                variant="primary"
                style={{ flex: 1 }}
                onPress={() => void handleSubmitReport()}
              />
              <Button
                title="Cancel"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => setReportModalVisible(false)}
              />
            </View>
          </Card>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '80%',
    minHeight: '50%',
    borderWidth: 1,
    borderBottomWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#374151',
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  signalDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageList: {
    flex: 1,
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  msgBubble: {
    maxWidth: '85%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  myMsgBubble: {
    alignSelf: 'flex-end',
  },
  theirMsgBubble: {
    alignSelf: 'flex-start',
  },
  chipsRow: {
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#374151',
  },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    height: 40,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  pttBtn: {
    height: 40,
    minWidth: 42,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 180,
    paddingVertical: 2,
  },
  voicePlayBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceBars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
  },
  voiceBar: {
    flex: 1,
    borderRadius: 2,
  },
  modOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modCard: {
    width: '100%',
    maxWidth: 360,
    padding: 20,
    borderWidth: 1,
    borderRadius: 16,
  },
  reasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  detailsInput: {
    height: 60,
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    fontSize: 13,
  },
});
