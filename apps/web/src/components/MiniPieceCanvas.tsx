import { useEffect, useRef } from 'react';
import type { PieceType } from '@tetris-arena/engine';
import { renderMiniPiece } from '../canvas/renderBoard';

interface MiniPieceCanvasProps {
  piece: PieceType | null;
  width?: number;
  height?: number;
  cellSize?: number;
  glowIntensity?: number;
  dimmed?: boolean;
}

export function MiniPieceCanvas({
  piece,
  width = 88,
  height = 56,
  cellSize = 16,
  glowIntensity = 1.1,
  dimmed = false,
}: MiniPieceCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    renderMiniPiece(ctx, piece, cellSize, glowIntensity, dimmed);
  }, [piece, width, height, cellSize, glowIntensity, dimmed]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: `${width}px`, height: `${height}px` }}
      className="block"
    />
  );
}