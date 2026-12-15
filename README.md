<div align="center">

<a href="https://tetrisarena.vercel.app">
  <img src="docs/logo-banner.png" alt="TetrisArena" width="480" />
</a>

<br />

**Stack fast. Send garbage. Climb the ladder.**  
*Competitive 60fps browser Tetris with real-time Socket.IO 1v1, Glicko-2 matchmaking, server-verified replays, and automated tournament brackets.*

<p>
  <a href="https://tetrisarena.vercel.app">
    <img src="https://img.shields.io/badge/PLAY_LIVE-tetrisarena.vercel.app-00F0FF?style=for-the-badge&logo=vercel&logoColor=06070B" alt="Play Live" />
  </a>
  <a href="https://tetris-arena-server.onrender.com/api/health">
    <img src="https://img.shields.io/badge/API_SERVER-LIVE_ON_RENDER-00FF88?style=for-the-badge&logo=render&logoColor=06070B" alt="Server Status" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=06070B" alt="React" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Fastify-5-FFFFFF?style=flat-square&logo=fastify&logoColor=06070B" alt="Fastify" />
  <img src="https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-FF006E?style=flat-square" alt="PWA Ready" />
</p>

<br />

<a href="https://tetrisarena.vercel.app">
  <img src="docs/preview.png" alt="TetrisArena Starting Page" width="100%" />
</a>

<br />

**[Play Now](https://tetrisarena.vercel.app)** &nbsp;•&nbsp;
**[Live Versus Lobby](https://tetrisarena.vercel.app/versus)** &nbsp;•&nbsp;
**[Global Leaderboards](https://tetrisarena.vercel.app/leaderboards)** &nbsp;•&nbsp;
**[Tournaments](https://tetrisarena.vercel.app/tournaments)**

</div>

---

## Highlights

| Pillar | What's Built |
| :--- | :--- |
| **Deterministic Engine** | Pure TypeScript 10×40 playfield, 7-bag RNG, full SRS wall kicks, T-Spin detection, customizable DAS / ARR / DCD handling, and Vitest unit coverage |
| **6 Solo Modes** | **Classic Marathon**, **40-Line Sprint**, **2-Minute Ultra**, **Zen** (with undo), **Cheese Dig Race**, and **5-Tier AI Versus** |
| **Real-Time 1v1 Multiplayer** | Socket.IO **Ranked (Glicko-2)** & **Casual** matchmaking, 6-character **Private Rooms**, garbage attack sync, **Spectator Mode**, 15s reconnect grace, instant rematches, and live room chat + quick emotes |
| **Anti-Cheat & Replays** | Every leaderboard submission is re-simulated on the server from its deterministic input stream before ranking, with a frame-accurate `/replays/:runId` player (`0.5x`–`4x` + timeline scrubber) |
| **Progression & Social** | Instant guest sessions with 1-click account upgrade, XP & leveling, rank tiers, daily missions, pinnable achievements, **Friends Directory**, and **4P / 8P Automated Single-Elimination Cups** |
| **Installable PWA** | Service worker caching for offline single-player play and standalone app install on desktop and mobile |

---

## Controls

| Action | Default Keys |
| :--- | :--- |
| **Move Left / Right** | `←` / `→` |
| **Soft Drop / Hard Drop** | `↓` / `Space` |
| **Rotate CW / CCW / 180°** | `↑` or `X` / `Z` / `A` |
| **Hold Piece** | `C` or `Shift` |
| **Pause / Restart** | `Esc` / `R` |

> All keybinds, DAS/ARR/SDF handling, ghost piece opacity, neon glow intensity, colorblind symbols, and Web Audio synth volume can be customized in the in-game **Settings** modal. Mobile touch controls activate automatically on touch devices.

---

## Architecture & Tech Stack

TetrisArena is organized as a `pnpm` monorepo so the exact same deterministic game rules run both at 60fps in the browser and headless on the server for anti-cheat verification.

```text
TetrisArena/
├── packages/
│   └── engine/          # Pure TypeScript SRS rules, 7-bag RNG, AI bot, replay verifier & Vitest tests
├── apps/
│   ├── server/          # Fastify REST API, Socket.IO realtime rooms, Glicko-2 ratings & tournament engine
│   └── web/             # React + Vite + Tailwind CSS + HTML5 Canvas renderer + Web Audio synth + PWA
├── docs/
│   ├── logo-banner.png  # Wordmark header banner
│   └── preview.png      # Landing page showcase capture
└── render.yaml          # Render Blueprint deployment spec
```

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, HTML5 Canvas, Zustand, Web Audio API |
| **Backend** | Node.js 20, Fastify, Socket.IO, Glicko-2 Rating System, JWT Auth |
| **Engine & Testing** | Shared TypeScript Workspace (`@tetris-arena/engine`), Vitest |
| **Hosting** | Vercel (Frontend) & Render Blueprint (Backend) |

---

## Local Development

**Prerequisites:** Node.js `20+` and `pnpm`

```bash
# 1. Clone the repository
git clone [https://github.com/gitrohith24/TetrisArena.git](https://github.com/gitrohith24/TetrisArena.git)
cd TetrisArena

# 2. Install workspace dependencies
pnpm install

# 3. Run engine unit tests
pnpm test

# 4. Launch backend (localhost:4000) and frontend (localhost:5173) together
pnpm dev
```

<details>
<summary><strong>Environment Variables & Production Deployment</strong></summary>

Copy `.env.example` inside each app for custom environments:

- **Backend (`apps/server/.env`)**: `PORT`, `CORS_ORIGIN`, `JWT_SECRET`
- **Frontend (`apps/web/.env`)**: `VITE_API_URL`

**Deploying your own instance:**
1. **Backend (Render):** Create a new **Blueprint** pointing to this repo (`render.yaml` configures the build and health check automatically).
2. **Frontend (Vercel):** Import this repo with Root Directory set to `apps/web`, Framework Preset `Vite`, and `VITE_API_URL` pointing to your Render URL.
3. Update `CORS_ORIGIN` in `render.yaml` to match your live Vercel URL and push.

</details>

---

<div align="center">

### Enjoying TetrisArena?

If you found this project interesting or useful, consider giving it a **⭐ Star** on GitHub—it helps more players and developers discover it!

Built by **[Rohith](https://github.com/gitrohith24)** · Play live at **[tetrisarena.vercel.app](https://tetrisarena.vercel.app)**

</div>