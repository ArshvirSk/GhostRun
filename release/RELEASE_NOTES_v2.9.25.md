# GhostRun Release Notes — Wave v2.9.25

**Release:** `v2.9.25`  
**Version Code:** `40`  
**Target Environment:** Android Standalone APK & Play App Bundle (`.aab`)  
**Previous Release:** `v2.9.24` (`versionCode: 39`)

---

## Summary

`v2.9.25` is a polish, reliability, and showcase-parity release following end-to-end dual-device Android QA (`SM_M566B` & `SM_M146B`) across all 9 base modes, 5 modifiers, and 3 covert roles. It resolves lobby launch friction, HUD toast noise, Host Wizard validation errors, result-card truncation, and brings the companion website, Contra showcase slides, and release binaries into sync.

---

## Key Changes in v2.9.25

### 1. Gameplay, Lobby & Live HUD Fixes
- **Solo `Pinpoint` Launch Parity (`app/lobby/[id].tsx` + `20261221000000_pinpoint_solo_start.sql`):** Single-player `Pinpoint` sessions (`min_players: 1`) can now start cleanly from the Lobby without requiring two opposing squads or falsely displaying an `"At least 2 players needed to start"` banner.
- **Operator Role Controls in Lobby (`app/lobby/[id].tsx`):** Wired `set_player_remote` to `PlayerRow` (`Make Remote` / `Revoke Remote`), added self `Be Operator` / `Go Field` toggles, and enabled `flexWrap: 'wrap'` on squad action rows so controls never overflow horizontally.
- **Live HUD Alert Filtering (`src/game-shell/EventFeed.tsx`):** Filtered pre-match lobby telemetry events (`ready_changed`, `team_changed`, `player_joined`, `player_ready`, `route_sharing_changed`, etc.) out of the active in-match `EventFeed` banner.

### 2. UI Polish & Onboarding Fixes
- **Play Hub CTA Visibility (`app/(tabs)/play.tsx`):** Tightened header and card vertical spacing so `Host a game` and `Join with a code` remain clearly visible above the floating bottom navigation pill on initial launch (Dark & Light).
- **Host Wizard Compatibility & Error Visibility (`app/host/review.tsx`, `src/lib/modeRegistry.ts`, `src/modes/vip/index.ts`):** Aligned `VIP Escort` mode compatibility (`classic_chase`, `outbreak_horde` — removed incompatible `tag_hunt`), and pinned Step 5 server/validation error cards directly above the sticky action dock.
- **Result Card Layout (`app/result/[id].tsx`):** Replaced awkward `"EXTRACT\nED"` mid-word wrapping on Outbreak Horde defeats with single-line `INFECTED` / `SURVIVED`, and expanded accolade icon badges (`minWidth: 46`) so `BRK` renders unclipped.
- **Briefing Tour & Password Recovery (`src/tour/TourPlayer.tsx`, `app/(onboarding)/reset-password.tsx`):** Anchored right-edge Tour map callouts cleanly inside viewport bounds and resolved the `/reset-password` null-URL infinite verification spinner.

### 3. Website, Privacy & Release Artifacts
- Updated companion website (`public/` & `docs/`), phone gallery captures, and [`docs/contra/`](file:///c:/ASK_Main/ASK/Projects/GhostRun/docs/contra) showcase slides to `v2.9.25` with map street layers blurred for location privacy.
- Shipped both signed `GhostRun-v2.9.25.apk` and Play App Bundle `GhostRun-v2.9.25.aab`.
