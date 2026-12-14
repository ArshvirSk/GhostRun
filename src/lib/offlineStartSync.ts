import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OfflineMatchBundle, OfflineTagRecord } from './offlineStartSyncCore';

export * from './offlineStartSyncCore';

const STORAGE_KEY_ACTIVE_OFFLINE_ROUND = 'ghostrun.active_offline_round_v1';

export async function saveOfflineBundle(bundle: OfflineMatchBundle): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_ACTIVE_OFFLINE_ROUND, JSON.stringify(bundle));
  } catch {
    // Non-fatal persistence safeguard
  }
}

export async function loadActiveOfflineBundle(): Promise<OfflineMatchBundle | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY_ACTIVE_OFFLINE_ROUND);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineMatchBundle;
    if (!parsed || parsed.version !== 1 || !parsed.gameId || !parsed.code) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function appendOfflineTag(
  record: OfflineTagRecord,
): Promise<OfflineMatchBundle | null> {
  const existing = await loadActiveOfflineBundle();
  if (!existing) return null;

  const prior = Array.isArray(existing.offlineTags) ? existing.offlineTags : [];
  // Deduplicate identical target name within 30s
  const duplicate = prior.some(
    (t) =>
      t.targetName.toLowerCase() === record.targetName.toLowerCase() &&
      Math.abs(t.taggedAtMs - record.taggedAtMs) < 30_000,
  );
  if (duplicate) return existing;

  const updated: OfflineMatchBundle = {
    ...existing,
    offlineTags: [record, ...prior],
  };
  await saveOfflineBundle(updated);
  return updated;
}

export async function clearOfflineBundle(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY_ACTIVE_OFFLINE_ROUND);
  } catch {
    // Ignore cleanup errors
  }
}
