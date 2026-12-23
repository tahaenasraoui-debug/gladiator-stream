# Gladiator Stream

Your Twitch chat fights a boss together, live on your stream. Viewers type `!join` and they are in: no extension, no login, no API keys.

[![CI](https://github.com/tahaenasraoui-debug/gladiator-stream/actions/workflows/ci.yml/badge.svg)](https://github.com/tahaenasraoui-debug/gladiator-stream/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-2ea44f?style=flat-square&logo=github)](https://tahaenasraoui-debug.github.io/gladiator-stream/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18.0.0-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

**[Play the live demo](https://tahaenasraoui-debug.github.io/gladiator-stream/)**. It runs in your browser, on a phone too. Type `!attack` in the chat box.

![Chat fighting a boss in the arena](docs/assets/demo.gif)

Built for the **Codex x TwitchCon Hackathon**.

## Quick start

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
git clone https://github.com/tahaenasraoui-debug/gladiator-stream.git
cd gladiator-stream
npm install
npm start -- --channel your_twitch_name
```

Then add it to OBS or Streamlabs:

1. Add a **Browser** source.
2. Set the URL to `http://localhost:3000/?obs=true`, width `1920`, height `1080`.
3. Place it above your game capture. The background is transparent and the top half of the screen stays clear.

Start the server before OBS. If OBS was opened first, right-click the source and choose **Refresh**.

To try it without going live, open `http://localhost:3000/?debug=true` and use the controls to add fighters or start an auto-raid.

If the server stops, the overlay disappears from your stream and comes back by itself when the server does.

## What viewers type

| Command | What it does |
| --- | --- |
| `!join` | Enter the arena as the class the raid needs most |
| `!spawn warrior` (or `archer`, `mage`, `rogue`) | Enter as, or switch to, that class |
| `!attack` | Hit the boss and charge your ultimate |
| `!dodge` | Avoid the next strike. Dodging a strike that would have hit you makes your next attack a guaranteed crit |
| `!heal` | Heal yourself and everyone near you |
| `!taunt` | Make the boss chase you and take half damage for 8 seconds |
| `!ult` | Unleash your ultimate once your name turns gold |

Any of these joins the raid, so a viewer whose first message is `!attack` is in the fight. Each viewer can act every 2 seconds and leaves after 60 seconds without a command.

## What you and your mods type

| Command | What it does |
| --- | --- |
| `!raid pause` / `!raid resume` | Freeze and continue the fight. Nobody loses their place or buffs |
| `!raid next` | Skip to the next boss |
| `!raid reset` | Restart the current fight |
| `!raid boss corvus` | Pick a boss: `brutus`, `corvus`, `oakhide`, `veylen`, `maren`, `voss` |

## Settings

Copy `.env.example` to `.env`, or set these as environment variables.

| Setting | Default | Meaning |
| --- | --- | --- |
| `TWITCH_CHANNEL` | none | Channel to read. Empty means simulator only |
| `STREAM_DELAY` | `4` | Seconds your viewers are behind you. Boss warnings last this much longer so chat can react |
| `MAX_FIGHTERS` | `60` | Arena size. Later viewers wait in a queue |
| `PORT` | `3000` | Server port |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` only if OBS runs on a second PC. Anyone on that network can then send commands |

`--channel` and `--port` on the command line override the file. In OBS, add `&sound=true` to the URL for sound effects.

## How the raid works

**Classes**

| Class | HP | Attack | Range | Strength | Ultimate |
| --- | --- | --- | --- | --- | --- |
| Warrior | 160 | 24 | 110 | +15% damage while taunting | **Earthshatter** staggers the boss (at most every 12 s) |
| Archer | 100 | 32 | 480 | +15% damage from far away | **Arrow storm** |
| Mage | 90 | 38 | 380 | Heals 55 instead of 35 | **Arcane meteor** also heals everyone for 30 |
| Rogue | 105 | 30 | 130 | 38% crit chance (others 22%), +20% from behind | **Shadow blitz** jumps through the boss |

**Bosses.** Six bosses take turns, each tougher than the last. Below 60% health a boss adds meteor strikes; below 25% it also charges across the arena. A callout above the boss names each attack and counts down.

**Crowd scaling.** Boss health follows the number of fighters. In simulation, with each viewer typing every 6 to 15 seconds, the first boss lasts 2 to 3 minutes with 1 viewer and just under 2 with 60. The last boss lasts about 3 to 4 minutes.

**Combos.** Attacks landing within 5.5 seconds of each other build a shared combo worth up to +30% damage.

**Credit.** The victory screen shows the top five by damage, plus the best healer, guard and dodger. Viewers who left mid-fight still count.

## How it is built

```text
Twitch chat ──> server.js ──> public/engine.js ──> WebSocket ──> public/arena.js (OBS)
                                     ▲
             live demo page ─────────┘  same rules, running in the browser
```

| File | Job |
| --- | --- |
| `public/engine.js` | All game rules, 30 ticks per second. No I/O, so it runs in Node and in the browser |
| `server.js` | Twitch chat, HTTP, WebSocket and settings |
| `public/art.js` | The fighters, bosses and arenas, all drawn in code |
| `public/arena.js` | Animation, effects, HUD and controls |
| `public/audio.js` | Sound effects synthesized with Web Audio |
| `tests/` | `node --test` suites for the rules, server and page |

There is no build step and there are no image or sound files. Fonts load from Google Fonts, with a system fallback.

### Control it from a Stream Deck or script

```bash
curl -X POST http://localhost:3000/api/raid -H "Content-Type: application/json" -d '{"action": "pause"}'
curl -X POST http://localhost:3000/api/boss -H "Content-Type: application/json" -d '{"bossId": "corvus"}'
curl -X POST http://localhost:3000/api/simulate -H "Content-Type: application/json" -d '{"username": "mira_k", "message": "!spawn warrior"}'
```

`/api/raid` accepts `pause`, `resume`, `next` and `reset`. WebSocket messages have the form `{ "type": "...", "payload": { ... } }`. `STATE_TICK` carries the full state 30 times a second; the other types are one-off effects such as `ATTACK_VFX`, `BOSS_TELEGRAPH` and `BOSS_DEFEATED`.

## Contributing

Contributions, bug reports, and feature suggestions are welcome. For larger changes or new features, please open an issue first to discuss the approach before writing code.

1. Fork the repository and create a branch from `main` (e.g., `git checkout -b fix/short-description` or `feat/short-description`).
2. Keep pull requests focused on a single change and follow the existing code style.
3. Run the local checks before opening a PR:

   ```bash
   npm test
   npm run check
   ```

4. Open a Pull Request describing what changed and why (include a screenshot or GIF for overlay/UI changes, and link any related issue).

Never commit `.env` files or Twitch credentials.

When reporting bugs, please include steps to reproduce, expected vs. actual behavior, and your environment details (OS, Node.js version, and browser/OBS version).

## License

Released under the [MIT License](LICENSE).
