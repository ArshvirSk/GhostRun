import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme/ThemeProvider';
import { Text } from '../src/ui/Text';
import { Chip } from '../src/ui/Chip';
import { BADGE_CATALOG, BadgeDefinition } from '../src/lib/badges';
import {
  BadgeRecord,
  fetchEarnedBadgesForUser,
  subscribeToUserBadgeUpdates,
} from '../src/lib/badgeSync';
import { fetchOperativeProfile } from '../src/lib/friends';
import { supabase } from '../src/lib/supabase';
import { useUserStore } from '../src/stores/userStore';
import { triggerHaptic } from '../src/motion/haptics';
import { HoloBadgeModal } from '../src/components/HoloBadgeModal';
import { TacticalPullRefreshScrollView } from '../src/components/TacticalPullRefresh';

type CategoryFilter = 'all' | BadgeDefinition['category'];

const CATEGORY_TABS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'milestone', label: 'Milestone' },
  { id: 'survival', label: 'Survival' },
  { id: 'tracking', label: 'Tracking' },
  { id: 'endurance', label: 'Endurance' },
];

export default function BadgesScreen() {
  const { colors, isDark, spacing } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const storedProfile = useUserStore((s) => s.profile);

  const [userId, setUserId] = useState<string>(storedProfile?.id || '');
  const [operativeTag, setOperativeTag] = useState<string>('');
  const [earnedBadges, setEarnedBadges] = useState<Set<string>>(new Set());
  const [badgeRecords, setBadgeRecords] = useState<Record<string, BadgeRecord>>({});
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [selectedBadge, setSelectedBadge] = useState<BadgeDefinition | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadBadges = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id || storedProfile?.id;
      if (!uid) return;
      setUserId(uid);

      const [dossier, profRes] = await Promise.all([
        fetchOperativeProfile(uid).catch(() => null),
        supabase
          .from('profiles')
          .select('display_name, tagline')
          .eq('id', uid)
          .maybeSingle(),
      ]);

      const name = (
        profRes?.data?.display_name ||
        storedProfile?.display_name ||
        'OPERATIVE'
      ).toUpperCase();
      const tag = (
        profRes?.data?.tagline ||
        storedProfile?.tagline ||
        uid.slice(0, 4)
      ).toUpperCase();
      setOperativeTag(`@${name} #${tag}`);

      const snapshot = await fetchEarnedBadgesForUser(uid, {
        dossierBadges: Array.isArray(dossier?.badges) ? dossier.badges : undefined,
        farthestMeters:
          typeof dossier?.farthestMeters === 'number' ? dossier.farthestMeters : 0,
      });
      setEarnedBadges(snapshot.earned);
      setBadgeRecords(snapshot.records);
    } catch {
      // non-blocking fallback
    }
  }, [storedProfile?.id, storedProfile?.display_name, storedProfile?.tagline]);

  useEffect(() => {
    void loadBadges();
  }, [loadBadges]);

  useFocusEffect(
    useCallback(() => {
      void loadBadges();
    }, [loadBadges])
  );

  useEffect(() => {
    if (!userId) return;
    return subscribeToUserBadgeUpdates(userId, {
      onOptimisticUpsert: (badgeId, earnedAt) => {
        setEarnedBadges((prev) => {
          const next = new Set(prev);
          next.add(badgeId);
          return next;
        });
        if (earnedAt) {
          setBadgeRecords((prev) => ({ ...prev, [badgeId]: { earnedAt } }));
        }
      },
      onSyncNeeded: () => {
        void loadBadges();
      },
    });
  }, [userId, loadBadges]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadBadges();
    } finally {
      setRefreshing(false);
    }
  }, [loadBadges]);

  const filteredBadges = useMemo(() => {
    const list =
      categoryFilter === 'all'
        ? [...BADGE_CATALOG]
        : BADGE_CATALOG.filter((b) => b.category === categoryFilter);
    return list.sort((a, b) => Number(earnedBadges.has(b.id)) - Number(earnedBadges.has(a.id)));
  }, [categoryFilter, earnedBadges]);

  const progressPct = Math.round((earnedBadges.size / BADGE_CATALOG.length) * 100);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Sticky Header */}
      <View
        style={[
          styles.headerArea,
          {
            paddingTop: Math.max(insets.top, 16) + 4,
            paddingHorizontal: spacing.lg,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => {
            triggerHaptic('buttonTap');
            router.back();
          }}
          style={styles.backRow}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={20} color={colors.primary} />
          <Text variant="label" style={{ color: colors.primary, marginLeft: spacing.xs }}>
            BACK
          </Text>
        </Pressable>

        <View style={styles.titleRow}>
          <Text variant="display" style={{ color: colors.text }}>
            BADGES
          </Text>
          <Chip
            label={`${earnedBadges.size}/${BADGE_CATALOG.length}`}
            variant={earnedBadges.size > 0 ? 'accent' : 'muted'}
            size="md"
          />
        </View>

        {/* Completion Progress Bar */}
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: isDark ? colors.surfaceElevated : colors.border },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.max(progressPct, earnedBadges.size > 0 ? 6 : 0)}%`,
                backgroundColor: colors.primary,
              },
            ]}
          />
        </View>

        {/* Category Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {CATEGORY_TABS.map((tab) => (
            <Chip
              key={tab.id}
              label={tab.label}
              selected={categoryFilter === tab.id}
              variant={categoryFilter === tab.id ? 'accent' : 'default'}
              size="sm"
              onPress={() => setCategoryFilter(tab.id)}
            />
          ))}
        </ScrollView>
      </View>

      {/* Scrollable Badge Grid */}
      <TacticalPullRefreshScrollView
        refreshing={refreshing}
        onRefresh={handleRefresh}
        contentContainerStyle={[
          styles.gridContent,
          {
            paddingHorizontal: spacing.lg,
            paddingBottom: Math.max(insets.bottom, 20) + 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.grid}>
          {filteredBadges.map((badge) => {
            const isEarned = earnedBadges.has(badge.id);
            const record = badgeRecords[badge.id];
            const dateStr = record?.earnedAt
              ? new Date(record.earnedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })
              : null;

            return (
              <Pressable
                key={badge.id}
                accessibilityRole="button"
                accessibilityLabel={
                  isEarned
                    ? `Inspect ${badge.title} holographic badge card`
                    : `${badge.title} locked badge`
                }
                onPress={() => {
                  if (isEarned) {
                    triggerHaptic('buttonTap');
                    setSelectedBadge(badge);
                  } else {
                    triggerHaptic('noiseWarning');
                  }
                }}
                style={({ pressed }) => [
                  styles.badgeTile,
                  {
                    backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
                    borderColor: isEarned ? colors.primary : colors.border,
                    opacity: isEarned ? 1 : 0.55,
                  },
                  isEarned && pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] },
                ]}
              >
                <View style={styles.tileTopRow}>
                  <Text style={[styles.tileCategory, { color: colors.textMuted }]}>
                    {badge.category.toUpperCase()}
                  </Text>
                  <Ionicons
                    name={isEarned ? 'sparkles' : 'lock-closed-outline'}
                    size={12}
                    color={isEarned ? colors.accent : colors.textSubtle}
                  />
                </View>

                <View
                  style={[
                    styles.tileIconWrap,
                    {
                      backgroundColor: isEarned
                        ? 'rgba(16, 185, 129, 0.14)'
                        : isDark
                        ? colors.surface
                        : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Ionicons
                    name={badge.icon as any}
                    size={26}
                    color={isEarned ? colors.primary : colors.textMuted}
                  />
                </View>

                <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={2}>
                  {badge.title}
                </Text>
                <Text style={[styles.tileDesc, { color: colors.textMuted }]} numberOfLines={3}>
                  {badge.description}
                </Text>

                {isEarned && Boolean(dateStr) && (
                  <Text style={[styles.tileDate, { color: colors.primary }]}>
                    Unlocked {dateStr}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </TacticalPullRefreshScrollView>

      <HoloBadgeModal
        visible={selectedBadge !== null}
        badge={selectedBadge}
        earnedAt={selectedBadge ? badgeRecords[selectedBadge.id]?.earnedAt : null}
        operativeTag={operativeTag}
        onClose={() => setSelectedBadge(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerArea: {
    paddingBottom: 10,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 12,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 4,
  },
  gridContent: {
    paddingTop: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  badgeTile: {
    width: '48%',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  tileTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  tileCategory: {
    fontFamily: 'Archivo-Bold',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
  tileIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  tileTitle: {
    fontFamily: 'Archivo-Bold',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 4,
  },
  tileDesc: {
    fontFamily: 'SegoeUI-Regular',
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
  },
  tileDate: {
    fontFamily: 'Archivo-Bold',
    fontSize: 10,
    fontWeight: '700',
    marginTop: 8,
  },
});
