import React, { memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Text } from '../ui/Text';
import { triggerHaptic } from '../motion/haptics';
import type { HudWidgetProps } from '../modes/types';

interface HunterTagButtonProps extends HudWidgetProps {
  label?: string;
}

/**
 * Shared Hunter TAG action button with live proximity/cooldown feedback.
 * Used across all Hunter-vs-Runner physical tagging modes.
 */
export const HunterTagButton = memo(function HunterTagButton({
  actions,
  bleArming,
  label = 'TAG',
}: HunterTagButtonProps) {
  const [tagging, setTagging] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const showFeedback = (text: string, ok: boolean) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setFeedback({ text, ok });
    timerRef.current = setTimeout(() => setFeedback(null), 2600);
  };

  const handleTag = async () => {
    if (tagging) return;
    setTagging(true);
    try {
      const res = await actions.attemptTag();
      if (res.ok) {
        triggerHaptic('tagConfirmed');
        showFeedback(res.message || 'TAG CONFIRMED!', true);
      } else {
        triggerHaptic('error');
        const msg =
          bleArming?.crossFloorBlocker && !bleArming.closestPeer
            ? bleArming.reason
            : res.message || 'No runner in range';
        showFeedback(msg, false);
      }
    } finally {
      setTagging(false);
    }
  };

  const showBlePill = Boolean(
    bleArming && (bleArming.armed || bleArming.closestPeer || bleArming.crossFloorBlocker),
  );
  const bleBg = bleArming?.armed ? '#065F46' : bleArming?.crossFloorBlocker ? '#78350F' : '#0F172A';
  const bleBorder = bleArming?.armed
    ? '#10B981'
    : bleArming?.crossFloorBlocker
      ? '#F59E0B'
      : '#38BDF8';

  return (
    <View style={styles.wrapper}>
      {feedback && (
        <View
          style={[
            styles.feedbackPill,
            {
              backgroundColor: feedback.ok ? '#065F46' : '#7F1D1D',
              borderColor: feedback.ok ? '#10B981' : '#EF4444',
            },
          ]}
        >
          <Text variant="label" style={styles.feedbackText}>
            {feedback.text}
          </Text>
        </View>
      )}
      {!feedback && showBlePill && bleArming && (
        <View
          style={[
            styles.feedbackPill,
            {
              backgroundColor: bleBg,
              borderColor: bleBorder,
            },
          ]}
        >
          <Text variant="label" style={styles.feedbackText} numberOfLines={1}>
            {bleArming.badgeText}
          </Text>
        </View>
      )}
      <Pressable
        accessibilityLabel="Attempt tag on nearby runner"
        accessibilityRole="button"
        disabled={tagging}
        onPress={handleTag}
        style={styles.tagButton}
      >
        {tagging ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <>
            <MaterialCommunityIcons color="#FFFFFF" name="hand-back-right" size={20} />
            <Text variant="label" style={styles.tagText}>
              {label}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 4,
  },
  feedbackPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  feedbackText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tagButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
  },
  tagText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 1,
  },
});
