import { I_KICKS, JLSTZ_KICKS, KICKS_180 } from './constants.js';
import type { Kick180Key, KickKey } from './constants.js';
import { getCell, isValidPosition } from './board.js';
import type {
  ActivePiece,
  Board,
  RotationDirection,
  RotationResult,
  RotationState,
  TSpinType,
} from './types.js';

export function getNextRotation(
  current: RotationState,
  dir: RotationDirection,
): RotationState {
  if (dir === 'cw') return ((current + 1) % 4) as RotationState;
  if (dir === 'ccw') return ((current + 3) % 4) as RotationState;
  return ((current + 2) % 4) as RotationState;
}

function getKickOffsets(
  pieceType: ActivePiece['type'],
  from: RotationState,
  to: RotationState,
  dir: RotationDirection,
): readonly (readonly [number, number])[] {
  if (pieceType === 'O') {
    return [[0, 0]];
  }
  if (dir === '180') {
    const key = `${from}>${to}` as Kick180Key;
    return KICKS_180[key];
  }
  const key = `${from}>${to}` as KickKey;
  return pieceType === 'I' ? I_KICKS[key] : JLSTZ_KICKS[key];
}

export function tryRotate(
  board: Board,
  piece: ActivePiece,
  dir: RotationDirection,
): RotationResult {
  const nextRot = getNextRotation(piece.rotation, dir);
  const kicks = getKickOffsets(piece.type, piece.rotation, nextRot, dir);

  for (let i = 0; i < kicks.length; i++) {
    const offset = kicks[i];
    if (!offset) continue;
    const [dx, dy] = offset;
    const candidate: ActivePiece = {
      type: piece.type,
      rotation: nextRot,
      x: piece.x + dx,
      y: piece.y + dy,
    };
    if (isValidPosition(board, candidate)) {
      return { success: true, piece: candidate, kickIndex: i };
    }
  }

  return { success: false, piece, kickIndex: -1 };
}

/**
 * Guideline 3-Corner T-Spin Detection.
 * Must be called immediately before locking when the last successful action was a rotation.
 */
export function detectTSpin(
  board: Board,
  piece: ActivePiece,
  lastActionWasRotation: boolean,
  lastKickIndex: number,
): TSpinType {
  if (piece.type !== 'T' || !lastActionWasRotation) {
    return 'none';
  }

  const corners: Record<string, [number, number]> = {
    tl: [piece.x, piece.y],
    tr: [piece.x + 2, piece.y],
    br: [piece.x + 2, piece.y + 2],
    bl: [piece.x, piece.y + 2],
  };

  const isOccupied = ([cx, cy]: [number, number]): boolean =>
    getCell(board, cx, cy) !== null;

  const tl = isOccupied(corners.tl!);
  const tr = isOccupied(corners.tr!);
  const br = isOccupied(corners.br!);
  const bl = isOccupied(corners.bl!);

  const totalOccupied = Number(tl) + Number(tr) + Number(br) + Number(bl);
  if (totalOccupied < 3) {
    return 'none';
  }

  // Front two corners face the pointing tip of the T piece
  let frontOccupied = 0;
  if (piece.rotation === 0) frontOccupied = Number(tl) + Number(tr);
  else if (piece.rotation === 1) frontOccupied = Number(tr) + Number(br);
  else if (piece.rotation === 2) frontOccupied = Number(br) + Number(bl);
  else frontOccupied = Number(bl) + Number(tl);

  // Kick index 4 (5th SRS test, e.g. T-Spin Triple) always upgrades to Full T-Spin
  if (frontOccupied === 2 || lastKickIndex === 4) {
    return 'full';
  }
  return 'mini';
}