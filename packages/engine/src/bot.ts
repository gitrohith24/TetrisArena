import {
  clearLines,
  cloneBoard,
  createSpawnPiece,
  getGhostY,
  isValidPosition,
  lockPiece,
} from './board.js';
import { BOARD_HEIGHT, BOARD_WIDTH } from './constants.js';
import type {
  ActivePiece,
  Board,
  BotDifficulty,
  PieceType,
  RotationState,
} from './types.js';

export interface BotPlacement {
  x: number;
  rotation: RotationState;
  score: number;
}

export interface BotProfile {
  thinkIntervalTicks: number; // Lower = faster PPS
  mistakeChance: number;      // Chance of picking a suboptimal move
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  beginner: { thinkIntervalTicks: 54, mistakeChance: 0.42 },
  easy: { thinkIntervalTicks: 36, mistakeChance: 0.25 },
  medium: { thinkIntervalTicks: 22, mistakeChance: 0.12 },
  hard: { thinkIntervalTicks: 12, mistakeChance: 0.04 },
  grandmaster: { thinkIntervalTicks: 6, mistakeChance: 0 },
};

function evaluateBoard(board: Board, linesCleared: number): number {
  const heights: number[] = [];
  let holes = 0;

  for (let x = 0; x < BOARD_WIDTH; x++) {
    let colHeight = 0;
    let foundBlock = false;
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      if (board[y]?.[x] !== null) {
        if (!foundBlock) {
          colHeight = BOARD_HEIGHT - y;
          foundBlock = true;
        }
      } else if (foundBlock) {
        holes++;
      }
    }
    heights.push(colHeight);
  }

  const aggregateHeight = heights.reduce((sum, h) => sum + h, 0);
  let bumpiness = 0;
  for (let x = 0; x < BOARD_WIDTH - 1; x++) {
    bumpiness += Math.abs((heights[x] ?? 0) - (heights[x + 1] ?? 0));
  }

  const clearBonus = linesCleared === 4 ? 1.8 : linesCleared * 0.76;
  return clearBonus - aggregateHeight * 0.51 - holes * 0.65 - bumpiness * 0.18;
}

export function chooseBotPlacement(
  board: Board,
  pieceType: PieceType,
  difficulty: BotDifficulty,
  randomRoll = Math.random(),
): BotPlacement | null {
  const candidates: BotPlacement[] = [];
  const spawn = createSpawnPiece(pieceType);
  const rotations: RotationState[] = pieceType === 'O' ? [0] : [0, 1, 2, 3];

  for (const rotation of rotations) {
    for (let x = -2; x < BOARD_WIDTH + 1; x++) {
      const testPiece: ActivePiece = {
        type: pieceType,
        rotation,
        x,
        y: spawn.y,
      };
      if (!isValidPosition(board, testPiece)) continue;

      const landingY = getGhostY(board, testPiece);
      const simBoard = cloneBoard(board);
      lockPiece(simBoard, { ...testPiece, y: landingY });
      const { clearedCount } = clearLines(simBoard);

      candidates.push({
        x,
        rotation,
        score: evaluateBoard(simBoard, clearedCount),
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);

  const profile = BOT_PROFILES[difficulty];
  if (randomRoll < profile.mistakeChance && candidates.length > 1) {
    const maxIndex = Math.min(candidates.length - 1, 4);
    const chosenIndex = 1 + Math.floor(randomRoll * maxIndex);
    return candidates[chosenIndex] ?? candidates[0] ?? null;
  }

  return candidates[0] ?? null;
}