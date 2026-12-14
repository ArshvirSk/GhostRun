/**
 * GhostRun — Friends Client Integration (FL-P1)
 */

import { supabase } from './supabase';
import {
  FriendProfile,
  FriendRequest,
  HostPresence,
  FriendSettings,
  SearchedOperative,
  OperativeProfileDossier,
  ProfileVisibility,
} from './friendsCore';

export async function sendFriendRequest(targetHandle: string): Promise<{
  success: boolean;
  status?: string;
  reason?: string;
  error?: string;
}> {
  if (!supabase) return { success: true, status: 'sent' };
  try {
    const { data, error } = await supabase.rpc('send_friend_request', {
      p_target_handle: targetHandle,
    });
    if (error) {
      return { success: false, error: error.message };
    }
    return data as { success: boolean; status?: string; reason?: string };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to send request',
    };
  }
}

export async function respondFriendRequest(
  requesterId: string,
  action: 'accept' | 'decline',
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: true };
  try {
    const { data, error } = await supabase.rpc('respond_friend_request', {
      p_requester_id: requesterId,
      p_action: action,
    });
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: Boolean(data?.success) };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to respond to request',
    };
  }
}

export async function removeFriend(friendId: string): Promise<boolean> {
  if (!supabase) return true;
  try {
    const { error } = await supabase.rpc('remove_friend', {
      p_friend_id: friendId,
    });
    return !error;
  } catch {
    return false;
  }
}

export async function listFriends(): Promise<FriendProfile[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc('list_friends');
    if (error || !data) return [];
    return (
      data as {
        user_id: string;
        display_name: string;
        tagline: string | null;
        handle: string | null;
        color: string;
        show_presence: boolean;
        share_echo: boolean;
        friends_since: string | null;
      }[]
    ).map((item) => ({
      userId: item.user_id,
      displayName: item.display_name,
      tagline: item.tagline,
      handle: item.handle,
      color: item.color,
      showPresence: Boolean(item.show_presence),
      shareEcho: Boolean(item.share_echo),
      friendsSince: item.friends_since,
    }));
  } catch {
    return [];
  }
}

export async function listFriendRequests(): Promise<{
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}> {
  if (!supabase) return { incoming: [], outgoing: [] };
  try {
    const { data, error } = await supabase.rpc('list_friend_requests');
    if (error || !data) return { incoming: [], outgoing: [] };
    const raw = data as {
      incoming?: {
        requester_id: string;
        display_name: string;
        tagline: string | null;
        handle: string | null;
        color: string;
        requested_at: string;
      }[];
      outgoing?: {
        target_id: string;
        display_name: string;
        tagline: string | null;
        handle: string | null;
        color: string;
        requested_at: string;
      }[];
    };
    return {
      incoming: (raw.incoming ?? []).map((r) => ({
        requesterId: r.requester_id,
        displayName: r.display_name,
        tagline: r.tagline,
        handle: r.handle,
        color: r.color,
        requestedAt: r.requested_at,
      })),
      outgoing: (raw.outgoing ?? []).map((r) => ({
        targetId: r.target_id,
        displayName: r.display_name,
        tagline: r.tagline,
        handle: r.handle,
        color: r.color,
        requestedAt: r.requested_at,
      })),
    };
  } catch {
    return { incoming: [], outgoing: [] };
  }
}

export async function publishHostPresence(
  gameId: string,
  modeId: string,
  playerCount: number = 1,
): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('publish_presence', {
      p_game_id: gameId,
      p_mode_id: modeId,
      p_player_count: playerCount,
    });
  } catch {
    // presence is opportunistic
  }
}

export async function clearHostPresence(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('clear_presence');
  } catch {
    // presence cleanup is opportunistic
  }
}

export async function getFriendsHosting(): Promise<HostPresence[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc('friends_hosting');
    if (error || !data) return [];
    return (
      data as {
        host_id: string;
        host_name: string;
        host_handle: string | null;
        game_id: string;
        mode_id: string;
        player_count: number;
        expires_at: string;
      }[]
    ).map((h) => ({
      hostId: h.host_id,
      hostName: h.host_name,
      hostHandle: h.host_handle,
      gameId: h.game_id,
      modeId: h.mode_id,
      playerCount: h.player_count,
      expiresAt: h.expires_at,
    }));
  } catch {
    return [];
  }
}

export async function fetchFriendSettings(): Promise<FriendSettings> {
  const defaults: FriendSettings = {
    allowFriendRequests: true,
    showPresence: true,
    shareEcho: true,
    profileVisibility: 'public',
  };

  if (!supabase) return defaults;

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return defaults;

    const { data, error } = await supabase
      .from('profiles')
      .select('allow_friend_requests, show_presence, share_echo, profile_visibility')
      .eq('id', user.id)
      .single();

    if (error || !data) return defaults;

    return {
      allowFriendRequests: data.allow_friend_requests !== false,
      showPresence: Boolean(data.show_presence),
      shareEcho: data.share_echo !== false,
      profileVisibility: (data.profile_visibility as ProfileVisibility) || 'public',
    };
  } catch {
    return defaults;
  }
}

export async function updateFriendSettings(
  settings: FriendSettings,
): Promise<{ success: boolean; error?: string }> {
  if (!supabase) return { success: true };
  try {
    const { error } = await supabase.rpc('set_friend_settings', {
      p_allow_requests: settings.allowFriendRequests,
      p_show_presence: settings.showPresence,
      p_share_echo: settings.shareEcho,
      p_profile_visibility: settings.profileVisibility || 'public',
    });
    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update settings',
    };
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchOperativeProfile(
  targetId: string | string[],
): Promise<OperativeProfileDossier | null> {
  if (!supabase) {
    throw new Error('Supabase client is not initialized');
  }
  const cleanId = Array.isArray(targetId)
    ? targetId[0]
    : typeof targetId === 'string'
      ? targetId.trim()
      : '';

  if (!cleanId) {
    throw new Error('Operative ID is empty');
  }
  if (!UUID_REGEX.test(cleanId)) {
    throw new Error(`Invalid operative ID format: "${cleanId}"`);
  }

  try {
    const { data, error } = await supabase.rpc('get_operative_profile', {
      p_target_id: cleanId,
    });
    if (error) {
      throw new Error('RPC Error: ' + (error.message || JSON.stringify(error)));
    }
    if (!data) {
      throw new Error('RPC returned null data');
    }
    if (!data.found) {
      throw new Error('Operative not found in database');
    }

    return {
      found: true,
      userId: data.user_id,
      displayName: data.display_name,
      tagline: data.tagline ?? null,
      handle: data.handle,
      color: data.color,
      visibility: data.visibility as ProfileVisibility,
      isFriend: Boolean(data.is_friend),
      isSelf: Boolean(data.is_self),
      friendshipStatus: data.friendship_status,
      isRedacted: Boolean(data.is_redacted),
      presence: data.presence
        ? {
            online: Boolean(data.presence.online),
            gameId: data.presence.game_id,
            modeId: data.presence.mode_id,
            playerCount: data.presence.player_count,
            expiresAt: data.presence.expires_at,
          }
        : null,
      tier: data.tier,
      seasonEcho: data.season_echo,
      avgGhost: data.avg_ghost,
      avgCash: data.avg_cash,
      rounds: data.rounds,
      won: data.won,
      winRate: data.win_rate,
      neverCaught: data.never_caught,
      bestEscape: data.best_escape,
      farthestMeters: data.farthest_meters,
      badges: data.badges,
      headToHead: data.head_to_head
        ? {
            oppositeRounds: data.head_to_head.opposite_rounds,
            myWins: data.head_to_head.my_wins,
            friendWins: data.head_to_head.friend_wins,
            timesGhostedThem: data.head_to_head.times_ghosted_them,
            timesTheyCashedMe: data.head_to_head.times_they_cashed_me,
          }
        : null,
      recentMatches: data.recent_matches,
    };
  } catch (err: any) {
    console.error('[fetchOperativeProfile] error:', err);
    throw err;
  }
}

export async function searchOperatives(query: string): Promise<SearchedOperative[]> {
  if (!supabase) return [];
  const clean = query.trim();
  if (!clean) return [];

  try {
    const { data, error } = await supabase.rpc('search_operatives', {
      p_query: clean,
    });
    if (error || !data) return [];
    return (
      data as {
        id: string;
        display_name: string;
        tagline: string | null;
        handle: string | null;
        color: string;
        relationship: 'friend' | 'pending_outgoing' | 'pending_incoming' | 'none';
      }[]
    ).map((item) => ({
      id: item.id,
      displayName: item.display_name,
      tagline: item.tagline ?? null,
      handle: item.handle,
      color: item.color,
      relationship: item.relationship,
    }));
  } catch {
    return [];
  }
}

export interface CreatedFriendInvite {
  token: string;
  expiresAt: string;
  inviteUrl: string;
}

export interface ConsumedFriendInvite {
  ownerId: string;
  displayName: string;
  handle: string | null;
  color: string;
}

export async function createFriendInvite(): Promise<{
  success: boolean;
  invite?: CreatedFriendInvite;
  error?: string;
}> {
  if (!supabase) return { success: false, error: 'Database unconfigured' };
  try {
    const { data, error } = await supabase.rpc('create_friend_invite');
    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to create invite' };
    }
    const res = data as Record<string, unknown>;
    return {
      success: true,
      invite: {
        token: String(res.token),
        expiresAt: String(res.expires_at),
        inviteUrl: String(res.invite_url),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error creating invite',
    };
  }
}

export async function consumeFriendInvite(token: string): Promise<{
  success: boolean;
  owner?: ConsumedFriendInvite;
  error?: string;
}> {
  if (!supabase) return { success: false, error: 'Database unconfigured' };
  const clean = token.trim();
  if (!clean) return { success: false, error: 'Invite token is empty' };

  try {
    const { data, error } = await supabase.rpc('consume_friend_invite', {
      p_token: clean,
    });
    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to accept invite' };
    }
    const res = data as Record<string, unknown>;
    if (!res.success) {
      return { success: false, error: String(res.error || 'Invalid invite') };
    }
    return {
      success: true,
      owner: {
        ownerId: String(res.owner_id),
        displayName: String(res.display_name),
        handle: res.handle ? String(res.handle) : null,
        color: String(res.color),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Network error accepting invite',
    };
  }
}
