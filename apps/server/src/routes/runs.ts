import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { verifyReplay } from '@tetris-arena/engine';
import type { ReplayPayload } from '@tetris-arena/engine';
import { getAuthFromRequest } from '../auth/crypto.js';
import {
  db,
  evaluateUserAchievements,
  toPublicProfile,
} from '../db/store.js';

interface SubmitRunBody {
  replay?: ReplayPayload;
  claimedScore?: number;
  won?: boolean;
}

export async function registerRunRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Body: SubmitRunBody }>('/api/runs', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) {
      return reply.code(401).send({ error: 'Authentication required to submit runs.' });
    }

    const user = db.findUserById(auth.sub);
    if (!user) {
      return reply.code(401).send({ error: 'User session not found.' });
    }

    const replay = req.body?.replay;
    const claimedScore = req.body?.claimedScore;
    const claimedWon = Boolean(req.body?.won);

    if (
      !replay ||
      typeof replay.seed !== 'number' ||
      typeof replay.totalTicks !== 'number' ||
      !Array.isArray(replay.frames) ||
      typeof claimedScore !== 'number' ||
      !Number.isFinite(claimedScore) ||
      claimedScore < 0
    ) {
      return reply.code(400).send({ error: 'Invalid replay payload.' });
    }

    // Zen mode is sandbox/practice — allow recording without leaderboard/anti-cheat win check
    if (replay.mode === 'zen') {
      return reply.send({
        verified: true,
        mode: 'zen',
        xpEarned: 0,
        user: toPublicProfile(user),
      });
    }

    const result = verifyReplay(replay, claimedScore);

    // Anti-cheat sanity bounds
    const humanPpsCeiling = 16; // Generous ceiling above human/DAS bursts
    const outcomeMatches = !claimedWon || result.status === 'won';

    if (!result.valid || !outcomeMatches || result.pps > humanPpsCeiling) {
      return reply.code(422).send({
        verified: false,
        error: 'Replay failed server-side anti-cheat verification.',
        serverScore: result.score,
        serverStatus: result.status,
      });
    }

    const didWin = result.status === 'won' || (replay.mode === 'ai_versus' && claimedWon);
    const xpEarned = Math.max(
      25,
      Math.round(result.lines * 12 + result.score / 200 + (didWin ? 100 : 0)),
    );

    // Update server-authoritative player stats
    user.totalXp += xpEarned;
    user.gamesPlayed += 1;
    user.totalLines += result.lines;
    user.totalPiecesPlaced += result.piecesPlaced;

    if (replay.mode === 'classic') {
      user.bestClassicScore = Math.max(user.bestClassicScore, result.score);
    } else if (replay.mode === 'sprint' && result.status === 'won') {
      user.bestSprintMs =
        user.bestSprintMs === null
          ? result.durationMs
          : Math.min(user.bestSprintMs, result.durationMs);
    } else if (replay.mode === 'ultra') {
      user.bestUltraScore = Math.max(user.bestUltraScore, result.score);
    } else if (replay.mode === 'ai_versus') {
      if (didWin) user.wins += 1;
      else user.losses += 1;
    }

    // Update UTC Daily Missions
    for (const mission of user.dailyMissions) {
      if (mission.claimed) continue;
      if (mission.type === 'lines') {
        mission.progress = Math.min(mission.target, mission.progress + result.lines);
      } else if (mission.type === 'score') {
        mission.progress = Math.min(mission.target, mission.progress + result.score);
      } else if (mission.type === 'pieces') {
        mission.progress = Math.min(
          mission.target,
          mission.progress + result.piecesPlaced,
        );
      }
    }

    user.unlockedAchievements = evaluateUserAchievements(user);

    const runId = randomUUID();
    const playedAt = new Date().toISOString();

    user.history = [
      {
        id: runId,
        mode: replay.mode,
        score: result.score,
        lines: result.lines,
        durationMs: result.durationMs,
        pps: result.pps,
        xpEarned,
        verified: true,
        playedAt,
      },
      ...user.history,
    ].slice(0, 30);

    db.addVerifiedRun({
      id: runId,
      userId: user.id,
      username: user.username,
      mode: replay.mode,
      score: result.score,
      lines: result.lines,
      durationMs: result.durationMs,
      pps: result.pps,
      replay,
      createdAt: playedAt,
    });

    db.save();

    return reply.code(201).send({
      verified: true,
      runId,
      xpEarned,
      verifiedStats: result,
      user: toPublicProfile(user),
    });
  });

  // Fetch a single verified replay by ID for the Replay Viewer
  app.get<{ Params: { runId: string } }>('/api/runs/:runId', async (req, reply) => {
    const run = db.getRuns().find((r) => r.id === req.params.runId);
    if (!run) {
      return reply.code(404).send({ error: 'Replay not found.' });
    }
    return reply.send({ run });
  });
}