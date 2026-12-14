import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  BUFFER_HEIGHT,
  PIECE_SHAPES,
} from './constants.js';
import type { ActivePiece, Board, CellValue, PieceType } from './types.js';

export function createEmptyRow(): CellValue[] {
  return Array.from({ length: BOARD_WIDTH }, () => null);
}

export function createEmptyBoard(): Board {
  return Array.from({ length: BOARD_HEIGHT }, () => createEmptyRow());
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => [...row]);
}

export function getCell(board: Board, x: number, y: number): CellValue {
  if (x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) {
    return 'G'; // Treat out-of-bounds as solid wall
  }
  return board[y]?.[x] ?? null;
}

export function setCell(
  board: Board,
  x: number,
  y: number,
  value: CellValue,
): void {
  const row = board[y];
  if (row && x >= 0 && x < BOARD_WIDTH) {
    row[x] = value;
  }
}

export function createSpawnPiece(type: PieceType): ActivePiece {
  // Spawn centered horizontally just above the visible 20-row area
  return {
    type,
    rotation: 0,
    x: 3,
    y: BUFFER_HEIGHT - 2,
  };
}

export function getPieceCells(piece: ActivePiece): [number, number][] {
  const shape = PIECE_SHAPES[piece.type][piece.rotation];
  return shape.map(([dx, dy]) => [piece.x + dx, piece.y + dy]);
}

export function isValidPosition(board: Board, piece: ActivePiece): boolean {
  const cells = getPieceCells(piece);
  for (const [x, y] of cells) {
    if (x < 0 || x >= BOARD_WIDTH || y < 0 || y >= BOARD_HEIGHT) {
      return false;
    }
    if (board[y]?.[x] !== null) {
      return false;
    }
  }
  return true;
}

export function getGhostY(board: Board, piece: ActivePiece): number {
  let testY = piece.y;
  while (isValidPosition(board, { ...piece, y: testY + 1 })) {
    testY++;
  }
  return testY;
}

export function isGrounded(board: Board, piece: ActivePiece): boolean {
  return !isValidPosition(board, { ...piece, y: piece.y + 1 });
}

export function lockPiece(board: Board, piece: ActivePiece): boolean {
  const cells = getPieceCells(piece);
  let lockedAboveVisible = true;

  for (const [x, y] of cells) {
    setCell(board, x, y, piece.type);
    if (y >= BUFFER_HEIGHT) {
      lockedAboveVisible = false;
    }
  }

  // Returns true if piece locked entirely above visible top (lock-out top-out)
  return lockedAboveVisible;
}

export function clearLines(board: Board): {
  clearedCount: number;
  clearedRows: number[];
  isPerfectClear: boolean;
} {
  const clearedRows: number[] = [];
  const remaining: Board = [];

  for (let y = 0; y < BOARD_HEIGHT; y++) {
    const row = board[y];
    if (!row) continue;
    const isFull = row.every((cell) => cell !== null);
    if (isFull) {
      clearedRows.push(y);
    } else {
      remaining.push(row);
    }
  }

  const clearedCount = clearedRows.length;
  if (clearedCount > 0) {
    const freshRows = Array.from({ length: clearedCount }, () => createEmptyRow());
    const rebuilt = [...freshRows, ...remaining];
    for (let y = 0; y < BOARD_HEIGHT; y++) {
      const nextRow = rebuilt[y];
      if (nextRow) {
        board[y] = nextRow;
      }
    }
  }

  const isPerfectClear =
    clearedCount > 0 &&
    board.every((row) => row.every((cell) => cell === null));

  return { clearedCount, clearedRows, isPerfectClear };
}

/**
 * Injects garbage rows at the bottom of the board with a single open hole column.
 * Used for both Multiplayer Versus and Cheese Race mode.
 */
export function addGarbageLines(
  board: Board,
  lines: number,
  holeColumn: number,
): void {
  const safeHole = Math.max(0, Math.min(BOARD_WIDTH - 1, holeColumn));
  for (let i = 0; i < lines; i++) {
    board.shift();
    const garbageRow: CellValue[] = Array.from({ length: BOARD_WIDTH }, (_, col) =>
      col === safeHole ? null : 'G',
    );
    board.push(garbageRow);
  }
}