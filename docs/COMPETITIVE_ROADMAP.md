# GhostRun Competitive Parity & Superiority Ledger (vs. SCRAM & PlayCulture)

> **Updated:** 2026-12-22 (following v2.9.26 Tracks 1 & 3, Multi-Floor 3D Barometer, Blind Deploy & QA Sweep)

## 1. Track 1 — Gameplay & Mobile UX (Implemented in Code)
- **Playable Solo Bot Demo Round (`NF-01`):** `src/lib/demoRoundCore.ts`, `app/demo-round.tsx`, `scripts/test-demo-round.ts`. Replaced the non-network briefing loop from `app/(tabs)/play.tsx` and `app/(onboarding)/briefing.tsx` with a real interactive Runner/Hunter 3-bot simulation featuring timed radar pings, `HEAT` pulse scans, `Cloak` jamming, `22m` capture checks, outdoor GPS support, and indoor D-Pad controls.
- **Per-Mode `Example Screen` + Player/Leader Guides:** `src/modes/modePreviewCatalog.ts`, `src/modes/components/ModeSimulationView.tsx`, `app/modes/[id].tsx`, `scripts/test-mode-previews.ts`. Added Runner vs. Hunter live HUD preview modals, Player Tutorial / Leader Guide walkthrough tabs, and custom tactical simulations across all 9 shipped modes.
- **Push-to-Talk Voice Notes on Team Radio:** `supabase/migrations/20261221010000_team_radio_voice.sql`, `src/lib/teamRadio.ts`, `src/components/TeamRadioSheet.tsx`, `app.json`. Added Hold-to-Talk recording (`<= 8s`), Supabase Storage `radio-voice` bucket + RLS, waveform visualization & inline playback bubbles, preserving profanity/rate/block controls.
- **Inline Match Scheduling, Ergonomics & 3D Barometer Foundation:** `src/stores/hostStore.ts`, `app/host/rules.tsx`, `app/host/area.tsx`, `app/host/review.tsx`, `src/lib/barometerCore.ts`, `src/lib/useBarometerFloor.ts`, `src/lib/accessibility.ts`, `app/settings.tsx`, `app/(tabs)/_layout.tsx`, `scripts/test-barometer.ts`. Added `Start Now / Schedule Later` presets inside Host Rules synced to calendar creation, `Compact Navigation Bar` & `Left-Handed HUD Controls` accessibility toggles, `Building / Multi-Floor` 3D map-first arena picker with stacked floor shaft (`Indoor3dBuildingsLayer.tsx`) & closed-building basic chase gating, Lobby 3D building preview, and live `expo-sensors` hardware barometer floor tracking (`useBarometerFloor.ts`).
- **Blind Deploy Secret Teams & Night-Ops Role Reveal:** `supabase/migrations/20261221050000_blind_random_teams.sql`, `src/lib/blindTeamsCore.ts`, `app/lobby/[id].tsx`, `src/motion/RoleReveal.tsx`, `src/game-shell/GameShell.tsx`, `scripts/test-blind-teams.ts`. Lets lobby admins (`host`/`co-host`) toggle Secret Random + configure Hunter count while masking teams in the lobby, atomically deals roles at `start_game`, and pops a two-beat GhostRun night-ops reveal (`?` Sonar Lock -> `HUNT THEM.` / `STAY GHOST.`).

### Track 1 Item Gated by Field/Device Verification
- **Mode Unlocks (`qr_tagging`, `haunted_map`):** Remain intentionally isolated in `CLIENT_DENY_LIST` (`src/modes/registry.ts`) and Postgres `app_settings` until physical multi-device daylight camera & outdoor NPC collision tests pass (`scripts/registry-drift.ts` enforces parity).

---

## 2. Track 3 — Web Funnel, Organizers & Localization (Implemented in Code)
- **Live Telemetry & `/leaderboards` Portal:** `supabase/migrations/20261221020000_public_web_stats.sql`, `supabase/functions/public-telemetry/index.ts`, `supabase/config.toml`, `public/assets/telemetry.js`, `public/leaderboards/index.html`, mirrored in `docs/`. Exposes non-PII aggregate stats, 6-hour privacy-delayed Echo standings with C5 handle masking, mode filters, tier filters, and monthly season countdown.
- **Web Homepage Upgrade (`public/index.html`, `docs/index.html`):** Connected animated `SO FAR` live stats counter rollups + interactive 9:16 tactical engine reels (`#watch`).
- **Event Poster Maker (`/make`):** `public/make/index.html` & `docs/make/index.html`. HTML5 `<canvas>` `4:5` Post & `9:16` Story generator with GhostRun themes, radar grid/custom photo overlay, Instagram caption copy, and auto-embedded scannable `/join/?code=...` QR code.
- **Organizer Portal (`/hq`) & Live 60s-Delayed Browser `TV View` (`/tv`):** `public/hq/index.html`, `public/tv/index.html`, `docs/hq/index.html`, `docs/tv/index.html`. Printable QR table/badge generator (`Runners`, `Hunters`, `Operator`) plus browser spectator HUD polling `get_public_tv_spectator(code)` with strict 60-second anti-sniping delay.
- **5-Locale App & Web Localization (`NF-20`):** `src/lib/useTranslation.ts`, `app/_layout.tsx`, `app/(tabs)/play.tsx`, `app/settings.tsx`, `public/index.html`, `public/assets/site.js`. Persistent `@ghostrun:locale` across `en`, `es`, `de`, `fr`, `ja` on both mobile Settings and website footer selector.

---

## 3. Track 2 — Native Hardware & Offline Mesh
### Implemented in Code (Phone-to-Phone BLE Proximity & Offline Gossip)
- **Native Android BLE Advertiser & Scanner + Floor-Gated Mesh:** `plugins/native-ble/BleMeshModule.kt`, `plugins/native-ble/BleMeshPackage.kt`, `plugins/withBleMesh.js`, `src/lib/bleMeshCore.ts`, `src/lib/bleMesh.ts`, `src/lib/useBleMesh.ts`, `src/game-shell/HunterTagButton.tsx`, `src/game-shell/GameShell.tsx`, `app/offline-round.tsx`, `app/settings.tsx`, `scripts/test-ble-mesh.ts`. Broadcasts a 12-byte non-PII manufacturer frame (`0x6752`) carrying obfuscated game/slot hashes, team, barometer floor, cloak state, and offline tag gossip; enforces same-floor RSSI proximity arming (`|Δfloor| === 0`) to block cross-floor false tags.

### Future Hardware Work (Held Until Watch Available)
1. **Native Wear OS Companion & DataLayer (`NF-24`):** Wire existing `src/lib/wearOsProtocolCore.ts` messages (`12h` clock bearing, haptic ping, SOS, check-in confirm) to an Android `Wearable.MessageClient` native module + `:wear` APK target when a physical Wear OS watch is available for testing.

---

## 4. Track 4 — Store Distribution, External Accounts & Physical Tests (Not Yet Started — External Credentials Needed)
1. **Google Play Store Listing & Install Referrer Attribution:** Upload `.aab` to Google Play Console, replace GitHub APK links on web CTAs with Play Store + APK fallback, and read Play Install Referrer on boot so `/join/{CODE}` survives fresh store installs.
2. **Apple Developer Account, iOS TestFlight Build & Valid Universal Links (`NF-21`):** Provision Apple Developer Team ID, replace `TEAMID1234.com.ghostrun.app` in `public/.well-known/apple-app-site-association`, verify iOS `"Always"` background location review & MapLibre rendering.
3. **Firebase FCM & APNs Credentials (`NF-12`):** Upload `google-services.json` + APNs keys and add server webhook to deliver closed-app match alerts to tokens stored via `register_push_token`.
4. **Opt-In Crash & Funnel Telemetry Backend (`NF-17`):** Connect a C7-gated Sentry / analytics DSN to `src/lib/analyticsCore.ts`.
5. **Native Host Pass IAP (`NF-28`):** Integrate Google Play Billing / StoreKit / RevenueCat behind `src/lib/monetisationCore.ts` (*host pays once, friends play free* + Restore Purchase) if launching publicly.
6. **Full Multi-Phone Outdoor Field Matrix (`docs/MODE_STATUS.md`, `docs/PHYSICAL_CHECKLIST.md`):** Live outdoor multi-device verification across `Jailbreak`, `Assassin Ring`, `Relay Heist`, `Territory Pulse`, `Outbreak Horde`, `Double Agent`, `VIP`, `Operator`, and `QR Tagging`.
