import { useEffect, useRef } from 'react';
import { ALL_PIECES, PIECE_COLORS, PIECE_SHAPES } from '@tetris-arena/engine';
import type { PieceType } from '@tetris-arena/engine';

interface FloatingPiece {
  type: PieceType;
  xRatio: number; // 0..1 across full viewport width
  y: number;
  cellSize: number;
  speedY: number;
  angle: number;
  spin: number;
  opacity: number;
}

const PIECE_COUNT = 36;

export function FallingBlocksBg() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let vw = window.innerWidth;
    let vh = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;

    const syncSize = () => {
      dpr = window.devicePixelRatio || 1;
      vw = Math.max(window.innerWidth, document.documentElement.clientWidth);
      vh = Math.max(window.innerHeight, document.documentElement.clientHeight);
      const targetW = Math.floor(vw * dpr);
      const targetH = Math.floor(vh * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    const makePiece = (index: number, initialSpread: boolean): FloatingPiece => {
      const type = ALL_PIECES[Math.floor(Math.random() * ALL_PIECES.length)] ?? 'T';
      // Spread evenly across horizontal lanes so left, center, and right all stay filled
      const laneBase = (index % 12) / 12;
      const xRatio = Math.min(0.98, Math.max(0.02, laneBase + Math.random() * (1 / 12)));
      const y = initialSpread
        ? ((index / PIECE_COUNT) + Math.random() * 0.08) * (vh + 160) - 80
        : -90 - Math.random() * 140;

      return {
        type,
        xRatio,
        y,
        cellSize: 13 + Math.random() * 9,
        speedY: 0.35 + Math.random() * 0.55,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.005,
        opacity: 0.1 + Math.random() * 0.14,
      };
    };

    const pieces: FloatingPiece[] = Array.from({ length: PIECE_COUNT }, (_, i) =>
      makePiece(i, true),
    );

    let animId = 0;

    const draw = () => {
      syncSize();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);

      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        if (!p) continue;

        if (!reducedMotion) {
          p.y += p.speedY;
          p.angle += p.spin;

          if (p.y > vh + 110) {
            pieces[i] = makePiece(i, false);
            continue;
          }
        }

        const shape = PIECE_SHAPES[p.type][0];
        const palette = PIECE_COLORS[p.type];
        const px = p.xRatio * vw;

        ctx.save();
        ctx.translate(px, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = palette.fill;
        ctx.shadowColor = palette.glow;
        ctx.shadowBlur = 16;

        for (const [cx, cy] of shape) {
          ctx.fillRect(
            (cx - 1.5) * p.cellSize,
            (cy - 1) * p.cellSize,
            p.cellSize - 1.5,
            p.cellSize - 1.5,
          );
        }
        ctx.restore();
      }

      if (!reducedMotion) {
        animId = requestAnimationFrame(draw);
      }
    };

    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', syncSize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 1,
      }}
    />
  );
}