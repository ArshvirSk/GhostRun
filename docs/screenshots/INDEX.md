# GhostRun v2.9.24 End-to-End Screenshot Archive

Captured live on two physical Android devices (`RZGL30WT2EJ` / `SM_M566B` as `ALPHAOP` and `RZCWA2BC80T` / `SM_M146B` as `TEST101`) running `release/GhostRun-v2.9.24.apk` (`versionCode=39`), paired with headless Supabase companion operatives where modes or roles require 3–5+ participants.

## Folder Structure Overview

| Section | Path | Contents | Files |
| --- | --- | --- | ---: |
| Onboarding & Auth | [`00_onboarding_and_auth/`](00_onboarding_and_auth/) | `signin.png`, `reset-password.png` (recovery fallback), `briefing/` (hero + 4 tour beats), `signup/` (steps 1–3) | 10 |
| App Core Screens | [`01_app_screens/`](01_app_screens/) | `tabs/` (Play, Modes, Mode Details, You in dark/light), `modals_and_utilities/`, `social_and_progression/`, `world_and_trust/` | 33 |
| Host Wizard | [`02_host_wizard/`](02_host_wizard/) | Steps 1–5 (`01_mode.png` .. `05_review.png`) including Pinpoint drop step | 6 |
| All 9 Base Modes | [`03_modes/`](03_modes/) | End-to-end dual-phone & solo mode lifecycles (Lobby -> Countdown -> Live HUD / Ticks -> Result -> Replay) | 117 |
| Modifiers & Roles | [`04_modifiers_and_roles/`](04_modifiers_and_roles/) | All 5 live modifiers + all 3 secret roles (`operator`, `vip`, `double_agent`) | 41 |
| Website & App Bridge | [`05_website/`](05_website/) | Desktop (`1440x900`) & mobile (`390x844`) captures of Landing Hero, 5-screen gallery, Theme switcher, QR `/join`, `/safety`, `/privacy` | 12 |

---

## Mode-by-Mode Verification Summary

### Base Modes (`03_modes/`)

| Mode | Folder | Verified Session | Highlights Captured |
| --- | --- | --- | --- |
| Pinpoint | [`03_modes/pinpoint/`](03_modes/pinpoint/) | `KBG2` (2 phones) | QR & rules drawer, Phase 1 scout camera capture, Phase 2 clue align & capture (`+2627 PTS`, `9.6m`), alerts drawer, result & replay (26 files) |
| Ghost Duel | [`03_modes/ghost_duel/`](03_modes/ghost_duel/) | `G5GU` (`time_trial`), `9KMW` (`evade`), `Z7N3` (`mirror_chase`) | All 3 AI Ghost Duel variants end-to-end through countdown, live pursuit, ticks, result & replay (18 files) |
| Classic Chase | [`03_modes/classic_chase/`](03_modes/classic_chase/) | `87MF` (2 phones) | Runner (`host_runner/`) + Hunter (`hunter/`) lobbies, headstart, live HUD, tag attempt, result & replay (12 files) |
| Tag Hunt | [`03_modes/tag_hunt/`](03_modes/tag_hunt/) | `9JU5` (2 phones) | Runner (`host_runner/`) + Hunter (`hunter/`) lobbies, live chase, real proximity tag, result & replay (10 files) |
| Territory Pulse | [`03_modes/territory_pulse/`](03_modes/territory_pulse/) | `HU3D` (2 phones) | 7 radial sector zones (`CONTESTED [7]`), pulse capture ticks, result & replay (9 files) |
| Relay Heist | [`03_modes/relay_heist/`](03_modes/relay_heist/) | `PL48` (2 phones + 1 companion) | Extraction zone setup, carrier assignment (`YOU ARE THE PACKAGE CARRIER!`), live ticks, result & replay (11 files) |
| Assassin Ring | [`03_modes/assassin_ring/`](03_modes/assassin_ring/) | `VG4R` (2 phones + 1 companion) | Target dossier (`TARGET: TEST101`, `ELIMINATE PREY`), live HUD, tick, result & replay (10 files) |
| Outbreak Horde | [`03_modes/outbreak_horde/`](03_modes/outbreak_horde/) | `4PD2` (2 phones + 1 companion) | `BIO-LIFESPAN` timer, drifting antidote zones, `CLOAK`/`HASTE`/`DECOY` abilities, result & replay (10 files) |
| Jailbreak | [`03_modes/jailbreak/`](03_modes/jailbreak/) | `Q335` (2 phones + 3 companions) | Area jail pin setup, 5-player lobby, red dashed jail zone & padlock overlay, tick, result & replay (11 files) |

### Modifiers & Secret Roles (`04_modifiers_and_roles/`)

| Feature | Folder | Verified Session | Highlights Captured |
| --- | --- | --- | --- |
| All 5 Modifiers | [`04_modifiers_and_roles/modifiers/`](04_modifiers_and_roles/modifiers/) | `53PA` (2 phones on Tag Hunt) | Combined setup + live HUDs for `ai_gm`, `dead_drops`, `hot_cold` (`HEAT (6)`), `noise_meter` (`15 / 100`), `shrinking_zone` (`STAGE 1 ACTIVE (468M)`) |
| Operator | [`04_modifiers_and_roles/roles/operator/`](04_modifiers_and_roles/roles/operator/) | `ZLFP` / `93EE` (2 phones + 1 companion) | In-UI `Be Operator` & `Revoke Remote` lobby controls (`93EE`), `OPERATOR VIEW` / `SECTOR CENSUS` HUD, result & replay (12 files) |
| VIP Escort | [`04_modifiers_and_roles/roles/vip/`](04_modifiers_and_roles/roles/vip/) | `BDVL` (`Classic Chase`, 2 phones + 2 companions) | Runner VIP/Bodyguard `SWAP ROLE` HUD + Hunter HUD, tick, result & replay (11 files) |
| Double Agent | [`04_modifiers_and_roles/roles/double_agent/`](04_modifiers_and_roles/roles/double_agent/) | `ATZA` (`Tag Hunt`, 2 phones + 2 companions) | Hunter Double Agent (`DOUBLE AGENT POWERS` / `WHISPER TARGET`), Runner HUD, tick, result & replay (11 files) |

---

## UI/UX Findings Resolved & Re-Verified on Rebuilt APK

1. **Client vs Server `VIP Escort` Compatibility Mismatch (`src/lib/modeRegistry.ts`, `src/modes/vip/index.ts`, `app/host/review.tsx`):** Removed `'vip'` from `tag_hunt` compatibility to match Postgres `mode_catalogue()`, and pinned the Step 5 server error card above the bottom action dock (`TAG_HUNT_HAS_VIP_OPTION= False` verified on-device).
2. **Remote Operator Toggle Wired in `Lobby` (`app/lobby/[id].tsx`):** Wired `set_player_remote` to `PlayerRow` (`Make Remote` / `Revoke Remote`), added self `Be Operator` / `Go Field` controls, and added `flexWrap: 'wrap'` on action rows (`93EE` / `M84M` verified on-device).
3. **Outbreak Horde & Jailbreak Result Cards (`app/result/[id].tsx`):** Updated Outbreak Horde outcome to `INFECTED` / `SURVIVED` (`numberOfLines={1}` + `adjustsFontSizeToFit`) and widened accolade badge boxes so `BRK` renders unclipped (`4PD2` & `Q335` re-verified on-device).
4. **Pinpoint Min-Player Warning (`app/lobby/[id].tsx`):** Scoped lobby minimum-player warning to `activeModule?.minPlayers ?? 2` so 1-player `Pinpoint` (`TMEF`) no longer shows `"At least 2 players needed to start"`.
5. **Play Hub CTA Spacing, Tour Marker Callouts & Reset Password (`app/(tabs)/play.tsx`, `src/tour/TourPlayer.tsx`, `app/(onboarding)/reset-password.tsx`):** Tightened Play Hub header/card spacing so `Host a game` clears the floating tab bar, shifted right-edge Tour capsules inward (`translateX: -68` when `marker.x >= 65`), and initialized `handledUrl` ref to `undefined` so `/reset-password` exits the loading spinner cleanly. *(Remaining minor observation: brief `"Ready Changed"` toast can still appear immediately after match launch.)*
