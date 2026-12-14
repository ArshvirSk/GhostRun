/**
 * GhostRun Tactical Patch Notes & Dynamic What's New Engine
 *
 * Provides version comparison, remote patch note resolution,
 * and display triggers for in-app tactical debrief announcements.
 */

export interface PatchNoteItem {
  id: string;
  title: string;
  description: string;
  category?: 'mode' | 'tactical' | 'audio' | 'safety' | 'perf';
}

export interface PatchNotesPayload {
  version: string;
  release_date: string;
  title: string;
  subtitle: string;
  highlights: PatchNoteItem[];
}

/**
 * Built-in tactical release notes for v2.9.24
 */
export const LOCAL_PATCH_NOTES: PatchNotesPayload = {
  version: '2.9.24',
  release_date: '2026-12-03',
  title: "What's New",
  subtitle: 'Interactive holographic badges, Badges Hub, and streamlined UI',
  highlights: [
    {
      id: 'holo-badges',
      title: '3D Volume Hologram Badges',
      description:
        'Inspect unlocked badges on a tiltable 3D Volume Hologram card and share them directly.',
      category: 'tactical',
    },
    {
      id: 'badges-hub',
      title: 'Dedicated Badges Screen',
      description: 'Browse all tactical achievements by category with real-time unlock sync.',
      category: 'tactical',
    },
    {
      id: 'minimal-hud',
      title: 'Streamlined Play Hub',
      description: 'Cleaner top header, elongated Friends pill, and minimal sheet animations.',
      category: 'perf',
    },
    {
      id: 'audio-immersion',
      title: 'Voice Cues & Watch Support',
      description:
        'Clear audio ping alerts, smoother GPS tracking, and Wear OS companion watch support.',
      category: 'audio',
    },
  ],
};

/**
 * Compares two semantic version strings
 * Returns true if vA > vB
 */
export function isVersionNewer(vA: string, vB: string): boolean {
  if (!vB) return true;
  if (!vA) return false;

  const parse = (v: string) => v.split('.').map((p) => parseInt(p, 10) || 0);
  const partsA = parse(vA);
  const partsB = parse(vB);

  for (let i = 0; i < Math.max(partsA.length, partsB.length); i++) {
    const a = partsA[i] || 0;
    const b = partsB[i] || 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

/**
 * Determines whether the "What's New" modal should be presented to the user
 */
export function shouldDisplayPatchNotes(params: {
  currentVersion: string;
  lastSeenVersion: string | null;
  patchNotes?: PatchNotesPayload;
}): boolean {
  const notes = params.patchNotes || LOCAL_PATCH_NOTES;
  if (!notes || !Array.isArray(notes.highlights) || notes.highlights.length === 0) {
    return false;
  }

  // If user has never seen any patch notes, show them
  if (!params.lastSeenVersion) {
    return true;
  }

  // Show if the available patch notes are strictly newer than the last acknowledged version
  return isVersionNewer(notes.version, params.lastSeenVersion);
}
