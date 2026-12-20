/**
 * NF-07 Team Radio & NF-08 Moderation Engine
 *
 * Provides team-isolated radio comms, tactical quick chips,
 * rate limiting guards, message sanitization, and blocklist filtering.
 */

export const MAX_RADIO_MESSAGE_LENGTH = 200;
export const RADIO_MIN_INTERVAL_MS = 1000; // 1 msg/sec
export const RADIO_MAX_PER_MINUTE = 20;
export const MAX_VOICE_CLIP_SECONDS = 8;
export const DEFAULT_VOICE_WAVEFORM: readonly number[] = [
  0.25, 0.55, 0.85, 0.45, 0.9, 0.65, 0.35, 0.75, 0.5, 0.3,
];

export interface RadioQuickChip {
  id: string;
  label: string;
  intent: 'danger' | 'warning' | 'safe' | 'neutral';
}

export const RADIO_QUICK_CHIPS: readonly RadioQuickChip[] = [
  { id: 'hunter_nearby', label: 'Hunter nearby!', intent: 'danger' },
  { id: 'safe', label: "I'm safe", intent: 'safe' },
  { id: 'on_the_move', label: 'On the move', intent: 'neutral' },
  { id: 'need_help', label: 'Need help', intent: 'warning' },
  { id: 'regroup', label: 'Regroup', intent: 'neutral' },
  { id: 'clear_area', label: 'Clear area', intent: 'safe' },
] as const;

export interface TeamMessage {
  id: string;
  game_id: string;
  team: 'runner' | 'hunter' | string;
  sender_player_id: string;
  sender_user_id: string;
  sender_name: string;
  kind: 'text' | 'chip' | 'system' | 'voice';
  body: string;
  audio_url?: string | null;
  audio_duration_s?: number | null;
  waveform?: number[] | null;
  created_at: string;
}

/** Normalizes an amplitude waveform array to 10 clamped bars between 0.15 and 1.0. */
export function normalizeVoiceWaveform(samples: unknown): number[] {
  if (!Array.isArray(samples) || samples.length === 0) {
    return [...DEFAULT_VOICE_WAVEFORM];
  }
  const normalized = samples.slice(0, 12).map((v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.35;
    return Math.max(0.15, Math.min(1, Number(n.toFixed(2))));
  });
  while (normalized.length < 10) {
    normalized.push(DEFAULT_VOICE_WAVEFORM[normalized.length % DEFAULT_VOICE_WAVEFORM.length]);
  }
  return normalized.slice(0, 10);
}

/** Validates push-to-talk audio payload before dispatching RPC. */
export function validateVoicePayload(
  audioUrl: string,
  durationS: number,
): {
  ok: boolean;
  durationS: number;
  error?: string;
} {
  if (!audioUrl || !/^https:\/\/.+/.test(audioUrl.trim())) {
    return { ok: false, durationS: 0, error: 'Voice note upload URL must be HTTPS.' };
  }
  const clamped = Math.max(1, Math.min(MAX_VOICE_CLIP_SECONDS, Math.round(durationS)));
  if (!Number.isFinite(durationS) || durationS < 0.4) {
    return { ok: false, durationS: 0, error: 'Hold push-to-talk a little longer to send.' };
  }
  return { ok: true, durationS: clamped };
}

/** Formats duration in M:SS for voice note bubbles. */
export function formatVoiceDuration(seconds?: number | null): string {
  const s = Math.max(1, Math.min(MAX_VOICE_CLIP_SECONDS, Math.round(seconds || 1)));
  return `0:0${s}`;
}

/** Returns current epoch timestamp in ms. */
export function getNowMs(): number {
  return Date.now();
}

// Basic profane words filter list for field comms
const BLOCKED_WORDS = [
  'fuck',
  'shit',
  'asshole',
  'bitch',
  'cunt',
  'dick',
  'nigger',
  'faggot',
  'whore',
  'bastard',
  'slut',
];

/**
 * Finds a quick chip by ID.
 */
export function getRadioQuickChip(id: string): RadioQuickChip | undefined {
  return RADIO_QUICK_CHIPS.find((c) => c.id === id);
}

/**
 * Returns true if an ID matches an approved canonical tactical chip.
 */
export function isRadioQuickChip(id: string): boolean {
  return RADIO_QUICK_CHIPS.some((c) => c.id === id);
}

/**
 * Checks if a message body passes sanity and basic moderation rules.
 */
export function sanitizeRadioMessage(raw: string): {
  cleanText: string;
  isValid: boolean;
  isCensored: boolean;
  error?: string;
} {
  if (!raw || typeof raw !== 'string') {
    return { cleanText: '', isValid: false, isCensored: false, error: 'Empty message' };
  }

  const trimmed = raw.trim();
  if (trimmed.length < 1) {
    return { cleanText: '', isValid: false, isCensored: false, error: 'Message cannot be empty' };
  }
  if (trimmed.length > MAX_RADIO_MESSAGE_LENGTH) {
    return {
      cleanText: trimmed.slice(0, MAX_RADIO_MESSAGE_LENGTH),
      isValid: false,
      isCensored: false,
      error: `Message exceeds ${MAX_RADIO_MESSAGE_LENGTH} characters`,
    };
  }

  let clean = trimmed;
  let isCensored = false;

  for (const word of BLOCKED_WORDS) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    if (regex.test(clean)) {
      clean = clean.replace(regex, '*'.repeat(word.length));
      isCensored = true;
    }
  }

  return {
    cleanText: clean,
    isValid: true,
    isCensored,
  };
}

/**
 * Evaluates rate limit against recent timestamps.
 * Rule: max 1 per second, max 20 per 60 seconds.
 */
export function checkRadioRateLimit(
  recentTimestamps: number[],
  now = Date.now(),
): { allowed: boolean; reason?: 'second' | 'minute'; waitMs: number } {
  // Sort descending
  const sorted = [...recentTimestamps].sort((a, b) => b - a);

  // Check 1-second burst
  if (sorted.length > 0) {
    const elapsedSinceLast = now - sorted[0];
    if (elapsedSinceLast < RADIO_MIN_INTERVAL_MS) {
      return {
        allowed: false,
        reason: 'second',
        waitMs: RADIO_MIN_INTERVAL_MS - elapsedSinceLast,
      };
    }
  }

  // Check 60-second window
  const inWindow = sorted.filter((t) => now - t < 60000);
  if (inWindow.length >= RADIO_MAX_PER_MINUTE) {
    const oldestInWindow = inWindow[inWindow.length - 1];
    const waitMs = 60000 - (now - oldestInWindow);
    return {
      allowed: false,
      reason: 'minute',
      waitMs: Math.max(waitMs, 1000),
    };
  }

  return { allowed: true, waitMs: 0 };
}

/**
 * Filters out messages sent by blocked users.
 */
export function filterBlockedMessages(
  messages: TeamMessage[],
  blockedUserIds: Set<string>,
): TeamMessage[] {
  if (!blockedUserIds || blockedUserIds.size === 0) return messages;
  return messages.filter((m) => !blockedUserIds.has(m.sender_user_id));
}

/**
 * Filters out messages that have been reported by the local user.
 */
export function filterReportedMessages(
  messages: TeamMessage[],
  reportedMessageIds: Set<string>,
): TeamMessage[] {
  if (!reportedMessageIds || reportedMessageIds.size === 0) return messages;
  return messages.filter((m) => !reportedMessageIds.has(m.id));
}

/**
 * Builds a structured TeamMessage for a tactical quick chip.
 */
export function buildRadioChipMessage(params: {
  gameId: string;
  team: string;
  playerId: string;
  userId: string;
  userName: string;
  chipId: string;
  id?: string;
  createdAt?: string;
}): TeamMessage | null {
  const chip = getRadioQuickChip(params.chipId);
  if (!chip) return null;

  return {
    id: params.id ?? `chip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    game_id: params.gameId,
    team: params.team,
    sender_player_id: params.playerId,
    sender_user_id: params.userId,
    sender_name: params.userName,
    kind: 'chip',
    body: chip.label,
    created_at: params.createdAt ?? new Date().toISOString(),
  };
}
