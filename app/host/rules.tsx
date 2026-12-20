import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Text } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { ParamField } from '../../src/ui/ParamField';
import { getModeModule } from '../../src/modes/registry';
import { useHostStore, PresetType, PRESET_VALUES } from '../../src/stores/hostStore';
import { triggerHaptic } from '../../src/motion/haptics';

export default function HostRulesScreen() {
  const { colors, spacing, radii } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const modeId = useHostStore((s) => s.mode);
  const preset = useHostStore((s) => s.preset);
  const rules = useHostStore((s) => s.rules);
  const modeParams = useHostStore((s) => s.modeParams);
  const launchSchedule = useHostStore((s) => s.launchSchedule);
  const applyPreset = useHostStore((s) => s.applyPreset);
  const setRule = useHostStore((s) => s.setRule);
  const setModeParam = useHostStore((s) => s.setModeParam);
  const setLaunchSchedule = useHostStore((s) => s.setLaunchSchedule);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const modeModule = getModeModule(modeId);

  const isGhostDuel = modeId === 'ghost_duel';

  // Preset is strictly active only if preset key matches AND all timing/boundary rules match expected preset values
  const isPresetActive = (pKey: PresetType) => {
    if (preset !== pKey || pKey === 'custom') return false;
    const expected = PRESET_VALUES[pKey as keyof typeof PRESET_VALUES];
    if (!expected) return false;
    return (
      rules.headStartS === (isGhostDuel ? 0 : expected.headStartS) &&
      rules.durationS === expected.durationS &&
      rules.pingIntervalS === expected.pingIntervalS &&
      rules.tagRadiusM === expected.tagRadiusM &&
      rules.boundaryGraceS === expected.boundaryGraceS &&
      rules.boundaryPenalty === expected.boundaryPenalty
    );
  };

  const activePreset =
    (['casual', 'standard', 'hardcore', 'blackout'] as PresetType[]).find((pKey) =>
      isPresetActive(pKey),
    ) || null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Header Bar */}
      <View
        style={[
          styles.topBar,
          {
            paddingHorizontal: spacing.lg,
            paddingTop: Math.max(insets.top, 16) + 8,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Mode Selection"
          onPress={() => router.back()}
          style={[styles.iconButton, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="arrow-back" size={20} color={colors.textMuted} />
        </Pressable>
        <View style={styles.stepIndicator}>
          <Text variant="label" style={{ color: colors.accent }}>
            STEP 2 OF 5
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.lg,
            paddingBottom: Math.max(insets.bottom, 16) + 120,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text variant="display" style={{ color: colors.text, marginTop: spacing.sm }}>
          Configure Rules
        </Text>
        <Text variant="body" style={{ color: colors.textMuted, marginBottom: spacing.lg }}>
          Choose a difficulty preset or customize match timing below.
        </Text>

        {/* Presets Selector (2 x 2 Grid) */}
        <Card variant="default" style={{ padding: spacing.md, marginBottom: spacing.lg }}>
          <View style={styles.presetsHeaderRow}>
            <Text
              variant="label"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={{ color: colors.textMuted, flex: 1, flexShrink: 1, marginRight: 8 }}
            >
              DIFFICULTY & PACE PRESETS
            </Text>
            {!activePreset && (
              <View
                style={[
                  styles.customBadge,
                  {
                    backgroundColor: 'rgba(255, 184, 0, 0.15)',
                    borderColor: colors.warning,
                    flexShrink: 0,
                  },
                ]}
              >
                <Text style={{ color: colors.warning, fontSize: 10, fontWeight: '800' }}>
                  CUSTOM
                </Text>
              </View>
            )}
          </View>

          {/* 2 x 2 Grid: Row 1 (Casual, Standard) & Row 2 (Hardcore, Blackout) */}
          <View style={[styles.presetsGrid, { marginTop: spacing.sm }]}>
            <View style={styles.presetsGridRow}>
              {[
                { key: 'casual', label: 'CASUAL', icon: 'speedometer-outline' },
                { key: 'standard', label: 'STANDARD', icon: 'shield-outline' },
              ].map((p) => {
                const isSelected = activePreset === p.key;
                return (
                  <Pressable
                    key={p.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Preset ${p.label}`}
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      applyPreset(p.key as PresetType);
                    }}
                    style={[
                      styles.presetGridCard,
                      {
                        backgroundColor: isSelected
                          ? 'rgba(0, 240, 255, 0.12)'
                          : colors.surfaceElevated,
                        borderColor: isSelected ? colors.primary : colors.borderDark,
                      },
                    ]}
                  >
                    <Ionicons
                      name={p.icon as any}
                      size={18}
                      color={isSelected ? colors.primary : colors.textMuted}
                    />
                    <Text
                      variant="title"
                      style={{
                        color: isSelected ? colors.primary : colors.text,
                        fontSize: 13,
                        fontWeight: isSelected ? '800' : '600',
                        marginLeft: 8,
                      }}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.presetsGridRow, { marginTop: 8 }]}>
              {[
                { key: 'hardcore', label: 'HARDCORE', icon: 'flame-outline' },
                { key: 'blackout', label: 'BLACKOUT', icon: 'radio-outline' },
              ].map((p) => {
                const isSelected = activePreset === p.key;
                return (
                  <Pressable
                    key={p.key}
                    accessibilityRole="button"
                    accessibilityLabel={`Preset ${p.label}`}
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      applyPreset(p.key as PresetType);
                    }}
                    style={[
                      styles.presetGridCard,
                      {
                        backgroundColor: isSelected
                          ? p.key === 'blackout'
                            ? 'rgba(255, 42, 85, 0.15)'
                            : 'rgba(0, 240, 255, 0.12)'
                          : colors.surfaceElevated,
                        borderColor: isSelected
                          ? p.key === 'blackout'
                            ? colors.danger
                            : colors.primary
                          : colors.borderDark,
                      },
                    ]}
                  >
                    <Ionicons
                      name={p.icon as any}
                      size={18}
                      color={
                        isSelected
                          ? p.key === 'blackout'
                            ? colors.danger
                            : colors.primary
                          : colors.textMuted
                      }
                    />
                    <Text
                      variant="title"
                      style={{
                        color: isSelected
                          ? p.key === 'blackout'
                            ? colors.danger
                            : colors.primary
                          : colors.text,
                        fontSize: 13,
                        fontWeight: isSelected ? '800' : '600',
                        marginLeft: 8,
                      }}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Text
            variant="body"
            style={{ color: colors.textMuted, marginTop: spacing.sm, fontSize: 13, lineHeight: 18 }}
          >
            {activePreset === 'casual' &&
              'Generous head start (4 min), longer round (60 min), and frequent 90s radar pings.'}
            {activePreset === 'standard' &&
              'Balanced competitive defaults: 3 min head start, 45 min round, 150s ping interval.'}
            {activePreset === 'hardcore' &&
              'High pressure: 90s head start, 30 min duration, delayed 240s pings, extra ping penalty.'}
            {activePreset === 'blackout' &&
              'No map background — play using radar rings, proximity pulses, and objective arrows.'}
            {!activePreset && 'Customized rules applied. Select a preset above to reset defaults.'}
          </Text>
        </Card>

        {/* Mode-Specific Parameters (From Registry) */}
        {modeModule && modeModule.params.length > 0 && (
          <Card variant="default" style={{ padding: spacing.md, marginBottom: spacing.lg }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: spacing.xs,
              }}
            >
              <Text
                variant="label"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={{ color: colors.accent, flex: 1, flexShrink: 1 }}
              >
                {modeId === 'pinpoint'
                  ? 'ROUND OPTIONS'
                  : `${modeModule.name.toUpperCase()} OPTIONS`}
              </Text>
              {modeId === 'pinpoint' && (
                <Text
                  variant="mono"
                  style={{ color: colors.textMuted, fontSize: 11, flexShrink: 0 }}
                >
                  {modeParams.pinpoint?.total_rounds ?? 3} RDS ·{' '}
                  {modeParams.pinpoint?.round_duration_s ?? 180}s
                </Text>
              )}
            </View>
            {modeModule.params
              .filter((p) => !(modeId === 'pinpoint' && p.key === 'radius_meters'))
              .map((p) => {
                const currentValue =
                  modeParams[modeId]?.[p.key] !== undefined
                    ? modeParams[modeId][p.key]
                    : p.defaultValue;
                return (
                  <ParamField
                    key={p.key}
                    param={p}
                    value={currentValue}
                    onChange={(key, val) => {
                      setModeParam(modeId, key, val);
                    }}
                  />
                );
              })}
            {modeId === 'pinpoint' &&
              (modeParams.pinpoint?.photo_source ?? 'scout_and_swap') === 'map_poi' && (
                <View
                  style={{
                    marginTop: spacing.xs,
                    padding: 10,
                    borderRadius: 8,
                    backgroundColor: colors.surfaceAlt,
                    borderWidth: 1,
                    borderColor: colors.borderDark,
                  }}
                >
                  <Text variant="caption" style={{ color: colors.textMuted, lineHeight: 16 }}>
                    Auto-Drop uses nearby real-world landmarks in your play area. Use Scout &amp;
                    Swap or Host Pre-Drop to capture custom photo spots anywhere.
                  </Text>
                </View>
              )}
          </Card>
        )}

        {/* Advanced Accordion Toggle */}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            triggerHaptic('buttonTap');
            setAdvancedOpen(!advancedOpen);
          }}
          style={[
            styles.accordionHeader,
            { backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.md },
          ]}
        >
          <View style={[styles.accordionTitleRow, { flex: 1, marginRight: spacing.sm }]}>
            <Ionicons name="options-outline" size={18} color={colors.accent} />
            <Text variant="title" style={{ color: colors.text, fontSize: 16 }}>
              Advanced Timing & Boundaries
            </Text>
          </View>
          <Ionicons
            name={advancedOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={colors.textMuted}
          />
        </Pressable>

        {/* Advanced Parameter Fields */}
        {advancedOpen && (
          <Card
            variant="elevated"
            style={{ marginTop: spacing.xs, padding: spacing.md, marginBottom: spacing.lg }}
          >
            {/* Head Start */}
            {!isGhostDuel && (
              <View style={styles.paramRow}>
                <View style={styles.paramTextCol}>
                  <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                    Head Start (seconds)
                  </Text>
                  <Text variant="body" style={{ color: colors.textMuted, fontSize: 12 }}>
                    Runners move before hunters
                  </Text>
                </View>
                <View style={styles.stepperRow}>
                  <Pressable
                    onPress={() => setRule('headStartS', Math.max(0, rules.headStartS - 30))}
                    style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                  >
                    <Text variant="title" style={{ color: colors.text }}>
                      -
                    </Text>
                  </Pressable>
                  <Text
                    variant="mono"
                    style={{ color: colors.accent, width: 50, textAlign: 'center' }}
                  >
                    {rules.headStartS}s
                  </Text>
                  <Pressable
                    onPress={() => setRule('headStartS', Math.min(600, rules.headStartS + 30))}
                    style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                  >
                    <Text variant="title" style={{ color: colors.text }}>
                      +
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Round Duration */}
            <View style={styles.paramRow}>
              <View style={styles.paramTextCol}>
                <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                  Round Length
                </Text>
                <Text variant="body" style={{ color: colors.textMuted, fontSize: 12 }}>
                  Total match time limit
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setRule('durationS', Math.max(300, rules.durationS - 300))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    -
                  </Text>
                </Pressable>
                <Text
                  variant="mono"
                  style={{ color: colors.accent, width: 60, textAlign: 'center' }}
                >
                  {Math.round(rules.durationS / 60)} min
                </Text>
                <Pressable
                  onPress={() => setRule('durationS', Math.min(14400, rules.durationS + 300))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    +
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Ping Interval */}
            <View style={styles.paramRow}>
              <View style={styles.paramTextCol}>
                <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                  Radar Ping Cadence
                </Text>
                <Text variant="body" style={{ color: colors.textMuted, fontSize: 12 }}>
                  Seconds between delayed position releases
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setRule('pingIntervalS', Math.max(30, rules.pingIntervalS - 30))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    -
                  </Text>
                </Pressable>
                <Text
                  variant="mono"
                  style={{ color: colors.radarScan, width: 50, textAlign: 'center' }}
                >
                  {rules.pingIntervalS}s
                </Text>
                <Pressable
                  onPress={() => setRule('pingIntervalS', Math.min(900, rules.pingIntervalS + 30))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    +
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Tag Radius */}
            <View style={styles.paramRow}>
              <View style={styles.paramTextCol}>
                <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                  Physical Tag Radius
                </Text>
                <Text variant="body" style={{ color: colors.textMuted, fontSize: 12 }}>
                  GPS proximity threshold required to tag
                </Text>
              </View>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setRule('tagRadiusM', Math.max(5, rules.tagRadiusM - 5))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    -
                  </Text>
                </Pressable>
                <Text
                  variant="mono"
                  style={{ color: colors.warning, width: 50, textAlign: 'center' }}
                >
                  {rules.tagRadiusM}m
                </Text>
                <Pressable
                  onPress={() => setRule('tagRadiusM', Math.min(100, rules.tagRadiusM + 5))}
                  style={[styles.stepBtn, { backgroundColor: colors.surface }]}
                >
                  <Text variant="title" style={{ color: colors.text }}>
                    +
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Boundary Penalty Selector (NF-09) */}
            <View style={{ marginTop: spacing.md }}>
              <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                Out-of-Bounds Rule
              </Text>
              <Text
                variant="caption"
                style={{
                  color: colors.textMuted,
                  fontSize: 12,
                  marginTop: 2,
                  marginBottom: spacing.sm,
                }}
              >
                {rules.boundaryPenalty === 'warn' &&
                  'Warning only; location stays hidden from hunters.'}
                {rules.boundaryPenalty === 'extra_ping' &&
                  'Sends an immediate location ping to hunters if grace time runs out.'}
                {rules.boundaryPenalty === 'reveal_live' &&
                  'Updates runner location every 5s until back inside the play area.'}
                {rules.boundaryPenalty === 'auto_tag' &&
                  'Runner is automatically eliminated after 120s outside the boundary.'}
              </Text>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { id: 'warn', label: 'Warn' },
                  { id: 'extra_ping', label: 'Extra Ping' },
                  { id: 'reveal_live', label: 'Live Reveal' },
                  { id: 'auto_tag', label: 'Auto Tag' },
                ].map((opt) => {
                  const isSelected = rules.boundaryPenalty === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      accessibilityRole="button"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setRule('boundaryPenalty', opt.id as any);
                      }}
                      style={[
                        styles.penaltyChip,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderDark,
                        },
                      ]}
                    >
                      <Text
                        variant="label"
                        style={{
                          color: isSelected ? '#000' : colors.text,
                          fontSize: 11,
                          fontWeight: isSelected ? '700' : '500',
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Post-Match Return-to-Start Rally Window */}
            <View style={{ marginTop: spacing.md }}>
              <Text variant="title" style={{ color: colors.text, fontSize: 14 }}>
                Return-to-Start Timer
              </Text>
              <Text
                variant="caption"
                style={{
                  color: colors.textMuted,
                  fontSize: 12,
                  marginTop: 2,
                  marginBottom: spacing.sm,
                }}
              >
                Optional meetup countdown guiding players back to the start point after the match.
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { val: 0, label: 'Off' },
                  { val: 60, label: '1 min' },
                  { val: 120, label: '2 min' },
                  { val: 180, label: '3 min' },
                ].map((opt) => {
                  const isSelected = (rules.endRallyS ?? 0) === opt.val;
                  return (
                    <Pressable
                      key={opt.val}
                      accessibilityRole="button"
                      onPress={() => {
                        triggerHaptic('buttonTap');
                        setRule('endRallyS', opt.val);
                      }}
                      style={[
                        styles.penaltyChip,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.surfaceElevated,
                          borderColor: isSelected ? colors.primary : colors.borderDark,
                        },
                      ]}
                    >
                      <Text
                        variant="label"
                        style={{
                          color: isSelected ? '#000' : colors.text,
                          fontSize: 11,
                          fontWeight: isSelected ? '700' : '500',
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </Card>
        )}

        {/* Inline Match Schedule Selector (Now vs Scheduled Future Kickoff) */}
        <Card variant="default" style={{ padding: spacing.md, marginTop: spacing.md }}>
          <Text variant="label" style={{ color: colors.textMuted, marginBottom: 4 }}>
            LAUNCH TIMING
          </Text>
          <Text variant="caption" style={{ color: colors.textMuted, marginBottom: spacing.sm }}>
            Start immediately with a live code or reserve a scheduled calendar kickoff.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: spacing.sm }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                setLaunchSchedule({
                  mode: 'now',
                  scheduledAtIso: null,
                  label: 'Start Immediately',
                });
              }}
              style={[
                styles.presetGridCard,
                {
                  borderColor: launchSchedule.mode === 'now' ? colors.primary : colors.borderDark,
                  backgroundColor:
                    launchSchedule.mode === 'now' ? `${colors.primary}18` : colors.surfaceElevated,
                },
              ]}
            >
              <Text
                variant="label"
                style={{ color: launchSchedule.mode === 'now' ? colors.primary : colors.text }}
              >
                START NOW
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                triggerHaptic('buttonTap');
                const dt = new Date(Date.now() + 2 * 3600 * 1000);
                setLaunchSchedule({
                  mode: 'later',
                  scheduledAtIso: dt.toISOString(),
                  label: 'In 2 Hours',
                });
              }}
              style={[
                styles.presetGridCard,
                {
                  borderColor: launchSchedule.mode === 'later' ? colors.accent : colors.borderDark,
                  backgroundColor:
                    launchSchedule.mode === 'later' ? `${colors.accent}18` : colors.surfaceElevated,
                },
              ]}
            >
              <Text
                variant="label"
                style={{ color: launchSchedule.mode === 'later' ? colors.accent : colors.text }}
              >
                SCHEDULE LATER
              </Text>
            </Pressable>
          </View>

          {launchSchedule.mode === 'later' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[
                { label: 'In 2 Hours', offsetH: 2 },
                { label: 'Tonight 20:00', fixedHour: 20 },
                { label: 'Tomorrow 15:00', days: 1, fixedHour: 15 },
                { label: 'Saturday 14:00', dayOfWeek: 6, fixedHour: 14 },
              ].map((slot) => {
                const selected = launchSchedule.label === slot.label;
                return (
                  <Pressable
                    key={slot.label}
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      const d = new Date();
                      if (slot.offsetH) {
                        d.setTime(d.getTime() + slot.offsetH * 3600 * 1000);
                      } else if (slot.dayOfWeek !== undefined) {
                        const diff = (slot.dayOfWeek - d.getDay() + 7) % 7 || 7;
                        d.setDate(d.getDate() + diff);
                        d.setHours(slot.fixedHour ?? 14, 0, 0, 0);
                      } else if (slot.fixedHour !== undefined) {
                        if (slot.days) d.setDate(d.getDate() + slot.days);
                        else if (d.getHours() >= slot.fixedHour) d.setDate(d.getDate() + 1);
                        d.setHours(slot.fixedHour, 0, 0, 0);
                      }
                      setLaunchSchedule({
                        mode: 'later',
                        scheduledAtIso: d.toISOString(),
                        label: slot.label,
                      });
                    }}
                    style={[
                      styles.penaltyChip,
                      {
                        backgroundColor: selected ? colors.accent : colors.surfaceElevated,
                        borderColor: selected ? colors.accent : colors.borderDark,
                      },
                    ]}
                  >
                    <Text
                      variant="label"
                      style={{ color: selected ? '#000' : colors.text, fontSize: 11 }}
                    >
                      {slot.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Bottom Sticky Action Dock */}
      <View
        style={[
          styles.bottomDock,
          {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          },
        ]}
      >
        <Button
          title="Continue to Extras"
          variant="primary"
          size="lg"
          onPress={() => {
            triggerHaptic('buttonTap');
            router.push('/host/extras' as any);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 8,
  },
  stepIndicator: {
    alignItems: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingBottom: 110,
  },
  presetsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  customBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  presetsGrid: {
    width: '100%',
  },
  presetsGridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetGridCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  accordionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paramRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  paramTextCol: {
    flex: 1,
    paddingRight: 12,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomDock: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    zIndex: 10,
    elevation: 8,
  },
  penaltyChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
});
