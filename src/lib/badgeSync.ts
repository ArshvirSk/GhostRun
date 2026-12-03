import { supabase } from './supabase';

export interface BadgeRecord {
  earnedAt?: string;
}

export interface EarnedBadgesSnapshot {
  earned: Set<string>;
  records: Record<string, BadgeRecord>;
}

export interface MatchSummaryFlags {
  totalMatches?: number;
  neverCaughtCount?: number;
  hasHunterSweep?: boolean;
  farthestMeters?: number;
  dossierBadges?: string[];
}

/**
 * Queries `player_badges` directly and merges any evaluated match milestones.
 */
export async function fetchEarnedBadgesForUser(
  userId: string,
  flags: MatchSummaryFlags = {}
): Promise<EarnedBadgesSnapshot> {
  const earned = new Set<string>();
  const records: Record<string, BadgeRecord> = {};

  if (Array.isArray(flags.dossierBadges)) {
    for (const id of flags.dossierBadges) {
      if (id) earned.add(id);
    }
  }
  if ((flags.totalMatches ?? 0) >= 1) earned.add('first_deployment');
  if ((flags.totalMatches ?? 0) >= 10) earned.add('veteran_operative');
  if ((flags.neverCaughtCount ?? 0) > 0) earned.add('ghost_whisperer');
  if (flags.hasHunterSweep) earned.add('clean_sweep');
  if ((flags.farthestMeters ?? 0) >= 5000) earned.add('marathoner');

  if (!supabase || !userId) {
    return { earned, records };
  }

  try {
    const { data } = await supabase
      .from('player_badges')
      .select('badge_id, earned_at')
      .eq('user_id', userId);
    if (Array.isArray(data)) {
      for (const row of data as Array<{ badge_id?: string; earned_at?: string }>) {
        if (row?.badge_id) {
          earned.add(row.badge_id);
          records[row.badge_id] = { earnedAt: row.earned_at };
        }
      }
    }
  } catch {
    // non-blocking fallback
  }

  return { earned, records };
}

/**
 * Subscribes to live Supabase Realtime `player_badges` changes for a user.
 */
export function subscribeToUserBadgeUpdates(
  userId: string,
  callbacks: {
    onOptimisticUpsert?: (badgeId: string, earnedAt?: string) => void;
    onSyncNeeded: () => void;
  }
): () => void {
  if (!supabase || !userId) return () => {};

  const channel = supabase
    .channel(`badges-realtime-${userId}-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'player_badges',
        filter: `user_id=eq.${userId}`,
      },
      (payload: any) => {
        if (payload?.eventType === 'INSERT' || payload?.eventType === 'UPDATE') {
          const row = payload.new as { badge_id?: string; earned_at?: string };
          if (row?.badge_id) {
            callbacks.onOptimisticUpsert?.(row.badge_id, row.earned_at);
          }
        }
        callbacks.onSyncNeeded();
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}
