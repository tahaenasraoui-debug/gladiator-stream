# Gladiator Stream

Interactive Twitch chat boss-raid overlay for OBS and Streamlabs.

[![CI](https://github.com/tahaenasraoui-debug/gladiator-stream/actions/workflows/ci.yml/badge.svg)](https://github.com/tahaenasraoui-debug/gladiator-stream/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-2ea44f?style=flat-square&logo=github)](https://tahaenasraoui-debug.github.io/gladiator-stream/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![WebSockets](https://img.shields.io/badge/WebSockets-30_Hz_Tick-010101?style=flat-square&logo=socketdotio&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
[![HTML5 Canvas](https://img.shields.io/badge/HTML5_Canvas-60_FPS_Lerp-E34F26?style=flat-square&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)
[![Twitch IRC](https://img.shields.io/badge/Twitch_IRC-tmi.js-9146FF?style=flat-square&logo=twitch&logoColor=white)](https://tmijs.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

Built for the **Codex x TwitchCon Hackathon**.

[Overview](#overview) | [Demo](#demo) | [Architecture](#system-architecture) | [Quick Start](#quick-start) | [OBS Setup](#obs--streamlabs-configuration) | [Gameplay](#gameplay--mechanics) | [Protocol](#websocket--rest-protocol) | [Contributing](#contributing)

## Overview

**Gladiator Stream** turns any live Twitch broadcast into a real-time multiplayer co-op boss raid without requiring viewers to install browser extensions, authenticate through third-party portals, or leave chat.

Viewers type native chat commands (`!spawn`, `!attack`, `!dodge`, `!heal`, `!taunt`, `!ult`) to drop custom fighters directly onto the broadcaster's arena stage or transparent OBS overlay (`?obs=true`). An authoritative Node.js server computes combat physics and multi-phase Boss AI at **30 ticks per second (TPS)** and streams state packets over local WebSockets to a **1920x1080 HTML5 Canvas** client running at **60 FPS** with linear interpolation (`lerp`).

## Demo

**Live Demo:** [https://tahaenasraoui-debug.github.io/gladiator-stream/](https://tahaenasraoui-debug.github.io/gladiator-stream/)

![Gladiator Stream Arena Demo](docs/assets/demo.gif)

| Desktop Stage (1440×900) | Mobile Stage (390×844) |
| :---: | :---: |
| ![Desktop](docs/assets/desktop.png) | ![Mobile](docs/assets/mobile.png) |

## Key Features

- **Anonymous Twitch IRC Bridge**: Connects anonymously to any public Twitch channel via `tmi.js` with zero OAuth tokens or broadcaster API keys required.
- **Authoritative 30Hz Game Loop**: Server-side state machine handling gladiator movement, weapon range checks, knockback vectors, and Boss AI telegraphs.
- **60 FPS Procedural Vector Canvas**: Zero external sprite sheets required. All gladiators, class weapons, boss animations, projectile arcs, and particle bursts are drawn procedurally via native HTML5 Canvas 2D primitives.
- **Dynamic Raid Scaling**: Boss maximum HP scales dynamically (`2500 Base HP + 650 HP per active gladiator`) while preserving current HP percentage.
- **Chat Flood Protection & Garbage Collection**: Built-in `2000ms` per-user command rate limiter and automatic `60s` idle gladiator despawning keep CPU and memory overhead minimal during large chat raids.
- **Offline Debug Simulator (`?debug=true`)**: Built-in control panel and REST endpoint (`/api/simulate`) to test crowd spawns, coordinated attacks, and boss kills locally without a live stream.

## System Architecture

```text
+-----------------------------------------------------------------------+
|                           TWITCH CHAT (IRC)                           |
|          Viewers type: !spawn warrior | !attack | !heal | !taunt      |
+-----------------------------------+-----------------------------------+
                                    | (WebSocket IRC Stream)
                                    v
+-----------------------------------------------------------------------+
|                       NODE.JS BACKEND (server.js)                     |
|                                                                       |
|  +---------------------+    +--------------------------------------+  |
|  | Per-User Rate Limit |--->| Command Parser & Entity Manager      |  |
|  | (2000ms Cooldown)   |    | (!spawn, !attack, !heal, !taunt)     |  |
|  +---------------------+    +------------------+-------------------+  |
|                                                |                      |
|                                                v                      |
|                             +--------------------------------------+  |
|                             | Authoritative Tick Engine (30 TPS)   |  |
|                             | - Boss AI Finite State Machine       |  |
|                             | - Range & Knockback Physics          |  |
|                             | - 60s Idle Entity Garbage Collector  |  |
|                             +------------------+-------------------+  |
+------------------------------------------------|----------------------+
                                                 | (ws:// State & VFX Packets)
                                                 v
+-----------------------------------------------------------------------+
|                OBS BROWSER SOURCE OVERLAY (public/arena.js)           |
|                                                                       |
|  - 1920x1080 Transparent Viewport (rgba(0,0,0,0))                     |
|  - 60 FPS requestAnimationFrame Loop with Linear Interpolation (lerp) |
|  - Procedural Boss & Class Renderer + Floating Combat Text Engine     |
+-----------------------------------------------------------------------+

```

## Quick Start

### Prerequisites

* **Node.js** `>= 18.0.0`
* **npm** `>= 9.0.0`
* **OBS Studio** or **Streamlabs Desktop** (optional for local testing)

### 1. Clone & Install

```bash
git clone https://github.com/tahaenasraoui-debug/gladiator-stream.git
cd gladiator-stream
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env` (or create a `.env` file in the root directory):

```ini
PORT=3000
TWITCH_CHANNEL=your_twitch_username
```

### 3. Run the Server

```bash
# Production start
npm start

# Development mode (auto-reload)
npm run dev

```

Endpoints available once running:

* **Full Painted Arena Stage**: `http://localhost:3000`
* **OBS Transparent Browser Source**: `http://localhost:3000/?obs=true`
* **Interactive Simulator Drawer Open**: `http://localhost:3000/?debug=true`

## OBS & Streamlabs Configuration

1. Open **OBS Studio** and select your target Scene.
2. Under **Sources**, click **Add (`+`)** -> **Browser**.
3. Configure the Browser Source with the following parameters:

| Parameter | Value |
| --- | --- |
| **URL** | `http://localhost:3000/?obs=true` |
| **Width** | `1920` |
| **Height** | `1080` |
| **Use custom frame rate** | Enabled (`60` FPS) |
| **Custom CSS** | Leave empty (native `rgba(0,0,0,0)` background) |
| **Refresh browser when scene becomes active** | Enabled |

4. Place the Browser Source layer above your game capture or camera source. (Use `http://localhost:3000` without `?obs=true` for a standalone colosseum stage background.)

## Gameplay & Mechanics

### Chat Commands

| Command | Cooldown | Description |
| --- | --- | --- |
| `!spawn warrior` | `2.0s` | Spawns (or switches class to) a high-HP melee **Warrior**. |
| `!spawn archer` | `2.0s` | Spawns (or switches class to) a long-range **Archer**. |
| `!spawn mage` | `2.0s` | Spawns (or switches class to) an arcane **Mage** with boosted AoE healing. |
| `!spawn rogue` | `2.0s` | Spawns (or switches class to) an agile **Rogue** with `38%` crit and flanking backstabs. |
| `!attack` | `2.0s` | Moves within weapon range and strikes the Boss, building **Raid Combo** and **Ultimate** charge. |
| `!dodge` / `!roll` | `2.0s` | Dashes away from (or through near walls) the Boss. Evading a Boss strike triggers **Perfect Dodge** (`0` DMG, `+40%` Ult, guaranteed next-hit crit). |
| `!heal` | `2.0s` | Emits a `260px` healing aura restoring HP to the caster and nearby allies (`+20%` Ult). |
| `!taunt` | `2.0s` | Forces Boss aggro onto the caster (`+50%` DEF for `8s`, `+25%` Ult). Using during Boss `WINDUP` **Intercepts** (`-25%` Boss strike damage). |
| `!ult` / `!ultimate` | `2.0s` | At `100%` Ult charge, unleashes a class-unique Ultimate (`Earthshatter` stagger, `Arrow Storm`, `Arcane Meteor` + team heal, or `Shadow Blitz`). |

### Class Specifications

| Class | Base HP | Base ATK | Attack Range | Move Speed | Role Notes |
| --- | --- | --- | --- | --- | --- |
| **Warrior** | `160 HP` | `24 DMG` | `110 px` (Melee) | `7 px/tick` | `+15%` DMG while taunting; **Earthshatter** ult staggers the Boss (`+25%` DMG taken) |
| **Archer** | `100 HP` | `32 DMG` | `480 px` (Long) | `9 px/tick` | `+15%` DMG at `280+ px` range; **Arrow Storm** ult rains 7 arrows from the sky |
| **Mage** | `90 HP` | `38 DMG` | `380 px` (Mid) | `6 px/tick` | `!heal` restores **+55 HP**; **Arcane Meteor** ult bursts Boss & heals all allies `+30 HP` |
| **Rogue** | `105 HP` | `30 DMG` | `130 px` (Melee) | `11 px/tick` | `38%` base crit, `+20%` **Backstab** behind Boss; **Shadow Blitz** dashes through Boss |

### Boss Roster & Multi-Phase AI

Defeating a Boss cycles through 6 boss encounters (or switch directly in the simulator drawer / `POST /api/boss`):

| Boss | Title | Base HP | Arena Theme |
| --- | --- | --- | --- |
| **Brutus the Iron Butcher** | Pit champion of the sunken sands | `2,500 HP` | Sandstone colosseum |
| **Lady Corvus of the Bell** | Warden of the plague tower | `2,800 HP` | Slate storm arcade |
| **Oakhide the Bog Stalker** | Ancient marsh behemoth | `3,100 HP` | Mossy marsh ruin |
| **Sir Veylen the Broken** | Oathbound siege knight | `3,400 HP` | Ashen battlements |
| **Kiln-Keeper Maren** | Master of the brass foundry | `3,700 HP` | Ember foundry |
| **Archon Voss of the Salt Flats** | Executioner of the dry sea | `4,000 HP` | Ochre desert pit |

Each encounter progresses through three combat phases:

1. **`IDLE`**: Selects an aggro target (prioritizing active `!taunt` units) and stalks horizontally toward them.
2. **`WINDUP`**: Renders floor/sky telegraphs before striking (`1.5s` in Phase 1, faster in Phases 2 & 3):
   * **`AOE_SLAM`**: `320px` omnidirectional shockwave around the Boss (`38 Base DMG` + knockback).
   * **`CLEAVE`**: `240px` directional frontal strike (`48 Base DMG` + knockback).
   * **`METEOR_RAIN`** *(Phase 2+, `<=60%` HP)*: Calls down up to 3 targeted sky meteors (`95px` radius, `44 Base DMG`).
   * **`BULL_CHARGE`** *(Phase 3, `<=25%` HP)*: Charges across a `540px` telegraphed runway (`52 Base DMG`).
3. **`STRIKE` (`0.5s`)**: Evaluates hitboxes, triggers hit-stop and camera shake, rewards **Perfect Dodges**, and respawns knocked-out fighters at the arena perimeter.
4. **`STAGGERED` / `COOLDOWN`**: Recovery windows before returning to `IDLE`.

### Procedural Web Audio & Raid Simulator

- **OBS-Safe Audio (`public/audio.js`)**: Zero external sound files; procedural Web Audio synthesizer muted by default for OBS (enable with `?sound=true` or the `Audio` toggle / `M` hotkey).
- **Simulator Drawer (`Controls` button / `?debug=true` / GitHub Pages)**: Includes **Auto-Raid** (`A` key), a 6-boss selector + **Next boss**, class spawn buttons, crowd actions, **OBS alpha** checkerboard preview (`B` key), and keyboard shortcuts (`1-4`, `Space`, `U`, `D`, `H`, `T`, `A`, `M`, `B`).

When Boss HP reaches `0`, a victory summary displays the player who landed the final blow along with the **Top 5 Damage Dealers** leaderboard before spawning the next Boss in the roster.

## WebSocket & REST Protocol

### WebSocket Payloads (`ws://localhost:3000`)

Server packets use the JSON envelope `{ "type": "<EVENT_TYPE>", "payload": { ... } }`:

| Event Type | Frequency | Description |
| --- | --- | --- |
| `STATE_TICK` | `30 Hz` (`33.3ms`) | Snapshot of Boss state/phase/tier, Raid Combo, active gladiators (HP, Ult %, buffs), and timers. |
| `ATTACK_VFX` | On `!attack` | Triggers melee slash arcs or feathered/arcane projectile trajectories. |
| `DODGE_VFX` / `PERFECT_DODGE` | On `!dodge` / Evade | Renders dash afterimages and golden Perfect Dodge shockwaves. |
| `ULTIMATE_VFX` / `BOSS_STAGGER` | On `!ult` | Triggers class ultimate cinematics and Warrior stagger interruptions. |
| `BOSS_PHASE` | On `60%` / `25%` HP | Announces Boss phase transitions (`ENRAGED`, `APOCALYPSE`). |
| `FLOATING_TEXT` | On Hit / Heal / Buff | Renders floating combat numbers (`CRIT`, `BACKSTAB`, `ULT`, `DAMAGE`, `HEAL`, `BUFF`). |
| `BOSS_TELEGRAPH` | On Boss `WINDUP` | Draws floor/sky telegraph danger zones (`AOE_SLAM`, `CLEAVE`, `METEOR_RAIN`, `BULL_CHARGE`). |
| `BOSS_IMPACT` | On Boss `STRIKE` | Triggers hit-stop, screen shake, ground fissures, and impact particle bursts. |
| `BOSS_DEFEATED` | On Boss `0 HP` | Displays the victory banner and Top 5 leaderboard array. |

### Local Simulation Endpoints

Inject synthetic chat commands or switch bosses via HTTP `POST` for local testing or custom automation:

```bash
curl -X POST http://localhost:3000/api/simulate \
  -H "Content-Type: application/json" \
  -d '{"username": "mira_k", "message": "!spawn warrior"}'

curl -X POST http://localhost:3000/api/boss \
  -H "Content-Type: application/json" \
  -d '{"bossId": "corvus"}'
```

## Project Structure

```text
gladiator-stream/
├── LICENSE               # MIT license
├── package.json          # Project metadata and dependencies (express, ws, tmi.js, dotenv)
├── .env.example          # Example environment configuration (PORT, TWITCH_CHANNEL)
├── server.js             # Twitch IRC bridge, rate limiter, 30Hz physics/AI loop, WS server
├── README.md             # Project documentation
├── assets/
│   └── demo.png          # Demo screenshot / GIF
├── tests/                # Unit & integration tests (node --test)
└── public/
    ├── index.html        # 1920x1080 OBS overlay DOM, Boss HUD, Victory Banner, Debug UI
    ├── style.css         # Transparent layout, HUD bars, and keyframe animations
    ├── audio.js          # Zero-asset procedural Web Audio SFX engine
    └── arena.js          # 60FPS Canvas 2D renderer, particle pool, dual-mode engine & VFX
```

## Contributing

Contributions, bug reports, and feature suggestions are welcome. For larger changes or new features, please open an issue first to discuss the approach before writing code.

1. Fork the repository and create a branch from `main` (e.g., `git checkout -b fix/short-description` or `feat/short-description`).
2. Keep pull requests focused on a single change and follow the existing code style.
3. Run the local checks before opening a PR:

   ```bash
   npm test
   node --check server.js
   node --check public/arena.js
   ```

4. Open a Pull Request describing what changed and why (include a screenshot or GIF for overlay/UI changes, and link any related issue).

Never commit `.env` files or Twitch credentials.

When reporting bugs, please include steps to reproduce, expected vs. actual behavior, and your environment details (OS, Node.js version, and browser/OBS version).

## License

Released under the [MIT License](LICENSE).
