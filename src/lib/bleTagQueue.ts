import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  enqueuePendingBleTagPure,
  shouldQueueBleTagFailure,
  type BleWitnessPayload,
  type QueuedBleTagItem,
} from './bleMeshCore';

const STORAGE_KEY_PENDING_BLE_TAGS = 'ghostrun.pending_ble_tags_v1';
const MAX_PENDING_TAG_AGE_MS = 10 * 60 * 1000;

let inMemoryTags: QueuedBleTagItem[] = [];
let loadedFromDisk = false;
let isDrainingTags = false;

async function ensureLoaded(): Promise<QueuedBleTagItem[]> {
  if (loadedFromDisk) return inMemoryTags;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_PENDING_BLE_TAGS);
    inMemoryTags = raw ? (JSON.parse(raw) as QueuedBleTagItem[]) : [];
  } catch {
    inMemoryTags = [];
  }
  loadedFromDisk = true;
  return inMemoryTags;
}

async function persistTags(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_PENDING_BLE_TAGS, JSON.stringify(inMemoryTags));
  } catch {
    // Non-fatal storage safeguard
  }
}

export async function enqueuePendingBleTag(
  gameId: string,
  witness: BleWitnessPayload,
): Promise<boolean> {
  if (!gameId || !witness.target_player_id) return false;
  await ensureLoaded();
  const item: QueuedBleTagItem = {
    id: `${gameId}:${witness.target_player_id}:${Date.now()}`,
    gameId,
    witness,
    queuedAtMs: Date.now(),
    attempts: 0,
  };
  const { queue, added } = enqueuePendingBleTagPure(inMemoryTags, item);
  inMemoryTags = queue;
  if (added) await persistTags();
  return added;
}

export async function getPendingBleTagCount(gameId?: string): Promise<number> {
  await ensureLoaded();
  const now = Date.now();
  const active = inMemoryTags.filter((t) => now - t.queuedAtMs <= MAX_PENDING_TAG_AGE_MS);
  if (!gameId) return active.length;
  return active.filter((t) => t.gameId === gameId).length;
}

export async function drainPendingBleTags(
  gameId: string,
  submitFn: (witness: BleWitnessPayload) => Promise<{ ok: boolean; error?: string }>,
): Promise<{ synced: number; remaining: number }> {
  if (!gameId || isDrainingTags) return { synced: 0, remaining: 0 };
  isDrainingTags = true;
  try {
    await ensureLoaded();
    const now = Date.now();
    inMemoryTags = inMemoryTags.filter((t) => now - t.queuedAtMs <= MAX_PENDING_TAG_AGE_MS);

    const others: QueuedBleTagItem[] = [];
    const candidates: QueuedBleTagItem[] = [];
    for (const item of inMemoryTags) {
      if (item.gameId === gameId) candidates.push(item);
      else others.push(item);
    }
    if (candidates.length === 0) {
      return { synced: 0, remaining: 0 };
    }

    let synced = 0;
    const retry: QueuedBleTagItem[] = [];
    for (let i = 0; i < candidates.length; i++) {
      const item = candidates[i];
      try {
        const res = await submitFn(item.witness);
        if (res.ok) {
          synced += 1;
        } else if (shouldQueueBleTagFailure(res.error) && item.attempts < 5) {
          retry.push({ ...item, attempts: item.attempts + 1 }, ...candidates.slice(i + 1));
          break;
        }
      } catch (err: any) {
        if (shouldQueueBleTagFailure(err?.message) && item.attempts < 5) {
          retry.push({ ...item, attempts: item.attempts + 1 }, ...candidates.slice(i + 1));
          break;
        }
      }
    }

    inMemoryTags = [...others, ...retry];
    await persistTags();
    return { synced, remaining: retry.length };
  } finally {
    isDrainingTags = false;
  }
}

export async function clearPendingBleTags(gameId?: string): Promise<void> {
  await ensureLoaded();
  inMemoryTags = gameId ? inMemoryTags.filter((t) => t.gameId !== gameId) : [];
  await persistTags();
}
