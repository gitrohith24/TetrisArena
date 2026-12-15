# TetrisArena

Competitive 60fps browser Tetris built as a TypeScript `pnpm` monorepo featuring a deterministic SRS game engine, real-time Socket.IO multiplayer with Glicko-2 matchmaking, server-verified leaderboards, watchable replays, and automated single-elimination tournament brackets.

## Features

- **Deterministic Core Engine (`@tetris-arena/engine`)**: 10×40 playfield, 7-bag RNG, SRS wall kicks, T-Spin detection, customizable DAS/ARR/DCD handling, garbage queues, AI bot, and compact input-stream replay serialization.
- **6 Single-Player Modes**: Classic Marathon, 40-Line Sprint, 2-Minute Ultra, Zen (with Undo), Cheese Dig Race, and 5-tier AI Versus.
- **Real-Time Multiplayer (`Socket.IO`)**: Ranked Glicko-2 matchmaking, Casual quick match, Private Rooms with 6-character codes, garbage attack sync, 15-second reconnect grace window, Spectator Mode, instant rematches, and live room chat + quick emotes.
- **Anti-Cheat & Watchable Replays**: Server-side deterministic replay re-simulation verifies scores before posting to global mode leaderboards, with a frame-accurate `/replays/:runId` viewer (`0.5x`–`4x` speeds + timeline scrubber).
- **Progression & Social**: Guest-to-account authentication, XP & leveling, rank tiers, daily missions, pinnable achievements, Friends directory, and 4-player / 8-player automated tournament brackets.
- **PWA Ready**: Offline-capable single-player via service worker and installable web app manifest.

## Monorepo Structure

```text
TetrisArena/
├── packages/engine/   # Pure TypeScript Tetris rules, bot AI, replay verifier & Vitest tests
├── apps/server/       # Fastify REST API + Socket.IO realtime server & Glicko-2 rating engine
├── apps/web/          # React + TypeScript + Vite + Tailwind CSS + HTML5 Canvas frontend
└── render.yaml        # Render deployment blueprint for the backend server
```

## Local Development

**Prerequisites:** Node.js 20+ and `pnpm`

```bash
# Install dependencies
pnpm install

# Run engine unit tests
pnpm test

# Start backend (http://localhost:4000) and frontend (http://localhost:5173)
pnpm dev
```

Or run them in separate terminals:

```bash
pnpm dev:server
pnpm dev:web
```

## Environment Variables

Copy `.env.example` in each app when deploying:

- **Server (`apps/server/.env`)**: `PORT`, `CORS_ORIGIN`, `JWT_SECRET`
- **Web (`apps/web/.env`)**: `VITE_API_URL`

## Deployment

- **Backend (Render)**: Connect this repo via Blueprint using `render.yaml`, then set `CORS_ORIGIN` to your live frontend URL.
- **Frontend (Vercel)**: Import this repo with Root Directory `apps/web`, Framework Preset `Vite`, and environment variable `VITE_API_URL` pointing to your Render backend URL.