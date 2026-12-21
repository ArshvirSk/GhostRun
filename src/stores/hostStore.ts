import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAllModifiers, getAllRoles, getModeModule } from '../modes/registry';
import {
  getIndoorBuildingFallbackMode,
  isModeCompatibleWithIndoorBuilding,
} from '../lib/areaCompatibility';

export const LAST_LOCATION_KEY = '@ghostrun:last_location_coords';

export type PresetType = 'casual' | 'standard' | 'hardcore' | 'blackout' | 'custom';
export type BoundaryPenalty = 'warn' | 'extra_ping' | 'reveal_live' | 'auto_tag';

export interface HostRulesState {
  headStartS: number;
  durationS: number;
  pingIntervalS: number;
  tagRadiusM: number;
  boundaryGraceS: number;
  boundaryPenalty: BoundaryPenalty;
  curfewMinutes: number | null;
  endRallyS?: number;
}

export interface HostState {
  // Step 1: Mode
  mode: string;
  setMode: (modeId: string) => void;

  // Step 2: Rules & Presets
  preset: PresetType;
  rules: HostRulesState;
  modeParams: Record<string, any>;
  applyPreset: (preset: PresetType) => void;
  setRule: <K extends keyof HostRulesState>(key: K, value: HostRulesState[K]) => void;
  setModeParam: (namespace: string, key: string, value: any) => void;

  // Step 3: Extras (Modifiers & Roles)
  selectedModifiers: string[];
  selectedRoles: string[];
  toggleModifier: (modId: string) => void;
  toggleRole: (roleId: string) => void;

  // Step 4: Area, 3D Indoor Floor Bounds & Placements
  center: [number, number]; // [lng, lat]
  centerMode: 'my_location' | 'custom';
  radius: number;
  placements: Record<string, [number, number]>; // kind -> [lng, lat]
  isPublic: boolean;
  launchSchedule: {
    mode: 'now' | 'later';
    scheduledAtIso: string | null;
    label: string;
  };
  indoor3d: {
    enabled: boolean;
    minFloor: number;
    maxFloor: number;
    floorHeightM: number;
    sameFloorLock: boolean;
    tarePressureHpa: number | null;
    footprint: [number, number][] | null;
    buildingName: string | null;
  };
  setCenter: (center: [number, number], mode?: 'my_location' | 'custom') => void;
  setRadius: (radius: number) => void;
  setPlacement: (kind: string, coords: [number, number]) => void;
  clearPlacement: (kind: string) => void;
  setIsPublic: (isPublic: boolean) => void;
  setLaunchSchedule: (schedule: {
    mode: 'now' | 'later';
    scheduledAtIso: string | null;
    label: string;
  }) => void;
  setIndoor3d: (
    patch: Partial<{
      enabled: boolean;
      minFloor: number;
      maxFloor: number;
      floorHeightM: number;
      sameFloorLock: boolean;
      tarePressureHpa: number | null;
      footprint: [number, number][] | null;
      buildingName: string | null;
    }>,
  ) => void;

  // Build Payload
  buildCreateGamePayload: () => {
    mode: string;
    lat: number;
    lng: number;
    radius_m: number;
    settings: {
      head_start_s: number;
      duration_s: number;
      ping_interval_s: number;
      tag_radius_m: number;
      boundary_grace_s: number;
      boundary_penalty: BoundaryPenalty;
      is_public?: boolean;
      roles?: string[];
      modifiers?: string[];
      mode_params: Record<string, any>;
    };
  };

  // Reset
  reset: () => void;
}

export const PRESET_VALUES: Record<
  'casual' | 'standard' | 'hardcore' | 'blackout',
  HostRulesState
> = {
  casual: {
    headStartS: 240,
    durationS: 3600,
    pingIntervalS: 90,
    tagRadiusM: 25,
    boundaryGraceS: 45,
    boundaryPenalty: 'warn',
    curfewMinutes: null,
    endRallyS: 0,
  },
  standard: {
    headStartS: 180,
    durationS: 2700,
    pingIntervalS: 150,
    tagRadiusM: 20,
    boundaryGraceS: 30,
    boundaryPenalty: 'warn',
    curfewMinutes: null,
    endRallyS: 0,
  },
  hardcore: {
    headStartS: 90,
    durationS: 1800,
    pingIntervalS: 240,
    tagRadiusM: 15,
    boundaryGraceS: 15,
    boundaryPenalty: 'extra_ping',
    curfewMinutes: null,
    endRallyS: 0,
  },
  blackout: {
    headStartS: 60,
    durationS: 1500,
    pingIntervalS: 90,
    tagRadiusM: 15,
    boundaryGraceS: 15,
    boundaryPenalty: 'reveal_live',
    curfewMinutes: null,
    endRallyS: 0,
  },
};

const DEFAULT_CENTER: [number, number] = [77.209, 28.6139];

export const useHostStore = create<HostState>((set, get) => ({
  mode: 'outbreak_horde',
  preset: 'standard',
  rules: { ...PRESET_VALUES.standard },
  modeParams: {
    outbreak_horde: {
      initial_health_s: 360,
      antidote_boost_hp: 65,
      drift_velocity_mps: 0.6,
      ranged_health: false,
      recharge_speed_s: 40,
    },
  },
  selectedModifiers: [],
  selectedRoles: [],
  center: DEFAULT_CENTER,
  centerMode: 'my_location',
  radius: 600,
  placements: {},
  isPublic: false,
  launchSchedule: { mode: 'now', scheduledAtIso: null, label: 'Start Immediately' },
  indoor3d: {
    enabled: false,
    minFloor: 0,
    maxFloor: 4,
    floorHeightM: 3.3,
    sameFloorLock: true,
    tarePressureHpa: null,
    footprint: null,
    buildingName: null,
  },

  setMode: (modeId: string) => {
    const mod = getModeModule(modeId);
    if (!mod) return;

    // Prune modifiers and roles incompatible with new mode
    const currentModifiers = get().selectedModifiers;
    const currentRoles = get().selectedRoles;
    const validModifiers = currentModifiers.filter((mId) => {
      const mMod = getModeModule(mId);
      return mMod ? mMod.compatibleWith.includes(modeId) : false;
    });
    const validRoles = currentRoles.filter((rId) => {
      const rMod = getModeModule(rId);
      return rMod ? rMod.compatibleWith.includes(modeId) : false;
    });

    // Default mode params for special modes
    const nextModeParams: Record<string, any> = {};
    if (modeId === 'outbreak_horde') {
      nextModeParams.outbreak_horde = {
        initial_health_s: 360,
        antidote_boost_hp: 65,
        drift_velocity_mps: 0.6,
        ranged_health: false,
        recharge_speed_s: 40,
        zombie_lottery: false,
        powerups_enabled: false,
      };
    } else if (modeId === 'ghost_duel') {
      nextModeParams.ghost_duel = { variant: 'time_trial' };
    } else if (modeId === 'territory_pulse') {
      nextModeParams.territory_pulse = { pulse_interval_s: 90, dominance_pct: 70 };
    } else if (modeId === 'jailbreak') {
      nextModeParams.jailbreak = {
        jail_radius_m: 10,
        auto_release_s: 300,
        release_hold_s: 10,
        release_radius_m: 10,
      };
    } else if (modeId === 'pinpoint') {
      nextModeParams.pinpoint = {
        radius_meters: 500,
        photo_source: 'scout_and_swap',
        total_rounds: 3,
        round_duration_s: 180,
        drops: [],
      };
    }

    set({
      mode: modeId,
      selectedModifiers: validModifiers,
      selectedRoles: validRoles,
      modeParams: nextModeParams,
      placements: {}, // reset placements when mode switches
      rules: {
        ...get().rules,
        headStartS:
          modeId === 'ghost_duel' || modeId === 'pinpoint' ? 0 : get().rules.headStartS || 180,
      },
    });
  },

  applyPreset: (presetKey: PresetType) => {
    if (presetKey === 'custom') {
      set({ preset: 'custom' });
      return;
    }
    const template = PRESET_VALUES[presetKey];
    const currentMode = get().mode;
    set({
      preset: presetKey,
      rules: {
        ...template,
        headStartS:
          currentMode === 'ghost_duel' || currentMode === 'pinpoint' ? 0 : template.headStartS,
      },
    });
  },

  setRule: (key, value) => {
    set((state) => ({
      preset: 'custom',
      rules: {
        ...state.rules,
        [key]: value,
      },
    }));
  },

  setModeParam: (namespace: string, key: string, value: any) => {
    set((state) => ({
      preset: 'custom',
      modeParams: {
        ...state.modeParams,
        [namespace]: {
          ...(state.modeParams[namespace] || {}),
          [key]: value,
        },
      },
    }));
  },

  toggleModifier: (modId: string) => {
    set((state) => {
      const exists = state.selectedModifiers.includes(modId);
      return {
        selectedModifiers: exists
          ? state.selectedModifiers.filter((id) => id !== modId)
          : [...state.selectedModifiers, modId],
      };
    });
  },

  toggleRole: (roleId: string) => {
    set((state) => {
      const exists = state.selectedRoles.includes(roleId);
      return {
        selectedRoles: exists
          ? state.selectedRoles.filter((id) => id !== roleId)
          : [...state.selectedRoles, roleId],
      };
    });
  },

  setCenter: (center: [number, number], mode = 'custom') => {
    set({ center, centerMode: mode });
  },

  setRadius: (radius: number) => {
    const clamped = Math.min(2000, Math.max(100, Math.round(radius)));
    set({ radius: clamped });
  },

  setPlacement: (kind: string, coords: [number, number]) => {
    set((state) => ({
      placements: {
        ...state.placements,
        [kind]: coords,
      },
    }));
  },

  clearPlacement: (kind: string) => {
    set((state) => {
      const next = { ...state.placements };
      delete next[kind];
      return { placements: next };
    });
  },

  setIsPublic: (isPublic: boolean) => {
    set({ isPublic });
  },

  setLaunchSchedule: (launchSchedule) => set({ launchSchedule }),

  setIndoor3d: (patch) =>
    set((state) => ({
      indoor3d: { ...state.indoor3d, ...patch },
    })),

  buildCreateGamePayload: () => {
    const state = get();
    const effectiveMode =
      state.indoor3d.enabled && !isModeCompatibleWithIndoorBuilding(state.mode)
        ? getIndoorBuildingFallbackMode(state.mode)
        : state.mode;
    const isGhostDuel = effectiveMode === 'ghost_duel';
    const isPinpoint = effectiveMode === 'pinpoint';

    const modeParamsCombined: Record<string, any> = {
      ...state.modeParams,
    };

    // Prune parameters belonging to unselected modifiers or roles so inactive extras don't pollute mode_params
    for (const mod of getAllModifiers()) {
      if (!state.selectedModifiers.includes(mod.id)) {
        delete modeParamsCombined[mod.id];
      }
    }
    for (const role of getAllRoles()) {
      if (!state.selectedRoles.includes(role.id)) {
        delete modeParamsCombined[role.id];
      }
    }

    if (typeof modeParamsCombined.shrinking_zone?.stages === 'string') {
      const stages = modeParamsCombined.shrinking_zone.stages
        .split(',')
        .map((n: string) => Number(n.trim()))
        .filter((n: number) => Number.isFinite(n));
      if (stages.length >= 2) {
        modeParamsCombined.shrinking_zone = {
          ...modeParamsCombined.shrinking_zone,
          stages,
        };
      }
    }

    if (state.rules.curfewMinutes) {
      modeParamsCombined.safety = {
        curfew_at: new Date(Date.now() + state.rules.curfewMinutes * 60 * 1000).toISOString(),
      };
    }

    if (state.mode === 'territory_pulse' && !modeParamsCombined.territory_pulse) {
      modeParamsCombined.territory_pulse = { pulse_interval_s: 90, dominance_pct: 70 };
    }

    if (effectiveMode === 'ghost_duel' && !modeParamsCombined.ghost_duel) {
      modeParamsCombined.ghost_duel = { variant: 'time_trial' };
    }

    if (effectiveMode === 'jailbreak' && !modeParamsCombined.jailbreak) {
      modeParamsCombined.jailbreak = {
        jail_radius_m: 10,
        auto_release_s: 300,
        release_hold_s: 10,
        release_radius_m: 10,
      };
    }

    if (state.preset === 'blackout') {
      modeParamsCombined.difficulty = 'blackout';
      modeParamsCombined.blackout = true;
      modeParamsCombined.radar_only = true;
      modeParamsCombined.locked_map = true;
    } else {
      modeParamsCombined.difficulty = state.preset;
    }

    if ((state.rules.endRallyS ?? 0) > 0) {
      modeParamsCombined.end_rally_s = state.rules.endRallyS;
    }

    if (state.indoor3d.enabled) {
      modeParamsCombined.indoor_3d = {
        enabled: true,
        min_floor: state.indoor3d.minFloor,
        max_floor: state.indoor3d.maxFloor,
        floor_height_m: state.indoor3d.floorHeightM,
        same_floor_lock: state.indoor3d.sameFloorLock,
        ...(state.indoor3d.tarePressureHpa !== null
          ? { tare_pressure_hpa: state.indoor3d.tarePressureHpa }
          : {}),
        ...(state.indoor3d.footprint && state.indoor3d.footprint.length >= 3
          ? { footprint: state.indoor3d.footprint }
          : {}),
        ...(state.indoor3d.buildingName ? { building_name: state.indoor3d.buildingName } : {}),
      };
    }

    if (state.launchSchedule.mode === 'later' && state.launchSchedule.scheduledAtIso) {
      modeParamsCombined.scheduled_at = state.launchSchedule.scheduledAtIso;
    }

    return {
      mode: effectiveMode,
      lat: state.center[1],
      lng: state.center[0],
      radius_m: state.radius,
      settings: {
        head_start_s: isGhostDuel || isPinpoint ? 0 : state.rules.headStartS,
        duration_s: state.rules.durationS,
        ping_interval_s: state.rules.pingIntervalS,
        tag_radius_m: state.rules.tagRadiusM,
        boundary_grace_s: state.rules.boundaryGraceS,
        boundary_penalty: state.rules.boundaryPenalty,
        is_public: state.isPublic,
        ...(state.selectedRoles.length > 0 ? { roles: state.selectedRoles } : {}),
        ...(state.selectedModifiers.length > 0 ? { modifiers: state.selectedModifiers } : {}),
        mode_params: modeParamsCombined,
      },
    };
  },

  reset: () => {
    set({
      mode: 'classic_chase',
      preset: 'standard',
      rules: { ...PRESET_VALUES.standard },
      modeParams: {},
      selectedModifiers: [],
      selectedRoles: [],
      center: DEFAULT_CENTER,
      centerMode: 'my_location',
      radius: 600,
      placements: {},
      isPublic: false,
      launchSchedule: { mode: 'now', scheduledAtIso: null, label: 'Start Immediately' },
      indoor3d: {
        enabled: false,
        minFloor: 0,
        maxFloor: 4,
        floorHeightM: 3.3,
        sameFloorLock: true,
        tarePressureHpa: null,
        footprint: null,
        buildingName: null,
      },
    });
  },
}));

// Hydrate cached GPS coordinates into store on boot
AsyncStorage.getItem(LAST_LOCATION_KEY)
  .then((stored) => {
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length === 2 && typeof parsed[0] === 'number') {
          const current = useHostStore.getState().center;
          if (current[0] === DEFAULT_CENTER[0] && current[1] === DEFAULT_CENTER[1]) {
            useHostStore.getState().setCenter(parsed as [number, number], 'my_location');
          }
        }
      } catch {}
    }
  })
  .catch(() => {});
