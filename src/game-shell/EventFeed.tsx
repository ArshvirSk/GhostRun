import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Text } from '../ui/Text';
import { useTheme } from '../theme/ThemeProvider';
import { colors } from '../theme/tokens';
import type { GameEvent } from './types';

interface EventFeedProps {
  events: GameEvent[];
  maxEvents?: number;
  serverNow?: number;
}

const EPHEMERAL_EVENT_TYPES = new Set([
  'ping_released',
  'pings_released',
  'ping',
  'game_live',
  'game_started',
  'head_start',
  'head_start_started',
  'round_started',
  'player_joined',
  'player_ready',
]);

function getEventIcon(type: string): { icon: string; library: 'ionic' | 'material'; color: string } {
  switch (type) {
    case 'tag':
    case 'attempt_tag':
      return { icon: 'hand-left', library: 'ionic', color: colors.danger };
    case 'rescue_started':
    case 'player_released':
      return { icon: 'key', library: 'ionic', color: colors.success };
    case 'package_picked_up':
    case 'package_dropped':
    case 'package_secured':
      return { icon: 'briefcase', library: 'ionic', color: colors.warning };
    case 'ping_released':
    case 'pings_released':
    case 'ping':
      return { icon: 'radio', library: 'ionic', color: colors.radarScan };
    case 'game_live':
    case 'game_started':
    case 'head_start':
    case 'head_start_started':
    case 'round_started':
      return { icon: 'flash', library: 'ionic', color: colors.accent };
    case 'zone_captured':
    case 'sector_captured':
      return { icon: 'flag', library: 'ionic', color: colors.primary };
    case 'operator_message':
      return { icon: 'radio', library: 'ionic', color: colors.radarScan };
    case 'game_master_event':
      return { icon: 'broadcast', library: 'material', color: colors.ghostTrail };
    case 'sos':
    case 'emergency_sos':
      return { icon: 'alert-circle', library: 'ionic', color: colors.danger };
    default:
      return { icon: 'information-circle', library: 'ionic', color: colors.primary };
  }
}

function formatEventText(event: GameEvent): string {
  const p = event.payload || {};
  switch (event.type) {
    case 'tag':
      return `${p.hunter_name || 'Hunter'} tagged ${p.runner_name || 'Runner'}`;
    case 'player_released':
      return `${p.rescuer_name || 'An operative'} freed prisoners from jail!`;
    case 'package_picked_up':
      return `${p.player_name || 'Runner'} picked up the cargo package`;
    case 'package_dropped':
      return 'Cargo dropped — recover it on the map';
    case 'package_secured':
      return 'Cargo package secured by Hunters!';
    case 'ping_released':
    case 'pings_released':
    case 'ping':
      return 'RADAR PING · Latest runner coordinates updated';
    case 'game_live':
    case 'game_started':
      return 'MATCH LIVE · Objectives active on grid';
    case 'head_start':
    case 'head_start_started':
      return 'HEAD START · Dispersal window active';
    case 'round_started':
      return 'ROUND ACTIVE · Track your next objective';
    case 'zone_captured':
    case 'sector_captured':
      return p.message || 'Sector control updated';
    case 'operator_message':
      return `[OPERATOR] ${p.message || ''}`;
    case 'game_master_event':
      return `[HQ] ${p.narration || p.title || 'Directive issued'}`;
    case 'emergency_sos':
      return `EMERGENCY SOS · ${p.display_name || 'Operative'} triggered an alert`;
    default: {
      const raw = p.message || p.title;
      if (raw) return String(raw);
      return event.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
}

export const EventFeed = memo(function EventFeed({
  events,
  maxEvents = 1,
  serverNow,
}: EventFeedProps) {
  const { tokens } = useTheme();
  const nowMs = serverNow ?? Date.now();

  // Deduplicate repeated alerts & auto-expire noisy lifecycle/ping echoes after 12s
  const filtered: GameEvent[] = [];
  const seenKeys = new Set<string>();
  for (const ev of events) {
    const normalizedType =
      ev.type === 'game_started' || ev.type === 'game_live' ? 'match_lifecycle' : ev.type;
    const text = formatEventText(ev);
    const dedupKey = `${normalizedType}:${text}`;
    if (seenKeys.has(dedupKey)) continue;

    if (EPHEMERAL_EVENT_TYPES.has(ev.type) && ev.created_at) {
      const ageMs = nowMs - Date.parse(ev.created_at);
      if (Number.isFinite(ageMs) && ageMs > 12000) {
        continue;
      }
    }

    seenKeys.add(dedupKey);
    filtered.push(ev);
    if (filtered.length >= maxEvents) break;
  }

  if (filtered.length === 0) return null;

  return (
    <View style={styles.container}>
      {filtered.map((ev) => {
        const iconInfo = getEventIcon(ev.type);
        const text = formatEventText(ev);

        return (
          <View
            key={ev.id}
            style={[
              styles.item,
              {
                backgroundColor: 'rgba(13, 17, 26, 0.90)',
                borderColor: tokens.colors.border,
                borderLeftColor: iconInfo.color,
                borderRadius: tokens.radii.button,
              },
            ]}
          >
            {iconInfo.library === 'ionic' ? (
              <Ionicons color={iconInfo.color} name={iconInfo.icon as any} size={14} />
            ) : (
              <MaterialCommunityIcons
                color={iconInfo.color}
                name={iconInfo.icon as any}
                size={14}
              />
            )}
            <Text
              numberOfLines={1}
              variant="body"
              style={[styles.text, { color: tokens.colors.text }]}
            >
              {text}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderLeftWidth: 3,
    shadowColor: colors.backgroundDark,
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
});
