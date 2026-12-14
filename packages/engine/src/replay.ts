import { TetrisGame } from './game.js';
import type { ReplayFrame } from './game.js';
import type { GameMode, HandlingSettings } from './types.js';

export interface ReplayPayload {
  mode: GameMode;
  seed: number;
  handling: HandlingSettings;
  totalTicks: number;
  frames: ReplayFrame[];
}

export interface VerifiedRunResult {
  valid: boolean;
  score: number;
  lines: number;
  level: number;
  durationMs: number;
  pps: number;
  piecesPlaced: number;
  tSpins: number;
  maxCombo: number;
  status: TetrisGame['status'];
}

export function exportReplay(game: TetrisGame): ReplayPayload {
  return {
    mode: game.mode,
    seed: game.seed,
    handling: { ...game.handling },
    totalTicks: game.tickCount,
    frames: game.replayFrames.map(([tick, mask]) => [tick, mask]),
  };
}

export function verifyReplay(
  payload: ReplayPayload,
  claimedScore?: number,
): VerifiedRunResult {
  // Reject absurdly long replays (> 60 minutes at 60Hz)
  if (payload.totalTicks < 0 || payload.totalTicks > 60 * 60 * 60) {
    return {
      valid: false,
      score: 0,
      lines: 0,
      level: 1,
      durationMs: 0,
      pps: 0,
      piecesPlaced: 0,
      tSpins: 0,
      maxCombo: 0,
      status: 'gameover',
    };
  }

  const game = new TetrisGame({
    mode: payload.mode,
    seed: payload.seed,
    handling: payload.handling,
    skipCountdown: true,
  });

  let frameIndex = 0;
  let activeMask = 0;

  for (let t = 0; t < payload.totalTicks; t++) {
    while (frameIndex < payload.frames.length) {
      const frame = payload.frames[frameIndex];
      if (!frame || frame[0] > t) break;
      if (frame[0] === t) {
        activeMask = frame[1];
      }
      frameIndex++;
    }
    game.tick(activeMask);
    if (game.status === 'won' || game.status === 'gameover') {
      break;
    }
  }

  const scoreMatches = claimedScore === undefined || claimedScore === game.score;

  return {
    valid: scoreMatches,
    score: game.score,
    lines: game.lines,
    level: game.level,
    durationMs: game.getElapsedMs(),
    pps: game.getPps(),
    piecesPlaced: game.piecesPlaced,
    tSpins: game.tSpins,
    maxCombo: game.maxCombo,
    status: game.status,
  };
}