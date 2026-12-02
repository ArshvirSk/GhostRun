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
 * Built-in tactical release notes for v2.9.23
 */
export const LOCAL_PATCH_NOTES: PatchNotesPayload = {
  version: '2.9.23',
  release_date: '2026-11-24',
  title: "What's New",
  subtitle: 'Discord updates, colorblind maps, and audio improvements',
  highlights: [
    {
      id: 'discord-int',
      title: 'Discord Updates',
      description: 'Automatically sends lobby links, match results, and safety alerts to your Discord channel without sharing GPS locations.',
      category: 'tactical',
    },
    {
      id: 'a11y-radar',
      title: 'Colorblind Map Themes',
      description: 'Tuned map palettes for Protanopia, Deuteranopia, and Tritanopia, plus high-contrast mode for bright sunlight.',
      category: 'tactical',
    },
    {
      id: 'admin-config',
      title: 'Community Modes & Safety',
      description: 'Reliable hosting controls and instant safety alerts keep community outdoor games running smoothly.',
      category: 'safety',
    },
    {
      id: 'audio-immersion',
      title: 'Voice Cues & Watch Support',
      description: 'Clear audio ping alerts, smoother GPS tracking, and Wear OS companion watch support.',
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
