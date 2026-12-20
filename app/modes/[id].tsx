import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, Modal } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Text } from '../../src/ui/Text';
import { Card } from '../../src/ui/Card';
import { Chip } from '../../src/ui/Chip';
import { Button } from '../../src/ui/Button';
import { RulesCard } from '../../src/ui/RulesCard';
import { getModeModule } from '../../src/modes/registry';
import { useHostStore } from '../../src/stores/hostStore';
import { triggerHaptic } from '../../src/motion/haptics';
import { ModeSimulationView } from '../../src/modes/components/ModeSimulationView';
import { getModePreviewConfig } from '../../src/modes/modePreviewCatalog';
import { useTranslation } from '../../src/lib/useTranslation';

const EXTRA_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  noise_meter: 'volume-high-outline',
  dead_drops: 'cube-outline',
  hot_cold: 'thermometer-outline',
  shrinking_zone: 'contract-outline',
  ai_gm: 'hardware-chip-outline',
  double_agent: 'finger-print-outline',
  vip: 'shield-checkmark-outline',
  operator: 'radio-outline',
};

class SimulationErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: any) {
    console.warn('ModeSimulationView caught error:', error);
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export default function ModeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const modeId = Array.isArray(id) ? id[0] : id;
  const { colors, spacing, radii } = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [modifiersOpen, setModifiersOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'player' | 'leader'>('player');
  const [exampleModalVisible, setExampleModalVisible] = useState(false);
  const [examplePerspective, setExamplePerspective] = useState<'runner' | 'hunter'>('runner');
  const module = modeId ? getModeModule(modeId) : undefined;
  const previewConfig = getModePreviewConfig(modeId || 'classic_chase');

  if (!module) {
    return (
      <View
        style={[
          styles.centerContainer,
          {
            backgroundColor: colors.background,
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
      >
        <MaterialCommunityIcons name="alert-circle-outline" size={48} color={colors.warning} />
        <Text variant="title" style={{ color: colors.text, marginTop: spacing.md }}>
          UNKNOWN MISSION PROFILE
        </Text>
        <Text
          variant="body"
          style={{ color: colors.textMuted, marginTop: spacing.xs, textAlign: 'center' }}
        >
          The requested game mode is not in active registry service.
        </Text>
        <Button
          title="Return to Game Modes"
          variant="secondary"
          size="sm"
          style={{ marginTop: spacing.lg }}
          onPress={() => router.replace('/modes' as any)}
        />
      </View>
    );
  }

  const difficultyStars = '★'.repeat(module.difficulty) + '☆'.repeat(3 - module.difficulty);

  const handleHostMode = () => {
    triggerHaptic('buttonTap');
    useHostStore.getState().setMode(module.id);
    router.push('/host/rules' as any);
  };

  const compatibleModules = (module.compatibleWith || [])
    .map((itemKey) => getModeModule(itemKey))
    .filter(Boolean);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: spacing.lg,
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to Game Modes"
          onPress={() => router.back()}
          style={styles.backRow}
        >
          <Ionicons name="arrow-back" size={20} color={colors.primary} />
          <Text variant="label" style={{ color: colors.primary, marginLeft: spacing.xs }}>
            GAME MODES
          </Text>
        </Pressable>

        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text variant="display" style={{ color: colors.text }}>
              {module.name}
            </Text>
            <Text
              variant="body"
              numberOfLines={2}
              style={{ color: colors.textMuted, marginTop: 4, lineHeight: 20 }}
            >
              {module.tagline}
            </Text>
          </View>
        </View>

        <View style={styles.badgeRow}>
          <Chip label={`PLAYERS: ${module.idealPlayers}`} variant="muted" size="sm" />
          <Chip label={`DIFFICULTY: ${difficultyStars}`} variant="accent" size="sm" />
          <Chip
            label={module.id === 'pinpoint' ? 'GPS + CAMERA' : 'GPS + MOTION'}
            variant="default"
            size="sm"
          />
        </View>

        {/* Mode Rules Overview */}
        <View style={{ marginTop: spacing.md }}>
          <RulesCard module={module} />
        </View>

        {/* Tips & Role Tutorials (Player Tutorial / Leader Guide) */}
        <Card
          variant="default"
          style={[styles.intelCard, { marginTop: spacing.md, backgroundColor: colors.surface }]}
        >
          <View style={styles.guideHeaderRow}>
            <Text variant="label" style={{ color: colors.radarScan }}>
              FIELD BRIEFING & GUIDES
            </Text>
            <View style={styles.guideTabsWrap}>
              {(['player', 'leader'] as const).map((tab) => {
                const active = guideTab === tab;
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setGuideTab(tab);
                    }}
                    style={[
                      styles.guideTabPill,
                      {
                        borderColor: active ? colors.radarScan : colors.borderDark,
                        backgroundColor: active ? `${colors.radarScan}22` : 'transparent',
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{
                        fontSize: 10,
                        fontWeight: '800',
                        color: active ? colors.radarScan : colors.textMuted,
                      }}
                    >
                      {tab === 'player' ? 'PLAYER TUTORIAL' : 'LEADER GUIDE'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {(guideTab === 'player'
            ? previewConfig.playerGuideSteps
            : previewConfig.leaderGuideSteps
          ).map((stepText, idx) => (
            <View key={idx} style={styles.bulletRow}>
              <Text variant="mono" style={{ color: colors.radarScan, marginRight: spacing.xs }}>
                {idx + 1}.
              </Text>
              <Text
                variant="body"
                style={{ color: colors.text, flex: 1, fontSize: 13, lineHeight: 18 }}
              >
                {stepText}
              </Text>
            </View>
          ))}
        </Card>

        {/* Compatible Modifiers & Roles Accordion */}
        {compatibleModules.length > 0 && (
          <View style={{ marginTop: spacing.md }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Toggle compatible modifiers for ${module.name}`}
              onPress={() => {
                triggerHaptic('buttonTap');
                setModifiersOpen(!modifiersOpen);
              }}
              style={[
                styles.modAccordionHeader,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.borderDark,
                  borderRadius: radii.md,
                },
              ]}
            >
              <View style={styles.modAccordionTitleRow}>
                <View
                  style={[
                    styles.modAccordionIconWrap,
                    { backgroundColor: 'rgba(234, 179, 8, 0.12)' },
                  ]}
                >
                  <Ionicons name="sparkles-outline" size={16} color={colors.warning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="label" style={{ color: colors.warning, fontSize: 12 }}>
                    COMPATIBLE MODIFIERS & ROLES ({compatibleModules.length})
                  </Text>
                  <Text variant="caption" style={{ color: colors.textMuted, marginTop: 1 }}>
                    {modifiersOpen
                      ? 'Tap to collapse mutators list'
                      : 'Tap to expand mutators & roles'}
                  </Text>
                </View>
              </View>
              <Ionicons
                name={modifiersOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            {modifiersOpen && (
              <View style={[styles.modTileGrid, { marginTop: spacing.sm }]}>
                {compatibleModules.map((item) => {
                  if (!item) return null;
                  const icon = EXTRA_ICONS[item.id] || 'sparkles-outline';

                  return (
                    <Card
                      key={item.id}
                      variant="default"
                      style={[
                        styles.modDetailTile,
                        { backgroundColor: colors.surface, borderColor: colors.borderDark },
                      ]}
                    >
                      <View style={styles.modTileTop}>
                        <View
                          style={[
                            styles.modIconWrap,
                            {
                              backgroundColor:
                                item.layer === 'role'
                                  ? 'rgba(184, 163, 255, 0.12)'
                                  : 'rgba(234, 179, 8, 0.12)',
                            },
                          ]}
                        >
                          <Ionicons
                            name={icon}
                            size={16}
                            color={item.layer === 'role' ? colors.accent : colors.warning}
                          />
                        </View>
                        <Chip
                          label={item.layer === 'role' ? 'ROLE' : 'MODIFIER'}
                          variant={item.layer === 'role' ? 'accent' : 'default'}
                          size="sm"
                        />
                      </View>
                      <Text
                        variant="title"
                        style={{ color: colors.text, fontSize: 13, marginTop: 6 }}
                      >
                        {item.name}
                      </Text>
                      <Text
                        variant="caption"
                        numberOfLines={2}
                        style={{
                          color: colors.textMuted,
                          marginTop: 2,
                          fontSize: 11,
                          lineHeight: 15,
                        }}
                      >
                        {item.tagline}
                      </Text>
                    </Card>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* Visual Tactical Simulation + Interactive Example Screen Trigger */}
        <SimulationErrorBoundary>
          <ModeSimulationView modeId={module.id} />
        </SimulationErrorBoundary>

        <View style={styles.previewActionsRow}>
          <Button
            title="Example Screen (Live HUD)"
            variant="secondary"
            size="md"
            style={{ flex: 1 }}
            icon={<Ionicons name="phone-portrait-outline" size={16} color={colors.text} />}
            onPress={() => {
              triggerHaptic('buttonTap');
              setExampleModalVisible(true);
            }}
          />
          <Button
            title="Try Demo Sim"
            variant="secondary"
            size="md"
            icon={<Ionicons name="game-controller-outline" size={16} color={colors.accent} />}
            onPress={() => {
              triggerHaptic('buttonTap');
              router.push('/demo-round' as any);
            }}
          />
        </View>

        {/* Host Mode Action Button */}
        <View style={[styles.bottomCtaWrap, { marginTop: spacing.md }]}>
          <Button
            title={t('modes.host_btn', { mode: module.name })}
            variant="primary"
            size="lg"
            icon={<Ionicons name="play" size={18} color={colors.primaryText} />}
            onPress={handleHostMode}
          />
        </View>
      </ScrollView>

      {/* Interactive Live HUD "Example Screen" Modal */}
      <Modal
        visible={exampleModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setExampleModalVisible(false)}
      >
        <View style={styles.exampleOverlay}>
          <Card
            variant="elevated"
            style={[
              styles.exampleSheet,
              {
                backgroundColor: colors.surface,
                borderColor: colors.borderDark,
                borderRadius: radii.card,
              },
            ]}
          >
            <View style={styles.exampleHeader}>
              <View style={{ flex: 1 }}>
                <Text variant="label" style={{ color: colors.accent }}>
                  EXAMPLE HUD · {module.name.toUpperCase()}
                </Text>
                <Text variant="caption" style={{ color: colors.textMuted, marginTop: 2 }}>
                  Toggle live in-match perspective before deploying
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close Example Screen"
                onPress={() => setExampleModalVisible(false)}
                style={styles.exampleCloseBtn}
              >
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            <View style={styles.perspectiveSwitchRow}>
              {(['runner', 'hunter'] as const).map((side) => {
                const active = examplePerspective === side;
                const sideColor = side === 'runner' ? colors.primary : colors.danger;
                return (
                  <Pressable
                    key={side}
                    accessibilityRole="button"
                    onPress={() => {
                      triggerHaptic('buttonTap');
                      setExamplePerspective(side);
                    }}
                    style={[
                      styles.perspectiveBtn,
                      {
                        borderColor: active ? sideColor : colors.borderDark,
                        backgroundColor: active ? `${sideColor}22` : colors.surfaceElevated,
                      },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{
                        color: active ? sideColor : colors.textMuted,
                        fontWeight: '800',
                      }}
                    >
                      {side === 'runner'
                        ? previewConfig.runnerLabel.toUpperCase()
                        : (previewConfig.hunterLabel || 'OPPONENT').toUpperCase()}{' '}
                      VIEW
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[
                styles.hudMockViewport,
                {
                  borderColor: examplePerspective === 'runner' ? colors.primary : colors.danger,
                },
              ]}
            >
              <View style={styles.hudMockTopPill}>
                <Text variant="mono" style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>
                  14:22 LEFT
                </Text>
                <Chip
                  label={examplePerspective === 'runner' ? 'PING 19s' : 'SCANNING'}
                  variant={examplePerspective === 'runner' ? 'accent' : 'danger'}
                  size="sm"
                />
              </View>

              <View style={styles.hudMockCenter}>
                <View
                  style={[
                    styles.hudMockRingOuter,
                    {
                      borderColor: examplePerspective === 'runner' ? colors.primary : colors.danger,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.hudMockDot,
                      {
                        backgroundColor:
                          examplePerspective === 'runner' ? colors.primary : colors.danger,
                      },
                    ]}
                  />
                </View>
                <Text
                  variant="mono"
                  style={{ color: '#E2E8F0', fontSize: 11, fontWeight: '700', marginTop: 10 }}
                >
                  {examplePerspective === 'runner'
                    ? previewConfig.runnerHudStatus
                    : previewConfig.hunterHudStatus}
                </Text>
              </View>

              <View style={styles.hudMockBottomBar}>
                <Chip
                  label={
                    examplePerspective === 'runner'
                      ? previewConfig.runnerActionLabel
                      : previewConfig.hunterActionLabel
                  }
                  variant={examplePerspective === 'runner' ? 'accent' : 'danger'}
                  size="sm"
                />
                <Chip label="TEAM RADIO" variant="default" size="sm" />
                <Chip label="SOS" variant="muted" size="sm" />
              </View>
            </View>
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  content: {
    paddingBottom: 64,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    flexWrap: 'wrap',
  },
  prepRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    flexWrap: 'wrap',
  },
  prepTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  intelCard: {
    padding: 16,
    borderWidth: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 6,
  },
  modAccordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderWidth: 1,
  },
  modAccordionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  modAccordionIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modTileGrid: {
    gap: 8,
  },
  modDetailTile: {
    padding: 12,
    borderWidth: 1,
  },
  modTileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomCtaWrap: {
    paddingTop: 8,
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  guideTabsWrap: {
    flexDirection: 'row',
    gap: 6,
  },
  guideTabPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  previewActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  exampleOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10,10,14,0.82)',
    justifyContent: 'center',
    padding: 20,
  },
  exampleSheet: {
    padding: 18,
    borderWidth: 1,
    gap: 14,
  },
  exampleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  exampleCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perspectiveSwitchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  perspectiveBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  hudMockViewport: {
    backgroundColor: '#0A0D12',
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 14,
    minHeight: 240,
    justifyContent: 'space-between',
  },
  hudMockTopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudMockCenter: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  hudMockRingOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudMockDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  hudMockBottomBar: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  },
});
