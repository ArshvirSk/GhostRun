import React, { memo } from 'react';
import {
  LayoutAnimation,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../ui/Text';
import { useTheme } from '../theme/ThemeProvider';
import { colors } from '../theme/tokens';
import type { RoundState } from './types';
import {
  selectNextPingIn,
  selectRunnersRemaining,
  selectTimerLabel,
  selectTimerValue,
} from './selectors';

export function formatClock(totalSeconds: number) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

interface HudFrameProps {
  state: RoundState;
  serverNow: number;
  isCompact: boolean;
  onToggleCompact: () => void;
  muted: boolean;
  onToggleMute: () => void;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  extraChips?: React.ReactNode;
}

export const HudFrame = memo(function HudFrame({
  state,
  serverNow,
  isCompact,
  onToggleCompact,
  muted,
  onToggleMute,
  sfxMuted,
  onToggleSfx,
  extraChips,
}: HudFrameProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const timerValue = selectTimerValue(state, serverNow);
  const timerLabel = selectTimerLabel(state);
  const nextPingIn = selectNextPingIn(state, serverNow);
  const runnersRemaining = selectRunnersRemaining(state);

  const phase = state.game.status;
  const isLive = phase === 'live';
  const modeId = state.game.mode_id || state.game.mode;
  const isPinpoint = modeId === 'pinpoint';
  const pp = (state as any).pinpoint || (state as any).game?.pinpoint;

  const accent =
    state.my_team === 'runner'
      ? tokens.colors.accent
      : state.my_team === 'hunter'
        ? tokens.colors.danger
        : tokens.colors.primary;

  const formattedStatus =
    state.game.status === 'head_start'
      ? 'HEAD START'
      : state.game.status.replace(/_/g, ' ').toUpperCase();
  const formattedTeam = state.my_team.replace(/_/g, ' ').toUpperCase();
  const eyebrow = `${formattedStatus} · ${formattedTeam}`;

  return (
    <Pressable
      accessibilityLabel={isCompact ? 'Expand round details' : 'Minimize round details'}
      accessibilityRole="button"
      onPress={() => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        onToggleCompact();
      }}
      style={[
        styles.hud,
        {
          backgroundColor: tokens.colors.surface,
          borderColor: tokens.colors.border,
          borderRadius: tokens.radii.card,
        },
        isCompact && styles.hudCompact,
      ]}
    >
      {isCompact ? (
        <View style={styles.compactRow}>
          <View style={styles.compactLeft}>
            <View style={[styles.statusDot, { backgroundColor: accent }]} />
            <Text numberOfLines={1} variant="mono" style={styles.compactEyebrow}>
              {eyebrow}
            </Text>
            {timerValue !== null && phase !== 'ended' && phase !== 'cancelled' && (
              <Text variant="numeric" style={[styles.compactTimer, { color: tokens.colors.text }]}>
                {formatClock(timerValue)}
              </Text>
            )}
          </View>

          <View style={styles.compactRight}>
            {isPinpoint ? (
              <View style={[styles.chip, { backgroundColor: tokens.colors.surfaceAlt }]}>
                <Text variant="label" style={styles.chipLabel}>
                  RD
                </Text>
                <Text variant="numeric" style={styles.chipValue}>
                  {pp ? `${pp.current_round ?? 1}/${pp.total_rounds ?? 3}` : '--'}
                </Text>
              </View>
            ) : (
              <>
                {isLive && nextPingIn !== null && (
                  <View style={[styles.chip, { backgroundColor: tokens.colors.surfaceAlt }]}>
                    <Text variant="label" style={styles.chipLabel}>
                      PING
                    </Text>
                    <Text variant="numeric" style={styles.chipValue}>
                      {formatClock(nextPingIn)}
                    </Text>
                  </View>
                )}
                {isLive && (
                  <View style={[styles.chip, { backgroundColor: tokens.colors.surfaceAlt }]}>
                    <Text variant="label" style={styles.chipLabel}>
                      RUN
                    </Text>
                    <Text variant="numeric" style={styles.chipValue}>
                      {runnersRemaining}
                    </Text>
                  </View>
                )}
              </>
            )}

            <Pressable
              accessibilityLabel={muted ? 'Unmute alerts' : 'Mute alerts'}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onToggleMute}
              style={styles.iconButton}
            >
              <Ionicons
                color={muted ? tokens.colors.textMuted : tokens.colors.primary}
                name={muted ? 'notifications-off' : 'notifications'}
                size={16}
              />
            </Pressable>
            <Text variant="label" style={{ color: tokens.colors.textMuted }}>
              ▾
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.expandedContent}>
          <View style={styles.expandedHeaderRow}>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              numberOfLines={1}
              variant="mono"
              style={[styles.expandedEyebrow, { color: accent }]}
            >
              {eyebrow} · {state.game.code}
            </Text>
            <View style={styles.headerControls}>
              <Pressable
                accessibilityLabel={sfxMuted ? 'Unmute SFX' : 'Mute SFX'}
                accessibilityRole="button"
                onPress={onToggleSfx}
                style={[styles.togglePill, { backgroundColor: tokens.colors.surfaceAlt }]}
              >
                <Ionicons
                  color={sfxMuted ? tokens.colors.textMuted : tokens.colors.primary}
                  name={sfxMuted ? 'volume-mute' : 'volume-high'}
                  size={13}
                />
                <Text variant="label" style={styles.toggleText}>
                  {sfxMuted ? 'SFX Off' : 'SFX On'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityLabel={muted ? 'Unmute alerts' : 'Mute alerts'}
                accessibilityRole="button"
                onPress={onToggleMute}
                style={[styles.togglePill, { backgroundColor: tokens.colors.surfaceAlt }]}
              >
                <Ionicons
                  color={muted ? tokens.colors.textMuted : tokens.colors.primary}
                  name={muted ? 'notifications-off' : 'notifications'}
                  size={13}
                />
                <Text variant="label" style={styles.toggleText}>
                  {muted ? 'Muted' : 'Alerts'}
                </Text>
              </Pressable>
              <Text variant="label" style={{ color: tokens.colors.textMuted }}>
                ▴
              </Text>
            </View>
          </View>

          <View style={styles.statsGrid}>
            {timerValue !== null && phase !== 'ended' && phase !== 'cancelled' && (
              <View style={styles.statBox}>
                <Text variant="label" style={{ color: tokens.colors.textMuted, fontSize: 10 }}>
                  {isPinpoint ? 'MATCH TIME' : timerLabel}
                </Text>
                <Text variant="display" style={{ color: tokens.colors.text, fontSize: 24, lineHeight: 28 }}>
                  {formatClock(timerValue)}
                </Text>
              </View>
            )}

            {isPinpoint ? (
              <>
                <View style={styles.statBox}>
                  <Text variant="label" style={{ color: tokens.colors.textMuted, fontSize: 10 }}>
                    ROUND CLOCK
                  </Text>
                  <Text variant="title" style={{ color: tokens.colors.primary }}>
                    {!pp
                      ? '--:--'
                      : pp.phase_mode === 'scouting'
                        ? 'SCOUT'
                        : formatClock(pp.round_remaining_s ?? 0)}
                  </Text>
                </View>
                <View style={styles.statBox}>
                  <Text variant="label" style={{ color: tokens.colors.textMuted, fontSize: 10 }}>
                    BANKED
                  </Text>
                  <Text variant="title" style={{ color: tokens.colors.accent }}>
                    {pp?.cumulative_score ?? 0} PTS
                  </Text>
                </View>
              </>
            ) : (
              <>
                {isLive && nextPingIn !== null && (
                  <View style={styles.statBox}>
                    <Text variant="label" style={{ color: tokens.colors.textMuted, fontSize: 10 }}>
                      NEXT PING
                    </Text>
                    <Text variant="title" style={{ color: tokens.colors.primary }}>
                      {formatClock(nextPingIn)}
                    </Text>
                  </View>
                )}

                {isLive && (
                  <View style={styles.statBox}>
                    <Text variant="label" style={{ color: tokens.colors.textMuted, fontSize: 10 }}>
                      RUNNERS
                    </Text>
                    <Text variant="title" style={{ color: tokens.colors.accent }}>
                      {runnersRemaining}
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>

          {extraChips && (
            <View style={{ marginTop: 4 }}>
              {extraChips}
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  hud: {
    marginHorizontal: 14,
    zIndex: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: colors.backgroundDark,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  hudCompact: {
    paddingVertical: 8,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  compactLeft: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  compactEyebrow: {
    fontSize: 11,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  compactTimer: {
    fontSize: 13,
    fontWeight: '700',
  },
  compactRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  chip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chipLabel: {
    fontSize: 9,
    color: colors.textMuted,
  },
  chipValue: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textLight,
  },
  iconButton: {
    padding: 4,
  },
  expandedContent: {
    gap: 8,
  },
  expandedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  expandedEyebrow: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  togglePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 12,
  },
  toggleText: {
    fontSize: 9.5,
    color: colors.textMuted,
  },
  statsGrid: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
  },
  statBox: {
    flexShrink: 1,
    minWidth: 0,
    gap: 2,
  },
});
