import { describe, expect, it } from 'vitest';
import {
  addGarbageLines,
  clearLines,
  createEmptyBoard,
  createSpawnPiece,
  getGhostY,
  isValidPosition,
  setCell,
} from '../src/board.js';
import { ALL_PIECES, BOARD_HEIGHT, BOARD_WIDTH } from '../src/constants.js';
import { SevenBag } from '../src/rng.js';
import { detectTSpin, tryRotate } from '../src/rotation.js';

describe('SevenBag deterministic RNG', () => {
  it('deals all 7 unique pieces in every bag', () => {
    const bag = new SevenBag(12345);
    for (let round = 0; round < 5; round++) {
      const dealt = Array.from({ length: 7 }, () => bag.next());
      expect([...dealt].sort()).toEqual([...ALL_PIECES].sort());
    }
  });

  it('produces identical piece streams for the same seed', () => {
    const a = new SevenBag(98765);
    const b = new SevenBag(98765);
    const streamA = Array.from({ length: 30 }, () => a.next());
    const streamB = Array.from({ length: 30 }, () => b.next());
    expect(streamA).toEqual(streamB);
  });
});

describe('Board mechanics & Ghost piece', () => {
  it('calculates ghost landing row at the bottom of an empty board', () => {
    const board = createEmptyBoard();
    const piece = createSpawnPiece('T');
    // T rotation 0 occupies rows y and y+1, so bottom-most valid y is BOARD_HEIGHT - 2
    expect(getGhostY(board, piece)).toBe(BOARD_HEIGHT - 2);
  });

  it('clears completed lines and detects Perfect Clear', () => {
    const board = createEmptyBoard();
    for (let x = 0; x < BOARD_WIDTH; x++) {
      setCell(board, x, BOARD_HEIGHT - 1, 'I');
    }
    const result = clearLines(board);
    expect(result.clearedCount).toBe(1);
    expect(result.isPerfectClear).toBe(true);
  });

  it('injects garbage lines with a single open hole column', () => {
    const board = createEmptyBoard();
    addGarbageLines(board, 2, 4);
    expect(board[BOARD_HEIGHT - 1]?.[4]).toBeNull();
    expect(board[BOARD_HEIGHT - 1]?.[3]).toBe('G');
    expect(board[BOARD_HEIGHT - 2]?.[4]).toBeNull();
  });
});

describe('SRS Wall Kicks & T-Spin Detection', () => {
  it('kicks a vertical I-piece off the left wall when rotating clockwise', () => {
    const board = createEmptyBoard();
    // Vertical I-piece in rotation 3 pushed flush against left wall (x = -1 puts col 1 at x = 0)
    const piece = { type: 'I' as const, rotation: 3 as const, x: -1, y: 25 };
    expect(isValidPosition(board, piece)).toBe(true);

    const rotated = tryRotate(board, piece, 'cw');
    expect(rotated.success).toBe(true);
    expect(rotated.piece.rotation).toBe(0);
    expect(rotated.piece.x).toBeGreaterThanOrEqual(0);
  });

  it('detects a Full T-Spin when rotated into a 3-corner overhang', () => {
    const board = createEmptyBoard();
    // Build a classic T-Spin Double slot at rows 37..39
    setCell(board, 0, 37, 'G'); // overhang (top-left corner of T)
    setCell(board, 0, 39, 'G'); // bottom-left corner
    setCell(board, 2, 39, 'G'); // bottom-right corner

    // T piece sitting inside the slot pointing down (rotation 2) at x=0, y=37
    const tPiece = { type: 'T' as const, rotation: 2 as const, x: 0, y: 37 };
    expect(detectTSpin(board, tPiece, true, 1)).toBe('full');
    expect(detectTSpin(board, tPiece, false, 0)).toBe('none');
  });
});