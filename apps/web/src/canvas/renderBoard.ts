import {
  BOARD_WIDTH,
  BUFFER_HEIGHT,
  PIECE_COLORS,
  PIECE_SHAPES,
  VISIBLE_HEIGHT,
  getGhostY,
  getPieceCells,
} from '@tetris-arena/engine';
import type { ActivePiece, Board, CellValue, PieceType } from '@tetris-arena/engine';

export interface RenderOptions {
  cellSize: number;
  glowIntensity: number; // 0 (off) to 1.5 (intense)
  ghostOpacity: number;  // 0 to 0.6
  colorblindMode?: boolean;
  flashRows?: number[];  // Absolute board rows currently flashing on line clear
  flashProgress?: number; // 0..1
}

export function drawNeonBlock(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  size: number,
  type: Exclude<CellValue, null>,
  glowIntensity: number,
  colorblindMode = false,
): void {
  const palette = PIECE_COLORS[type];
  const pad = 1.5;
  const x = px + pad;
  const y = py + pad;
  const w = size - pad * 2;
  const h = size - pad * 2;

  ctx.save();

  // Outer neon bloom glow
  if (glowIntensity > 0) {
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = Math.round(14 * glowIntensity);
  }

  // Main luminous fill
  ctx.fillStyle = palette.fill;
  ctx.fillRect(x, y, w, h);

  // Reset shadow for crisp inner specular details
  ctx.shadowBlur = 0;

  // Bright top/left bevel highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(x, y, w, 2.5);
  ctx.fillRect(x, y, 2.5, h);

  // Dark bottom/right inner bevel
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.fillRect(x, y + h - 2.5, w, 2.5);
  ctx.fillRect(x + w - 2.5, y, 2.5, h);

  // Subtle glowing core
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(x + 4, y + 4, Math.max(0, w - 8), Math.max(0, h - 8));

  // Optional colorblind geometric symbol inside each block
  if (colorblindMode && type !== 'G') {
    ctx.strokeStyle = 'rgba(5, 7, 11, 0.75)';
    ctx.lineWidth = 1.75;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const r = w * 0.22;

    ctx.beginPath();
    if (type === 'I') {
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
    } else if (type === 'O') {
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    } else if (type === 'T') {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.lineTo(cx - r, cy + r);
      ctx.closePath();
    } else if (type === 'S') {
      ctx.moveTo(cx - r, cy + r);
      ctx.lineTo(cx + r, cy - r);
    } else if (type === 'Z') {
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
    } else if (type === 'J') {
      ctx.rect(cx - r, cy - r, r * 2, r * 2);
    } else if (type === 'L') {
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx, cy + r);
      ctx.moveTo(cx - r, cy);
      ctx.lineTo(cx + r, cy);
    }
    ctx.stroke();
  }

  ctx.restore();
}

export function renderTetrisBoard(
  ctx: CanvasRenderingContext2D,
  board: Board,
  activePiece: ActivePiece | null,
  options: RenderOptions,
): void {
  const { cellSize, glowIntensity, ghostOpacity, colorblindMode = false } = options;
  const width = BOARD_WIDTH * cellSize;
  const height = VISIBLE_HEIGHT * cellSize;

  // Deep obsidian playfield background
  ctx.fillStyle = '#070910';
  ctx.fillRect(0, 0, width, height);

  // Subtle internal matrix gridlines
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.055)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let col = 1; col < BOARD_WIDTH; col++) {
    const x = col * cellSize + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let row = 1; row < VISIBLE_HEIGHT; row++) {
    const y = row * cellSize + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Draw locked stack cells
  for (let row = BUFFER_HEIGHT; row < BUFFER_HEIGHT + VISIBLE_HEIGHT; row++) {
    const line = board[row];
    if (!line) continue;
    const screenY = (row - BUFFER_HEIGHT) * cellSize;

    for (let col = 0; col < BOARD_WIDTH; col++) {
      const cell = line[col];
      if (cell) {
        drawNeonBlock(
          ctx,
          col * cellSize,
          screenY,
          cellSize,
          cell,
          glowIntensity * 0.8,
          colorblindMode,
        );
      }
    }
  }

  // Draw ghost piece + active falling piece
  if (activePiece) {
    const palette = PIECE_COLORS[activePiece.type];

    // Ghost landing shadow
    if (ghostOpacity > 0) {
      const ghostY = getGhostY(board, activePiece);
      const ghostCells = getPieceCells({ ...activePiece, y: ghostY });

      ctx.save();
      ctx.strokeStyle = palette.fill;
      ctx.fillStyle = palette.fill;
      for (const [gx, gy] of ghostCells) {
        const visRow = gy - BUFFER_HEIGHT;
        if (visRow < 0) continue;
        const px = gx * cellSize + 2;
        const py = visRow * cellSize + 2;
        const s = cellSize - 4;

        ctx.globalAlpha = ghostOpacity * 0.25;
        ctx.fillRect(px, py, s, s);
        ctx.globalAlpha = Math.min(1, ghostOpacity * 1.4);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, s, s);
      }
      ctx.restore();
    }

    // Active neon piece (brighter bloom so it pops off the stack)
    const activeCells = getPieceCells(activePiece);
    for (const [ax, ay] of activeCells) {
      const visRow = ay - BUFFER_HEIGHT;
      if (visRow < 0) continue;
      drawNeonBlock(
        ctx,
        ax * cellSize,
        visRow * cellSize,
        cellSize,
        activePiece.type,
        glowIntensity * 1.2,
        colorblindMode,
      );
    }
  }

  // Line-clear neon flash overlay
  if (options.flashRows && options.flashRows.length > 0 && options.flashProgress !== undefined) {
    const alpha = Math.max(0, 1 - options.flashProgress);
    ctx.save();
    ctx.fillStyle = `rgba(0, 240, 255, ${alpha * 0.65})`;
    for (const absRow of options.flashRows) {
      const visRow = absRow - BUFFER_HEIGHT;
      if (visRow >= 0 && visRow < VISIBLE_HEIGHT) {
        ctx.fillRect(0, visRow * cellSize, width, cellSize);
      }
    }
    ctx.restore();
  }
}

/** Draws a centered piece preview inside a small canvas (used for HOLD & NEXT boxes) */
export function renderMiniPiece(
  ctx: CanvasRenderingContext2D,
  pieceType: PieceType | null,
  cellSize: number,
  glowIntensity: number,
  dimmed = false,
): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!pieceType) return;

  const shape = PIECE_SHAPES[pieceType][0];
  let minX = 4;
  let maxX = 0;
  let minY = 4;
  let maxY = 0;
  for (const [x, y] of shape) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }

  const pieceW = (maxX - minX + 1) * cellSize;
  const pieceH = (maxY - minY + 1) * cellSize;
  const offsetX = (ctx.canvas.width - pieceW) / 2;
  const offsetY = (ctx.canvas.height - pieceH) / 2;

  ctx.save();
  if (dimmed) ctx.globalAlpha = 0.35;
  for (const [x, y] of shape) {
    drawNeonBlock(
      ctx,
      offsetX + (x - minX) * cellSize,
      offsetY + (y - minY) * cellSize,
      cellSize,
      pieceType,
      dimmed ? 0 : glowIntensity * 0.8,
    );
  }
  ctx.restore();
}