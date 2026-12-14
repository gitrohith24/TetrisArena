export type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export type CellValue = PieceType | 'G' | null; // 'G' = Garbage block
export type RotationState = 0 | 1 | 2 | 3; // 0: Spawn, 1: R, 2: 2, 3: L
export type RotationDirection = 'cw' | 'ccw' | '180';
export type TSpinType = 'none' | 'mini' | 'full';

export type GameMode =
  | 'classic'
  | 'sprint'
  | 'ultra'
  | 'zen'
  | 'cheese'
  | 'ai_versus';

export type BotDifficulty =
  | 'beginner'
  | 'easy'
  | 'medium'
  | 'hard'
  | 'grandmaster';

export type Board = CellValue[][];

export interface ActivePiece {
  type: PieceType;
  rotation: RotationState;
  x: number;
  y: number;
}

export interface RotationResult {
  success: boolean;
  piece: ActivePiece;
  kickIndex: number; // 0..4 for SRS tests (4 = 5th kick test)
}

export interface HandlingSettings {
  dasMs: number; // Delayed Auto Shift (default 133ms)
  arrMs: number; // Auto Repeat Rate (default 10ms, 0 = instant)
  sdf: number;   // Soft Drop Factor (default 20, Infinity = sonic drop)
}