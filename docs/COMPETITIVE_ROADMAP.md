# GhostRun Competitive Parity & Superiority Ledger (vs. SCRAM & PlayCulture)

> **Updated:** 2026-12-21 (following v2.9.25 Tracks 1 & 3 implementation sprint)

## 1. Track 1 — Gameplay & Mobile UX (Implemented in Code)
- **Playable Solo Bot Demo Round (`NF-01`):** `src/lib/demoRoundCore.ts`, `app/demo-round.tsx`, `scripts/test-demo-round.ts`. Replaced the non-network briefing loop from `app/(tabs)/play.tsx` and `app/(onboarding)/briefing.tsx` with a real interactive Runner/Hunter 3-bot simulation featuring timed radar pings, `HEAT` pulse scans, `Cloak` jamming, `22m` capture checks, outdoor GPS support, and indoor D-Pad controls.
- **Per-Mode `Example Screen` + Player/Leader Guides:** `src/modes/modePreviewCatalog.ts`, `src/modes/components/ModeSimulationView.tsx`, `app/modes/[id].tsx`, `scripts/test-mode-previews.ts`. Added Runner vs. Hunter live HUD preview modals, Player Tutorial / Leader Guide walkthrough tabs, and custom tactical simulations across all 9 shipped modes.
- **Push-to-Talk Voice Notes on Team Radio:** `supabase/migrations/20261221010000_team_radio_voice.sql`, `src/lib/teamRadio.ts`, `src/components/TeamRadioSheet.tsx`, `app.json`. Added Hold-to-Talk recording (`<= 8s`), Supabase Storage `radio-voice` bucket + RLS, waveform visualization & inline playback bubbles, preserving profanity/rate/block controls.
- **Inline Match Scheduling, Ergonomics & 3D Barometer Foundation:** `src/stores/hostStore.ts`, `app/host/rules.tsx`, `app/host/area.tsx`, `app/host/review.tsx`, `src/lib/barometerCore.ts`, `src/lib/accessibility.ts`, `app/settings.tsx`, `app/(tabs)/_layout.tsx`, `scripts/test-barometer.ts`. Added `Start Now / Schedule Later` presets inside Host Rules synced to calendar creation, `Compact Navigation Bar` & `Left-Handed HUD Controls` accessibility toggles, a `MAP / SAT / 3D` extruded pitch toggle with floor selector (`B1`–`12F`), and pure Schmitt-trigger + pocket-spike median barometer math.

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

## 3. Track 2 — Native Hardware & Offline Mesh (Not Yet Started — Requires Prebuild / Native Modules)
1. **BLE / Bluetooth Offline Discovery & Proximity (`react-native-ble-plx`):** Complements `app/offline-round.tsx` QR start packs with zero-cell peer discovery and indoor stairwell proximity verification.
2. **Native Wear OS Companion & DataLayer (`NF-24`):** Wire existing `src/lib/wearOsProtocolCore.ts` messages (`12h` clock bearing, haptic ping, SOS, check-in confirm) to an Android `Wearable.MessageClient` native module + watch APK target.
3. **Hardware Barometer Sensor Stream (`expo-sensors`):** Link native `expo-sensors` Barometer listener to feed live hPa readings into `src/lib/barometerCore.ts` during indoor 3D matches (requires custom dev-client / release APK rebuild).

---

## 4. Track 4 — Store Distribution, External Accounts & Physical Tests (Not Yet Started — External Credentials Needed)
1. **Google Play Store Listing & Install Referrer Attribution:** Upload `.aab` to Google Play Console, replace GitHub APK links on web CTAs with Play Store + APK fallback, and read Play Install Referrer on boot so `/join/{CODE}` survives fresh store installs.
2. **Apple Developer Account, iOS TestFlight Build & Valid Universal Links (`NF-21`):** Provision Apple Developer Team ID, replace `TEAMID1234.com.ghostrun.app` in `public/.well-known/apple-app-site-association`, verify iOS `"Always"` background location review & MapLibre rendering.
3. **Firebase FCM & APNs Credentials (`NF-12`):** Upload `google-services.json` + APNs keys and add server webhook to deliver closed-app match alerts to tokens stored via `register_push_token`.
4. **Opt-In Crash & Funnel Telemetry Backend (`NF-17`):** Connect a C7-gated Sentry / analytics DSN to `src/lib/analyticsCore.ts`.
5. **Native Host Pass IAP (`NF-28`):** Integrate Google Play Billing / StoreKit / RevenueCat behind `src/lib/monetisationCore.ts` (*host pays once, friends play free* + Restore Purchase) if launching publicly.
6. **Full Multi-Phone Outdoor Field Matrix (`docs/MODE_STATUS.md`, `docs/PHYSICAL_CHECKLIST.md`):** Live outdoor multi-device verification across `Jailbreak`, `Assassin Ring`, `Relay Heist`, `Territory Pulse`, `Outbreak Horde`, `Double Agent`, `VIP`, `Operator`, and `QR Tagging`.
