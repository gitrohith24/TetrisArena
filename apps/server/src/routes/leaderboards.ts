import type { FastifyInstance } from 'fastify';
import type { GameMode } from '@tetris-arena/engine';
import { db } from '../db/store.js';
import type { StoredVerifiedRun } from '../db/store.js';

export interface LeaderboardEntry {
  rank: number;
  runId: string;
  userId: string;
  username: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  createdAt: string;
}

const VALID_MODES = new Set<GameMode>([
  'classic',
  'sprint',
  'ultra',
  'cheese',
  'ai_versus',
]);

function isBetterRun(
  candidate: StoredVerifiedRun,
  currentBest: StoredVerifiedRun,
  mode: GameMode,
): boolean {
  if (mode === 'sprint' || mode === 'cheese') {
    return candidate.durationMs < currentBest.durationMs;
  }
  if (candidate.score !== currentBest.score) {
    return candidate.score > currentBest.score;
  }
  return candidate.lines > currentBest.lines;
}

export async function registerLeaderboardRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get<{
    Params: { mode: string };
    Querystring: { limit?: string };
  }>('/api/leaderboards/:mode', async (req, reply) => {
    const mode = req.params.mode as GameMode;
    if (!VALID_MODES.has(mode)) {
      return reply.code(400).send({ error: 'Unsupported leaderboard mode.' });
    }

    const parsedLimit = Number(req.query?.limit ?? 25);
    const limit = Number.isFinite(parsedLimit)
      ? Math.max(1, Math.min(100, Math.floor(parsedLimit)))
      : 25;

    const bestByUser = new Map<string, StoredVerifiedRun>();

    for (const run of db.getRuns()) {
      if (run.mode !== mode) continue;
      const existing = bestByUser.get(run.userId);
      if (!existing || isBetterRun(run, existing, mode)) {
        bestByUser.set(run.userId, run);
      }
    }

    const sorted = Array.from(bestByUser.values()).sort((a, b) => {
      if (mode === 'sprint' || mode === 'cheese') {
        return a.durationMs - b.durationMs;
      }
      if (b.score !== a.score) return b.score - a.score;
      return b.lines - a.lines;
    });

    const entries: LeaderboardEntry[] = sorted.slice(0, limit).map((run, idx) => ({
      rank: idx + 1,
      runId: run.id,
      userId: run.userId,
      username: run.username,
      mode: run.mode,
      score: run.score,
      lines: run.lines,
      durationMs: run.durationMs,
      pps: run.pps,
      createdAt: run.createdAt,
    }));

    return reply.send({ mode, entries });
  });
}