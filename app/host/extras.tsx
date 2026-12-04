import React from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeProvider';
import { Text } from '../../src/ui/Text';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Chip } from '../../src/ui/Chip';
import { ParamField } from '../../src/ui/ParamField';
import { getAllModifiers, getAllRoles, getModeModule } from '../../src/modes/registry';
import type { ModeModule } from '../../src/modes/types';
import { useHostStore } from '../../src/stores/hostStore';
import { triggerHaptic } from '../../src/motion/haptics';

interface ExtraItemCardProps {
  item: ModeModule;
  subtitle: string;
  accentColor: string;
  isSelected: boolean;
  itemParams: Record<string, any>;
  onToggle: () => void;
  onChangeParam: (key: string, value: any) => void;
}

function normalizeParamDisplayValue(itemId: string, key: string, value: any): any {
  if (itemId === 'shrinking_zone' && key === 'stages' && Array.isArray(value)) {
    return value.join(',');
  }
  return value;
}

function parseParamStoreValue(itemId: string, key: string, value: any): any {
  if (itemId === 'shrinking_zone' && key === 'stages' && typeof value === 'string') {
    const nums = value
      .split(',')
      .map((part) => Number(part.trim()))
      .filter((n) => Number.isFinite(n));
    return nums.length >= 2 ? nums : [100, 70, 45];
  }
  return value;
}

function ExtraItemCard({
  item,
  subtitle,
  accentColor,
  isSelected,
  itemParams,
  onToggle,
  onChangeParam,
}: ExtraItemCardProps) {
  const { colors, spacing } = useTheme();
  const hasParams = item.params.length > 0;
  const rulesSummary = item.rules?.summary && item.rules.summary !== item.tagline ? item.rules.summary : null;

  return (
    <Card
      variant={isSelected ? 'elevated' : 'default'}
      style={[
        styles.itemCard,
        {
          borderColor: isSelected ? accentColor : colors.border,
          padding: spacing.md,
          marginBottom: spacing.md,
        },
      ]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelected }}
        onPress={() => {
          triggerHaptic('buttonTap');
          onToggle();
        }}
      >
        <View style={styles.cardHeaderRow}>
          <View style={{ flex: 1, marginRight: spacing.sm }}>
            <Text variant="title" style={{ color: colors.text }}>
              {item.name}
            </Text>
            <Text variant="label" style={{ color: isSelected ? accentColor : colors.textMuted, fontSize: 11 }}>
              {subtitle}
            </Text>
          </View>
          <Ionicons
            name={isSelected ? 'checkbox' : 'square-outline'}
            size={22}
            color={isSelected ? accentColor : colors.textMuted}
          />
        </View>

        <Text variant="body" style={{ color: colors.textMuted, marginTop: spacing.xs, fontSize: 13, lineHeight: 18 }}>
          {item.tagline}
        </Text>

        {rulesSummary && (
          <Text
            variant="caption"
            style={{ color: colors.textSubtle, marginTop: spacing.xs, fontSize: 12, lineHeight: 17 }}
          >
            {rulesSummary}
          </Text>
        )}
      </Pressable>

      {hasParams && (
        <View
          style={[
            styles.paramsSection,
            {
              borderTopColor: colors.borderDark,
              marginTop: spacing.md,
              paddingTop: spacing.sm,
              opacity: isSelected ? 1 : 0.78,
            },
          ]}
        >
          <View style={styles.paramsHeaderRow}>
            <Text
              variant="label"
              style={{
                color: isSelected ? accentColor : colors.textMuted,
                fontSize: 10,
                letterSpacing: 1,
                flexShrink: 1,
              }}
            >
              {item.name.toUpperCase()} SETTINGS
            </Text>
          </View>

          {item.params.map((p) => (
            <ParamField
              key={p.key}
              param={p}
              value={normalizeParamDisplayValue(item.id, p.key, itemParams[p.key])}
              onChange={(key, val) => {
                if (!isSelected) {
                  onToggle();
                }
                onChangeParam(key, parseParamStoreValue(item.id, key, val));
              }}
            />
          ))}
        </View>
      )}
    </Card>
  );
}

export default function HostExtrasScreen() {
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const selectedMode = useHostStore((s) => s.mode);
  const selectedModifiers = useHostStore((s) => s.selectedModifiers);
  const selectedRoles = useHostStore((s) => s.selectedRoles);
  const modeParams = useHostStore((s) => s.modeParams);
  const toggleModifier = useHostStore((s) => s.toggleModifier);
  const toggleRole = useHostStore((s) => s.toggleRole);
  const setModeParam = useHostStore((s) => s.setModeParam);

  const modifiers = getAllModifiers();
  const roles = getAllRoles();
  const currentBase = getModeModule(selectedMode);

  const compatibleRoles = roles.filter((r) => r.compatibleWith.includes(selectedMode));
  const incompatibleRoles = roles.filter((r) => !r.compatibleWith.includes(selectedMode));

  const compatibleModifiers = modifiers.filter((m) => m.compatibleWith.includes(selectedMode));
  const incompatibleModifiers = modifiers.filter((m) => !m.compatibleWith.includes(selectedMode));

  const totalIncompatible = incompatibleRoles.length + incompatibleModifiers.length;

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
          accessibilityLabel="Back to Rules"
          onPress={() => router.back()}
          style={[styles.iconButton, { backgroundColor: colors.surface }]}
        >
          <Ionicons name="arrow-back" size={20} color={colors.textMuted} />
        </Pressable>
        <View style={styles.stepIndicator}>
          <Text variant="label" style={{ color: colors.accent }}>
            STEP 3 OF 5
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
          Roles & Modifiers
        </Text>
        <Text variant="body" style={{ color: colors.textMuted, marginBottom: spacing.lg }}>
          Add optional special roles or game modifiers for {currentBase?.name || 'this mode'}.
        </Text>

        {/* Special Roles Section */}
        {compatibleRoles.length > 0 && (
          <>
            <Text variant="label" style={{ color: colors.radarScan, letterSpacing: 1.5, marginBottom: spacing.sm }}>
              SPECIAL ROLES
            </Text>
            {compatibleRoles.map((r) => (
              <ExtraItemCard
                key={r.id}
                item={r}
                subtitle={r.idealPlayers}
                accentColor={colors.radarScan}
                isSelected={selectedRoles.includes(r.id)}
                itemParams={modeParams[r.id] || {}}
                onToggle={() => toggleRole(r.id)}
                onChangeParam={(key, val) => setModeParam(r.id, key, val)}
              />
            ))}
          </>
        )}

        {/* Environmental Modifiers Section */}
        {compatibleModifiers.length > 0 && (
          <>
            <Text
              variant="label"
              style={{
                color: colors.warning,
                letterSpacing: 1.5,
                marginTop: compatibleRoles.length > 0 ? spacing.md : 0,
                marginBottom: spacing.sm,
              }}
            >
              ENVIRONMENTAL MODIFIERS
            </Text>
            {compatibleModifiers.map((m) => (
              <ExtraItemCard
                key={m.id}
                item={m}
                subtitle={m.complexity === 'high' ? 'ADVANCED MODIFIER' : 'MODIFIER'}
                accentColor={colors.warning}
                isSelected={selectedModifiers.includes(m.id)}
                itemParams={modeParams[m.id] || {}}
                onToggle={() => toggleModifier(m.id)}
                onChangeParam={(key, val) => setModeParam(m.id, key, val)}
              />
            ))}
          </>
        )}

        {/* Incompatible Items (Always Expanded) */}
        {totalIncompatible > 0 && (
          <View style={{ marginTop: spacing.md, marginBottom: spacing.lg }}>
            <Text variant="label" style={{ color: colors.textMuted, letterSpacing: 1.2, marginBottom: spacing.sm }}>
              NOT AVAILABLE IN {currentBase?.name?.toUpperCase() || 'THIS MODE'} ({totalIncompatible})
            </Text>
            {[...incompatibleRoles, ...incompatibleModifiers].map((item) => {
              const allowedModes = item.compatibleWith
                .map((id) => getModeModule(id)?.name || id)
                .join(', ');

              return (
                <Card
                  key={item.id}
                  variant="default"
                  style={[
                    styles.incompatibleCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.borderDark,
                      marginBottom: spacing.xs,
                      padding: spacing.sm,
                    },
                  ]}
                >
                  <View style={styles.incompatibleRow}>
                    <View style={{ flex: 1, marginRight: spacing.sm }}>
                      <Text variant="title" style={{ color: colors.textMuted, fontSize: 13 }}>
                        {item.name}
                      </Text>
                      <Text variant="caption" style={{ color: colors.textSubtle, marginTop: 2 }}>
                        {item.tagline}
                      </Text>
                      <Text variant="caption" style={{ color: colors.textSubtle, marginTop: 2 }}>
                        Available in: {allowedModes}
                      </Text>
                    </View>
                    <Chip label="OTHER MODES" variant="default" size="sm" />
                  </View>
                </Card>
              );
            })}
          </View>
        )}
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
          title="Continue to Area"
          variant="primary"
          size="lg"
          onPress={() => {
            triggerHaptic('buttonTap');
            router.push('/host/area' as any);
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
    paddingBottom: 120,
  },
  itemCard: {
    borderWidth: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  paramsSection: {
    borderTopWidth: 1,
  },
  paramsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  incompatibleCard: {
    borderWidth: 1,
    opacity: 0.65,
  },
  incompatibleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
});
