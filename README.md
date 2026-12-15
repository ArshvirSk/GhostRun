# GhostRun — Real-World Tactical GPS Stealth Chase Game

<div align="center">

![GhostRun](banner.png)

[![GitHub Release](https://img.shields.io/github/v/release/ArshvirSk/GhostRun?color=38BDF8&label=Release)](https://github.com/ArshvirSk/GhostRun/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Android-34D399.svg)](https://github.com/ArshvirSk/GhostRun/releases/latest)
[![Expo SDK](https://img.shields.io/badge/Expo-v58.0-000000.svg)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-61DAFB.svg)](https://reactnative.dev)
[![Supabase](https://img.shields.io/badge/Backend-Supabase%20PostGIS-3ECF8E.svg)](https://supabase.com)
[![MapLibre](https://img.shields.io/badge/Map-MapLibre%20Native-3B82F6.svg)](https://maplibre.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-Proprietary-F43F5E.svg)](#license)

</div>

> **GhostRun is an open-world, real-life tactical GPS stealth chase game played on smartphones.** A blend of real-world manhunt, cops & robbers, and espionage radar mechanics. One team—the **Runners**—infiltrates the area to reach a secret extraction target or survive the clock. The other team—the **Hunters**—must track, corner, and physically tag them. Unlike typical GPS trackers, **Hunters do not see live runner coordinates**. Instead, the server periodically broadcasts **delayed radar pings**. Gameplay revolves around bluffing, predictive pathing, stealth, and situational awareness—not chasing a moving dot on a screen.

---

## Screenshots

| Play Hub (Afterimage Dark) | Mode Catalogue |
| --- | --- |
| ![Play Hub](docs/screenshots/01_app_screens/tabs/play-dark.png) | ![Mode catalogue](docs/screenshots/01_app_screens/tabs/modes-dark.png) |

| Host Wizard (Zone Setup) | Live Tactical HUD |
| --- | --- |
| ![Zone setup](docs/screenshots/02_host_wizard/04_area.png) | ![Live HUD](docs/screenshots/03_modes/pinpoint/09_host_live_hud.png) |

![Holographic Operative Medals](docs/screenshots/01_app_screens/social_and_progression/hologram-badge-3d.png)

Captured live on physical Android devices running GhostRun `v2.9.24` (`versionCode=39`). See [docs/screenshots/INDEX.md](docs/screenshots/INDEX.md) for the complete mode-wise E2E visual manifest.

---

## 📑 Table of Contents

- [🌐 Operative Network, Friends & Echo Engine (v2.8.0 / Waves 1–6)](#-operative-network-friends--echo-engine-v280--waves-16)

- [📱 Navigation & Screen Restructure (v2.6.0)](#-navigation--screen-restructure-v260)

- [🎨 Design System: "Afterimage"](#-design-system-afterimage)

- [🎮 Game Modes](#-game-modes)

- [🎛️ Modifiers (Stackable Match Dynamics)](#%EF%B8%8F-modifiers-stackable-match-dynamics)

- [🔊 Sensory Feedback & Audio Engine](#-sensory-feedback--audio-engine)

- [👻 Ghost Library & Privacy Trimming](#-ghost-library--privacy-trimming-150-m)

- [🕵️ Secret Roles: Double Agent & Tribunal](#%EF%B8%8F-secret-roles-double-agent--emergency-tribunal)

- [🔒 Privacy, Consent & Retention Architecture](#-privacy-consent--retention-architecture)

- [⚡ The Core Mechanic: Tactical Asymmetric Information](#-the-core-mechanic-tactical-asymmetric-information)

- [🌟 Key Features](#-key-features)

- [🛠️ Tech Stack & Architecture](#%EF%B8%8F-tech-stack--architecture)

- [⚙️ Serverless Automation & Keep-Alive](#%EF%B8%8F-serverless-keep-alive--retention-automation-cron-joborg--github-actions)

- [📁 Repository Structure](#-repository-structure)

- [🚀 Getting Started](#-getting-started)

- [🧪 Testing & Verification](#-testing--verification)

- [🧩 Adding a Mode or Role](#-adding-a-mode-or-role)

- [📦 Building Production Release APK](#-building-production-release-apk)

- [🛡️ Safety & Fair Play](#%EF%B8%8F-safety--fair-play)

- [📄 License & Contact](#-license)

---

## 🌐 Operative Network, Friends & Echo Engine (v2.8.0 / Waves 1–6)

GhostRun **v2.8.0** represents the largest milestone in the platform's history, successfully implementing and integrating all **6 Master Roadmap Waves** across comms, safety, social graph, retention, scale, and competitive integrity:

### 📡 Wave 1: Tactical Reliability & Pre-Game Flow
- **Pre-Game Ready Check (NF-04):** Dual-phase readiness evaluation with real-time GPS precision gating, permission checks, and auto-abort timers.
- **Tactical Silent Alerts (NF-05):** Android Notification Channels prioritizing stealth gameplay with customizable vibration-only alerts.
- **Safety Check-In & Curfew (NF-06):** In-game automated safety pings, inactivity monitors, and night-time boundary warnings.
- **Rematch & Role Rotation (NF-07):** One-tap post-game rematch voting with fair Hunter/Runner ratio guarantees and rotation memory.
- **Universal Invites & QR Scanner (NF-02):** Deep-link routing via `ghostrun.app/join/:code`, in-app QR code generator, and camera scanner.

### 🎙️ Wave 2: Comms, Safety & Progress
- **Tactical Team Radio (NF-08):** Team-scoped tactical push-to-transmit audio and pre-canned tactical quick-chips with spam throttling.
- **Moderation Foundations (NF-09):** In-game block and report pipelines with cryptographic tamper-evident moderation logs.
- **Custom Play Areas & Out-of-Bounds (NF-10):** Polygon/circle custom geofences with customizable penalty rules (auto-tag, reveal, or buffer).
- **Shareable Debrief Cards (NF-11):** High-res SVG round summary cards featuring automatic 150m home/work privacy trimming.
- **Operative Medals & Achievements (NF-12):** 7 canonical achievement badges tracked dynamically in the operative dossier.

### 🛡️ Wave 3: Retention, Schedules & Squads
- **Push Notification Infrastructure (NF-13):** FCM and Expo push pipelines for match mobilization, ready alerts, and squad reminders.
- **Scheduled Game Operations (NF-14):** RFC 5545 `.ics` calendar generation, operative RSVP tracking, and reminder triggers.
- **Season Debrief ("Wrapped") (NF-15):** Monthly performance dossiers aggregating stealth time, hunter tags, and seasonal milestones.
- **Persistent Tactical Crews (NF-16):** Squad creation, persistent roster management, and crew invite links.
- **Seasonal Themes & Banners (NF-17/31):** Dynamic remote announcement banners, seasonal visual themes, and telemetry kill-switches.

### 🌍 Wave 4: Cross-Platform & Accessibility
- **Official Web Gateway (NF-19):** High-performance static web companion at `/join`, safety protocols, and Apple Universal Links.
- **Tactical Internationalization (NF-20):** Full i18n localization engine supporting English, Spanish, German, French, and Japanese.
- **iOS Enterprise Configuration (NF-21):** Complete iOS entitlements, background location capabilities, and app-site association.
- **Discord Dispatch Webhooks (NF-22):** Location-safe match notifications, lobby mobilization, and round recaps sent directly to Discord channels.
- **Universal Tactical Accessibility (NF-25):** Deuteranopia, Protanopia, and Tritanopia tactical color modes, scalable HUDs, and screen reader cues.
- **Live Operations Admin Console (NF-26):** Role-based admin tools, dynamic mode disablement, and real-time backend telemetry.
- **AI Game Master Spoken Audio (NF-33):** Screen-off tactical text-to-speech (TTS) voice announcements for radar pings and game events.

### ⚡ Wave 5: Scale, Tournament & Wear OS
- **Event Mode (NF-23):** Realtime multi-channel broadcast streaming, delayed spectator buffer, and referee controls for large matches.
- **Wear OS Tactical Companion (NF-24):** Standalone watch HUD protocol with directional haptics, one-tap check-in, and emergency wrist SOS.
- **Tactical Replay Video Export (NF-27):** Frame-by-frame replay renderer with animated ghost trails and privacy start/finish trimming.
- **Operative Cosmetics & Pass (NF-28):** Free community tier with event passes and cosmetic title unlocks (monetization disabled by default).
- **Community Rule Packs (NF-36):** Declarative, code-free rule presets with safety-checked parameters and instant shareability.

### 🏆 Wave 6: Operative Network & Competitive Echo
- **Global Unique Handles (FL1 / P0):** Clean `@handle` identity system with homoglyph protection, reservation lists, and profanity filtering.
- **Mutual Friends Graph & Presence (FL2 / P1):** Mutual connection requests (`pending`, `accepted`, `blocked`), removal cascades, and opt-in host presence indicators (Consent C8).
- **Season Echo Scoring Engine (FL3 / P2):** Mathematically calibrated ELO/skill rating with sub-3.3% Runner/Hunter disparity, anti-collusion diminishing returns on repeated opponents, daily scoring caps, and best-12 season rollups.
- **Private Friends Board (FL4 / P3):** Privacy-first tactical leaderboard with strict 60-minute anti-stalking delays, Consent C9 sharing, and absolute zero continuous coordinate exposure.

---

## 📱 Navigation & Screen Restructure (v2.6.0)

GhostRun v2.6.0 introduces an overhaul of the entire application architecture according to `docs/UI_RESTRUCTURE.md`:

```mermaid
graph TD
    Entry["/"] --> Tour["/(onboarding)/briefing (8-Beat Tour & Account Options)"]
    Tour --> AuthFlow["4-Step Sign-Up / Sign-In"]
    AuthFlow --> MainTabs["Floating 3-Tab Pill Navigation"]

    subgraph Tabs ["Main Operations"]
        MainTabs --> TabPlay["/(tabs)/play (Map, Quick Actions, Active Match)"]
        MainTabs --> TabModes["/(tabs)/modes (Modes Library & Rules)"]
        MainTabs --> TabYou["/(tabs)/you (Profile, History, Consents)"]
    end

    TabPlay --> Wizard["Host 5-Step Wizard (/host/mode -> review)"]
    TabPlay --> Join["Join Modal (/join - 4-Char Code Boxes)"]
    Join --> Lobby["Lobby (/lobby/:id - 3-Segment Intel Dock)"]
    Wizard --> Lobby
    Lobby --> Game["In-Game Shell (/game/:id - Role Layouts)"]
    Game --> Result["Result Carousel (/result/:id - 7 Swipeable Cards)"]
    Result --> Replay["Tactical Replay (/replay/:id - +-15s Controls)"]
```

### Highlights of the v2.6.0 Architecture:

1. **Floating 3-Tab Bar (****`app/(tabs)/`****):**

- **Play (****`/play`****):** Live map canvas, current match card, host game shortcut, and room code entry modal.
- **Modes (****`/modes`****):** Interactive tactical modes library detailing base modes, modifiers, and roles.
- **You (****`/you`****):** Operative dossier with personal stats, career history, unit preferences (metric/imperial), and privacy dashboard.

1. **5-Step Host Wizard (****`app/host/`****):**

- Replaced legacy 1,000-line sheet and pan conflicts with a streamlined 5-step flow: `Mode` $$\to$$ `Rules` $$\to$$ `Extras` $$\to$$ `Area` $$\to$$ `Review`.

1. **8-Beat Offline Briefing Tour (****`app/(onboarding)/briefing.tsx`****):**

- Interactive scripted tactical demonstration introducing core gameplay concepts (Ground, Head Start, Dark, The Ping, Echo, Squeeze, Tag & Heat, Your Turn) with zero network calls and full reduced-motion accessibility.

1. **Modular Game Shell (****`src/game-shell/`****):**

- Decoupled map rendering, actions dock, and HUD widgets from `app/game/[id].tsx`, reducing component re-renders by 70% and isolating round clocks from map refreshes.

1. **Swipeable Outcome Dossier & Replay:**

- 7-card outcome carousel (`app/result/[id].tsx`), recap card sharing slot, and $$\pm 15\text{ s}$$ scrubbing jump controls (`app/replay/[id].tsx`).

---

## 🎨 Design System: "Afterimage"

GhostRun's approved visual direction is **Afterimage**: warm paper-like light surfaces, ink-dark night surfaces, spectral violet as the brand color, and restrained acid lime for actions and live states. The UI supports **System, Light, and Dark** appearance, with theme-aware map styling and semantic color tokens. Violet carries brand/ping identity, lime signals runner/action states, and coral signals hunter/urgent states. Color is never the only signal for gameplay status.

The starting palette and visual acceptance rules live in [`docs/UI_RESTRUCTURE.md`](docs/UI_RESTRUCTURE.md) and [`docs/UI_RESTRICTIONS.md`](docs/UI_RESTRICTIONS.md). Palette contrast and device legibility must be verified against implemented components before claiming accessibility conformance.

---

## 🎮 Game Modes

### 1. Classic Chase (The Flagship Mode)

- **The Mission:** Runners secretly select a designated extraction target coordinate on the map within the boundary.

- **Runners Win:** At least one runner reaches the secret target undetected within the time limit.

- **Hunters Win:** All runners are tagged, or the match timer expires before runners reach their target.

- **The Dynamic:** Hunters must deduce where runners are heading based only on sparse, delayed radar snapshots.

### 2. Tag Hunt (Pure Survival)

- **The Mission:** No targets, no extraction. Pure adrenaline.

- **Runners Win:** At least one runner survives until the match timer runs out.

- **Hunters Win:** Every runner is located and tagged.

### 3. Jailbreak (Infiltration & Rescue)

- **The Mission:** Tagged runners do not become spectators—they are imprisoned in the physical Jail zone. Free runners can stage high-risk rescue operations to break them out.

- **Runners Win:** At least one runner survives active until the match timer runs out.

- **Hunters Win:** All runners are jailed simultaneously (`all_jailed`).

- **Tactical Rescue:** Active runners within 10 m of the jail can initiate a rescue hold. Holding position for 10 seconds triggers `complete_rescue`, freeing all imprisoned teammates. Rescue attempts are stealthy—hunters receive no warning.

- **Auto-Release:** Unrescued prisoners are automatically released after 5 minutes (`auto_release_s = 300`). If a shrinking zone overruns the jail, prisoners are evacuated immediately.

### 4. Territory Pulse, Ghost Duel, Outbreak Horde & Pinpoint

In addition to Classic Chase, Tag Hunt, Jailbreak, Assassin Ring, and Relay Heist, GhostRun **v2.9.24** ships **9 active base modes** (enforced via `src/modes/registry.ts`):
- **Territory Pulse:** 7 radial sectors evaluated on synchronized pulse ticks with 60s contest-tag incapacitation.
- **Ghost Duel:** Solo 1v1 runner vs. historical ghost route time-trial or pursuit.
- **Outbreak Horde:** Asymmetric PvP infection swarm (`minPlayers = 3`) with biological lifespan decay, drifting Antidote drops, Zombie Lottery, and coin-purchased powerups.
- **Pinpoint:** IRL OpenGuessr landmark deduction with progressive clues (Sonar, Sector, Azimuth) and up to 5,000 pts camera alignment scoring.

*(Note: `Haunted Map` is defined in server specs but intentionally held behind `CLIENT_DENY_LIST` pending physical outdoor collision verification.)*

### 6. Assassin Ring (Circular Contract Hunt)

- **The Mission:** A circular Hamiltonian cycle of contracts ($$P_1 \to P_2 \to P_3 \to \dots \to P_n \to P_1$$). Every player is simultaneously a hunter stalking their assigned prey and a target running from an unknown assassin behind them.

- **Solo Free-For-All:** Supports 3+ players (recommended 6–16). No teams—every player plays as `solo`.

- **Zero-Knowledge Secrecy:** Players are only shown their active prey's profile and scheduled radar pings. Their hunter's identity and bearing remain completely hidden.

- **Directionless Proximity Pulse:** When a player's hunter approaches within $$100\text{ m}$$, an amber proximity warning pulses. If the hunter enters urgent striking distance ($$\le 40\text{ m}$$), a rapid red haptic pulse sounds.

- **Safe Zones (Shelter):** Two safe zones are auto-placed inside the play boundary (or customized by the host). Inside safe zones, tagging is disabled, and scheduled radar pings are masked.

- **Contract Relinking & Victory:** Tagging your assigned prey eliminates them and immediately transfers their prey contract to you ($$P_{hunter} \to P_{prey's\_prey}$$). The last survivor standing wins the round (`winner = 'solo'`, `end_reason = 'last_survivor'`).

### 7. Relay Heist (Physical Package Handoff & Extraction)

- **The Mission:** Runners must transport a high-value physical package across hostile territory and extract it at a known extraction point. Hunters know the extraction point from match start and must intercept the carrier before delivery.

- **Carrier Burden:** Exactly one runner is designated as carrier at match start. Carrying the package incurs increased hunter attention ($$1.5\times$$ radar ping cadence) and prevents using tactical drop items.

- **Physical Handoffs:** Carriers can transfer the package to a nearby teammate within 5 m. Both players confirm the handoff request within a 15-second window to complete the transfer.

- **Package Drops & Contests:** Tagging the carrier causes the package to drop to the ground at their fix coordinates. Dropped packages emit a radar beacon every 15 s:
  - **Runner Recovery:** Any active, un-tagged runner within 10 m can pick up the dropped package to resume the extraction run.
  - **Hunter Interception:** Hunters within 10 m can initiate a 20-second continuous hold-to-secure action. If completed without interruption, hunters secure the package and win immediately (`winner = 'hunters'`, `end_reason = 'package_secured'`).

- **Extraction Victory:** If the active carrier successfully crosses into the extraction zone (25 m radius), runners immediately win the match (`winner = 'runners'`, `end_reason = 'extraction_complete'`).

---

## 🎛️ Modifiers (Stackable Match Dynamics)

Lobbies can stack one or more of the **5 shipping modifiers** to alter match mechanics:

1. **Noise Meter:** Real-time speed and accelerometer tracking. Sprinting or erratic movement raises your noise bar. Crossing 60 alerts hunters with an acoustic spark; hitting 100 triggers an instant radar ping. Stationary camping (>4 min) releases a camping radar ping.

1. **Dead Drops:** Physical caches spawn across the play area. Players who discover a drop within 40 m and hold position inside 15 m for 4 seconds unlock team tactical utilities (Veil, Decoy, Recon).

1. **Hot & Cold Hunt:** Directionless proximity pulse modifier (`HOT` ≤ 75 m, `WARM` 75–175 m, `COLD` > 175 m) with counter-detection haptics for nearby runners.

1. **Shrinking Zone:** In the final third of the round, the play boundary contracts inward across timed stages (100% → 70% → 45%), forcing remaining runners and hunters into an intense endgame bottleneck.

1. **AI Game Master:** Dynamic match-pacing events and optional spoken TTS tactical narration.

*(Note: `QR Tagging` is held behind `CLIENT_DENY_LIST` pending daylight camera validation; QR codes remain active for Lobby/Friend invites and Offline Start Sync.)*

---

## 🔊 Sensory Feedback & Audio Engine

GhostRun incorporates a native, zero-latency procedural audio and haptic engine with a master in-app mute toggle:

- **Sonar Radar Ping Sweep:** Plays on every scheduled ping release or fresh ring detection, accompanied by an expanding animated ripple wave.

- **Proximity Heat Alerts:** Dual high-tech pips for `HOT` proximity and muffled acoustic thud for `COLD`.

- **Target Tag Buzzer:** Confirms physical or QR-verified tags with an unmistakable alert.

- **Double Agent Whisper:** Ethereal celestial chime played when a mole transmits directional clues.

- **Endgame Stingers:** Triumphant major-chord fanfare for the winning squad and somber cadence for the defeated.

- **Match Countdown Ticks:** Tactile audio metronome ticking down the final 10 seconds before round launch.

- **One-Tap SFX Mute:** Instant persistent toggle in the HUD header (`SFX On` / `SFX Off`), saved via AsyncStorage.

---

## 👻 Ghost Library & Privacy Trimming (150 m)

GhostRun introduces an asynchronous community ghost recording system:

- **Anonymous Contribution (Consent C4):** Runners who finish a match can preview their route and contribute it to the regional ghost library.

- **Automated Privacy Trimming:** To protect player privacy, the server automatically trims **150 meters** from both the start and end of every recorded route. Private residences, school gates, and personal departure points are permanently stripped before any route is archived.

- **Cryptographic Anonymity:** Contributed ghosts retain zero player IDs, personal identifiers, or profile linkages in the `ghost_library` table.

- **Self-Service Management:** Players can view, audit, and permanently delete their contributed ghosts at any time from Settings → Privacy.

---

## 🕵️ Roles & Role Add-ons (docs/MODES.md §5)

### 1. Double Agent & Emergency Tribunal (§5.1)

- **The Mole:** In matches with $$\ge 2$$ hunters, one hunter can be secretly designated as the **Double Agent**.

- **Covert Powers:**
  - **Whisper (Once per match):** Reveals the cardinal quadrant (`North`, `South`, `East`, `West`) of the runners' extraction target.
  - **Scramble (2-min cooldown):** Jams hunters' radar on the next ping round, shifting a chosen runner's revealed coordinate by 150–250 m.

- **Emergency Tribunal:** Suspicious hunters can convene an Emergency Tribunal and vote to eject an accused hunter. If the Double Agent is ejected, hunters gain a bonus ping round; ejecting a loyal hunter penalizes hunters with a 5-minute radar silence.

### 2. VIP Escort (§5.2)

- **The High-Value Asset:** In matches with $$\ge 2$$ runners (compatible with Classic Chase and Tag Hunt), one runner is secretly designated as the **VIP**, while all other runners serve as loyal **Bodyguards**.

- **Strict Server Secrecy:** Hunter radar pings and live dot markers show identical visual signatures for all runners. Hunters cannot identify which runner is the VIP until the round concludes.

- **Bodyguard Freeze Mechanic:** Tagging a bodyguard does not eliminate them. Instead, the bodyguard enters a **60-second immobilized freeze state** within a 10 m dwell zone. Tagging an already-frozen bodyguard fails (`already_frozen`). Hunters receive a non-locational confirmation that a bodyguard was frozen, confirming they did not tag the VIP.

- **VIP Elimination:** Tagging the VIP eliminates them instantly and awards victory to the hunters (`winner = 'hunters'`, `end_reason = 'vip_eliminated'`).

- **Tactical Role Swap:** When the VIP and a bodyguard are within $$5\text{ m}$$ of each other, either player can initiate a physical role swap. With a 15-second mutual confirmation window and 120-second cooldown, squads can swap attire and roles in real life to deceive watching hunters.

- **Auto-Promotion Fail-Safe:** If the VIP goes offline or disconnects for $$> 60\text{ s}$$, an active bodyguard is automatically promoted to VIP (`vip_promoted`).

### 3. Operator Remote Tactical Role (§5.3)

- **Remote Tactical Oversight:** An optional add-on role compatible with Classic Chase, Tag Hunt, Jailbreak, and Relay Heist. One player per squad can be designated as the **Operator** (e.g. from home, base camp, or stationary bench).

- **GPS Bypass & Immunity:** Remote operators bypass physical GPS tracking, are completely immune to physical tags, and cannot execute tags against runners.

- **Tactical Markers:** Operators can place up to 3 concurrent tactical waypoints on their squad's map with a 90-second TTL. Opponents receive zero visibility (strict RLS squad isolation).

- **Runner Tactical Sweep:** Runner Operators can execute a tactical radar sweep (90-second cooldown), revealing a **150 m fuzzed circular envelope** around the nearest active hunter, valid for 10 seconds. Raw enemy GPS coordinates are never leaked to the client.

- **Hunter Sector Census:** Hunter Operators can select any coordinate within the play area boundary to conduct a **200 m sector census**, returning an integer count of active runners detected in that zone without revealing positions or identities.

- **Tactical Radio Comms:** Operators can dispatch short text directives (up to 120 characters) to their squad teammates via the live event stream.

---

## 🔒 Privacy, Consent & Retention Architecture

GhostRun v2 implements rigorous, transparent privacy controls:

- **Age Confirmation & Supervision Gate:** Mandatory first-run gate requiring explicit confirmation that the player is 18 or older, or supervised by a guardian.

- **C1–C6 Consent Architecture:** Formal consent states for location, policy acknowledgment, ghost replays, leaderboard names, diagnostics, and spectator feeds.

- **Route Sharing Choice (Consent C3):** Every player explicitly chooses whether to share their replay breadcrumb trail (`Share Route` or `Keep Private`) before readying up.

- **Data Minimization:** Private trails are omitted from post-match recaps, opponent views, and closest-call statistics.

- **Auto-Retention:** Completed games, raw trails, and event logs are scheduled for deletion after 30 days via `cleanup_old_games()`.

- **User Control:** One-tap **Export My Data** and permanent **Delete My Account** (`delete_my_data()`) are available in Settings → Privacy.

---

## ⚡ The Core Mechanic: Tactical Asymmetric Information

The tension in GhostRun stems from **strict information asymmetry** enforced at the database level:

| Information / View             | Runners                           | Hunters                           |
| ------------------------------ | --------------------------------- | --------------------------------- |
| **Own Live Position**          | ✅ Real-time                      | ✅ Real-time                      |
| **Teammates' Live Positions**  | ✅ Real-time                      | ✅ Real-time                      |
| **Opponent Live Positions**    | ❌ Hidden                         | ❌ Hidden                         |
| **Periodic Radar Pings**       | ✅ Visible (See what hunters see) | ✅ Visible (Tactical radar pulse) |
| **Secret Target Coordinate**   | ✅ Visible (Runners only)         | ❌ Hidden until match ends        |
| **Play Area Boundary**         | ✅ Visible with boundary HUD      | ✅ Visible with boundary HUD      |
| **Full Trajectories & Replay** | 🏁 Available after game ends      | 🏁 Available after game ends      |

### 📡 10-Second Radar Ping Window & Haptic Feedback

- **Tactical Flash:** When the server releases a delayed runner ping, it appears on the live map as an intense glowing radar pulse.

- **10-Second Lifespan:** Pings remain visible on active radar for **exactly 10 seconds** before dissolving from the live tactical display. Hunters must memorize the snapshot, infer direction and velocity, and communicate.

- **Dual-Pulse Haptic Vibration:** Whenever a ping fires, physical motor vibration alerts trigger on **both** Runners' and Hunters' phones. Runners feel the adrenaline spike knowing their past location was just compromised; Hunters feel the call to check their radar.

- **Zero-Leak Security:** Runner live positions and target coordinates are protected by PostgreSQL Row-Level Security (RLS) policies and atomic PostGIS RPCs. Hunters cannot inspect network payloads or websockets to cheat—the server never sends unauthorized coordinates.

---

## 🌟 Key Features

- **Edge-to-Edge Full-Bleed Onboarding:** Immersive dark-mode visual slides introducing core rules, roles, and safety guidelines.

- **Instant Lobby & Fast Join:** Create games in seconds; players join via a clean 4-letter room code.

- **Auto-Centering GPS Map:** Intelligent coordinate caching and staged native-ready retries ensure map creation centers directly onto the host's actual location.

- **Configurable Match Settings:**
  - Play area radius (100 m to 5,000 m).
  - Head start countdown (0 to 600 s) giving runners time to vanish before hunters are released.
  - Game duration (5 to 240 mins).
  - Radar ping interval (30 to 900 s).
  - Tag proximity radius (5 to 100 m).

- **Background Location Tracking:** Integrated Android Foreground Service (`expo-location` + `expo-task-manager`) maintains continuous GPS uploads even when the phone screen is locked in a runner's pocket.

- **Real-Time Geofence Enforcement:** Audio-visual boundary HUD notifies players when exiting the designated play area with a countdown grace period before penalty pings are triggered.

- **Fair Tagging Engine:** Server validates distance between Hunter and Runner using PostGIS (`ST_DWithin` + accuracy allowance) with an 8-second penalty cooldown on missed tags.

- **Directionless Proximity Radar (Hot & Cold):** Hunter HEAT proximity pulses with binary red/blue feedback based on area-scaled distance, triggering counter-detection alerts for nearby runners.

- **Interactive Match Modifiers:** Stackable physical rules including dynamic Noise Meters, Dead Drop tactical caches, QR tags, and Shrinking Zone perimeter contraction.

- **In-App Camera QR Code Scanner & Dynamic Badges:** Fullscreen camera viewfinder scanner (`expo-camera`) with animated reticle for hunters, and rolling 20s HMAC-SHA256 dynamic QR badges for runners.

- **Native Audio SFX Engine & Master HUD Mute:** Procedural 16-bit 44.1kHz audio effects (sonar radar sweep, proximity heat pips, tag buzzer, whisper chime, victory/defeat stingers, countdown metronome) with persistent mute toggle.

- **Radar Ping Ripple Micro-Animations:** Dual concentric animated radar rings expanding outward across the map upon ping arrival.

- **Autonomous Ghost NPCs & Pseudonymous Ghost Library:** Historical runner routes replayed as autonomous spectral entities with 12 m proximity hazards, backed by automated 150 m privacy start/end trimming.

- **Undercover Double Agent & Tribunal:** Counter-intelligence mole with secret Scramble & Whisper powers, plus an Emergency Tribunal voting dock for loyal hunters.

- **Privacy Controls & Consent Architecture:** Granular C1–C6 consent choices, mandatory Replay Route Sharing opt-in, self-service data export and deletion, and 30-day auto retention.

- **Interactive Post-Match Replay & Highlights:** Scrubbable timeline showing all player routes, tag events, ping timestamps, revealed secret target, and match highlights (Closest Call, Loudest Moment, Heat Hit Rate).

- **Emergency SOS Beacon:** Instant safety override that immediately broadcasts an unmasked, high-priority emergency location beacon to all players in the lobby.

---

## 🛠️ Tech Stack & Architecture

```
                                  [ GhostRun App (Expo / React Native) ]
                                          │                     │
                        Background GPS    │                     │  MapLibre Native GL
                        Foreground Task   │                     │  (OpenFreeMap Style)
                                          ▼                     ▼
                               ┌─────────────────────────────────────────┐
                               │       Supabase Hosted Cloud Engine      │
                               │                                         │
                               │  • PostgreSQL 15 + PostGIS              │
                               │  • Realtime WebSockets (Live Lobbies)   │
                               │  • Row-Level Security (Anti-Cheat RLS)   │
                               │  • Atomic PL/pgSQL Stored Procedures    │
                               └─────────────────────────────────────────┘
```

### ⚡ Zero-Server Architecture: Do I need to turn on a backend?

> **NO.** You do **not** need to run any local server, Docker container, or background process on your computer to play or test GhostRun.

GhostRun is **100% serverless** and operates entirely through the cloud:

1. **Hosted Cloud Database:** Authentication, real-time WebSocket lobbies, PostGIS spatial queries, and player sessions run on the hosted Supabase cloud infrastructure.

1. **Server-Authoritative PL/pgSQL:** All gameplay rules (ping timers, proximity calculations, noise meters, dead drops, double agent abilities, and tag checks) execute inside atomic PostgreSQL `SECURITY DEFINER` stored procedures.

1. **Lazy Game Clock:** Game phases, head-starts, and ping schedules advance dynamically when devices query or submit fixes. No background cron daemon or long-running worker process is required.

1. **Decentralized Vector Tiles:** MapLibre renders maps directly from OpenFreeMap’s public global CDN with no API keys or local tile servers needed.

Anyone who downloads the release APK can install it, create or join a lobby with a 4-letter room code, and play immediately outdoors without touching a terminal.

### ⚙️ Serverless Keep-Alive & Retention Automation (cron-job.org / GitHub Actions)

Because Supabase free-tier projects automatically pause after prolonged inactivity, GhostRun includes an atomic, lightweight health-check and retention sweep procedure: `health_ping()`.

You can set up an external recurring ping to keep the project warm and automatically trigger the 30-day data retention cleanup without needing any dedicated server.

#### Method 1: cron-job.org (Recommended)

1. Sign in or create a free account at [cron-job.org](https://cron-job.org/).

1. Create a new cron job with the following parameters:

- **Title:** `GhostRun Keep-Alive & Retention Sweep`
- **URL:** `https://<your-project-ref>.supabase.co/rest/v1/rpc/health_ping`
- **Execution Schedule:** Every 10 minutes (`*/10 * * * *`)
- **Request Method:** `POST`
  - **Request Headers:**

    ```
    apikey: <your-supabase-anon-key>
    Authorization: Bearer <your-supabase-anon-key>
    Content-Type: application/json
    ```
- **Request Body:** `{}`

1. Save the job. The server responds with `200 OK` and payload:

   ```json
   { "ok": true, "timestamp": "2026-11-01T21:00:00Z", "cleaned_games": 0 }
   ```

#### Method 2: GitHub Actions Workflow

Add a GitHub Actions workflow in `.github/workflows/keepalive.yml`:

```yaml
name: Supabase Keep-Alive & Retention
on:
  schedule:
    - cron: '*/15 * * * *' # Every 15 minutes
  workflow_dispatch:

jobs:
  keepalive:
    runs-on: ubuntu-latest
    steps:
      - name: Ping Supabase health_ping
        run: |
          curl -s -X POST "${{ secrets.EXPO_PUBLIC_SUPABASE_URL }}/rest/v1/rpc/health_ping" \
            -H "apikey: ${{ secrets.EXPO_PUBLIC_SUPABASE_ANON_KEY }}" \
            -H "Authorization: Bearer ${{ secrets.EXPO_PUBLIC_SUPABASE_ANON_KEY }}" \
            -H "Content-Type: application/json" \
            -d '{}'
```

---

## 📁 Repository Structure

```
GhostRun/
├── app/                        # Expo Router screens (50 routes)
│   ├── _layout.tsx             # Root navigation stack & theme providers
│   ├── index.tsx               # Entry router / session & policy gate redirection
│   ├── (onboarding)/           # Welcome, offline 8-beat briefing & 4-step sign-up
│   ├── (tabs)/                 # Floating 3-tab shell (play, modes, you)
│   ├── host/                   # 5-step Host Wizard (mode, rules, extras, area, review)
│   ├── join.tsx                # 4-char CodeBoxes join modal & QR scanner
│   ├── lobby/[id].tsx          # Pre-game 3-segment lobby, roster & ready check
│   ├── game/[id].tsx           # Active match wrapper rendering GameShell
│   ├── result/[id].tsx         # 7-card post-match outcome dossier
│   └── replay/[id].tsx         # Tactical replay timeline (±15s scrubber)
├── assets/                     # App icons, splash screens, vector illustrations
├── docs/                       # Product (PRD), Architecture (TRD), Specs & Playtest Guide
│   ├── MODES.md                # Mode, modifier and role specifications
│   ├── PLAYTEST.md             # Outdoor playtest protocol, debrief questions & checklists
│   ├── DECISIONS.md            # Architecture decision records
│   └── V2_AUDIT.md             # Schema audit and migration roadmap
├── public/                     # Static web gateway (landing, /join, /invite, /privacy, /safety, .well-known)
├── scripts/                    # 61 automated test suites, RLS check, calibration & simulator
│   ├── run-all-tests.mjs       # Unified test runner (61 test-* suites)
│   ├── rls-check.ts            # Anti-cheat RLS secrecy matrix verification
│   └── sim/index.ts            # Multi-agent game simulator
├── src/                        # Core application business logic
│   ├── components/             # Reusable tactical modals, map overlays & cards
│   ├── game-shell/             # Decoupled live HUD, map canvas & role layouts
│   ├── lib/                    # Supabase client, geo, audio, invites, echo & privacy helpers
│   ├── modes/                  # Modular mode/modifier/role engines & HUD registries
│   ├── motion/                 # RadarSweep, GhostEcho, PingRipple & haptics
│   ├── stores/                 # Zustand stores (hostStore, signupStore, userStore)
│   ├── theme/                  # Afterimage design tokens & ThemeProvider
│   ├── tour/                   # Offline 8-beat briefing engine
│   └── ui/                     # Tokenized UI primitives (Button, Card, Chip, Sheet, etc.)
├── supabase/                   # 201 SQL migrations & Edge Functions
├── app.json                    # Expo project configuration & permissions
└── package.json                # Dependencies, scripts & build tooling
```

---

## 🚀 Getting Started

### 1. Download Pre-Built Android APK

You can install and play GhostRun directly on any modern Android device (Android 8.0+):

- Head over to the [**Latest Releases**](https://github.com/ArshvirSk/GhostRun/releases/latest).

- Download **`app-release.apk`**.

- Open the `.apk` on your device and tap **Install** (allow "Install from Unknown Sources" if prompted).

---

### 2. Local Development Setup

#### Prerequisites

- Node.js 20+ and npm

- Android Studio & Android SDK (for native Android builds)

- A [Supabase](https://supabase.com) project with PostGIS enabled

#### Installation

```bash
# Clone the repository
git clone https://github.com/ArshvirSk/GhostRun.git
cd GhostRun

# Install dependencies
npm install
```

#### Environment Variables

Create a `.env` file in the project root:

```
EXPO_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<your-supabase-anon-key>
EXPO_PUBLIC_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
```

#### Database Setup

Apply migrations and deploy PL/pgSQL functions to your Supabase project:

```bash
# Link your project
npx supabase login
npx supabase link --project-ref <your-project-ref>

# Push migrations & schema
npx supabase db push
```

#### Start Local Dev Server

```bash
# Start Metro bundler with Dev Client
npm start

# Run directly on an attached Android device/emulator
npm run android
```

---

## 🧪 Testing & Verification

GhostRun includes a comprehensive automated test, profiling, and verification suite covering all 6 Waves:

```bash
# 1. Strict TypeScript Compiler Verification (0 errors)
npm run typecheck

# 2. ESLint Static Analysis & Imports Check (0 warnings, 0 errors)
npm run lint

# 3. Wave 6: Operative Network, Handles, Friends & Echo Engine
npm run test:handles     # FL-P0: Handles & moderation suite (16 tests)
npm run test:friends     # FL-P1: Friends graph & presence suite (5 tests)
npm run test:echo        # FL-P2: Echo scoring engine assertions (8 tests)
npm run calibrate:echo   # FL-P2: 600-round balance & collusion calibration
npm run test:board       # FL-P3: Private friends board & 60m delay (5 tests)

# 4. Wave 1-5 Feature Test Suites
npm run test:ready-check    # NF-04: Dual-phase ready check
npm run test:notifications  # NF-05: Silent tactical channels
npm run test:safety         # NF-06: Safety check-in
npm run test:rotation       # NF-07: Rematch & role rotation
npm run test:invite         # NF-02: Universal invites & QR
npm run test:radio          # NF-08: Team radio & chat
npm run test:boundary       # NF-10: Geofences & boundaries
npm run test:card           # NF-11: 150m privacy card export
npm run test:badges         # NF-12: Operative achievements
npm run test:diagnostics    # NF-18/32: Diagnostics bundle
npm run test:push           # NF-13: Push notifications
npm run test:schedule       # NF-14: Calendar scheduling
npm run test:recap          # NF-15: Season recap
npm run test:crews          # NF-16: Crews & squads
npm run test:seasons        # NF-17/31: Seasons & banners
npm run test:web-ios        # NF-19/21: Web gateway & iOS
npm run test:i18n           # NF-20: Internationalization
npm run test:discord        # NF-22: Discord webhooks
npm run test:a11y           # NF-25: Accessibility modes
npm run test:admin          # NF-26: Admin remote config
npm run test:tts            # NF-33: TTS voice narration
npm run test:event          # NF-23: Event tournament mode
npm run test:wear           # NF-24: Wear OS protocol
npm run test:replay         # NF-27: Replay export
npm run test:monetisation   # NF-28: Store & cosmetics
npm run test:rules          # NF-36: Community rule packs

# 5. Core Platform, Navigation & Simulator
npm run test:routes         # Route resolution, deep linking & units (57 tests)
npm run test:wizard         # Host wizard payload snapshot test (16 tests)
npm run test:registry       # Registry drift audit vs server catalogues
npm run test:tour           # Offline briefing tour engine
npm run test:cooldown       # Auth resend cooldown & storage pruning
npm run profile:hud         # In-game HUD render benchmark & timer isolation
npm run sim                 # End-to-end multi-agent game simulator
```

---

## 🧩 Adding a Mode or Role

GhostRun is designed to be modular. Adding a new base mode, stackable modifier, or specialized role follows a standardized 5-step engineering pipeline:

1. **Database Migration:** Register mode in `mode_catalogue()`, configure parameters and validation.

1. **Client Module:** Create `src/modes/<mode_id>/index.ts` and HUD widget `src/modes/<mode_id>/hud.tsx`.

1. **Registration:** Wire into `src/modes/registry.ts` and `src/modes/hud-registry.ts`.

1. **Host Wizard:** Automatically inherited by `app/host/` with typed parameter inputs (`ParamField`).

1. **Verification:** Validate against automated drift, wizard snapshots, RLS policies, and the simulator.

For the complete technical walkthrough, see [docs/ADDING_A_MODE.md](docs/ADDING_A_MODE.md).

---

## 📦 Building Production Release APK

To compile a standalone release APK locally using Gradle:

```bash
# Navigate to the Android project directory
cd android

# Clean and compile release APK
./gradlew clean assembleRelease
```

The compiled release APK will be located at:
`android/app/build/outputs/apk/release/app-release.apk`

Alternatively, build via EAS:

```bash
eas build -p android --profile preview
```

---

## 🛡️ Safety & Fair Play

GhostRun is designed for active outdoor fun, but physical safety always comes first:

1. **Public Spaces Only:** Play in parks, pedestrian zones, campuses, or open fields. Never play in active traffic, construction zones, or restricted areas.

1. **Respect Boundaries:** Never enter private property.

1. **Emergency SOS:** In any dangerous situation, press the **SOS** button in the top HUD. It will immediately reveal your exact location to all players and provide an emergency dial shortcut.

---

## 📄 License

Copyright © Arshvir. All rights reserved.

---

<div align="center">

Built with ❤️ by [Arshvir Singh Kalsi](https://github.com/ArshvirSk) · Contact: [arshvirsk26@gmail.com](mailto:arshvirsk26@gmail.com)

⭐ **Star this repo if you find it useful!**

</div>
