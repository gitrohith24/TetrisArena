import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Radio, Zap } from 'lucide-react';
import {
  BOARD_WIDTH,
  INPUT,
  TetrisGame,
  VISIBLE_HEIGHT,
  chooseBotPlacement,
} from '@tetris-arena/engine';
import { Navbar } from '../components/Navbar';
import { FallingBlocksBg } from '../components/FallingBlocksBg';
import { renderTetrisBoard } from '../canvas/renderBoard';

const PREVIEW_CELL = 22;

export function HomePage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hud, setHud] = useState({ score: 0, lines: 0, level: 1 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = BOARD_WIDTH * PREVIEW_CELL;
    const h = VISIBLE_HEIGHT * PREVIEW_CELL;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let game = new TetrisGame({
      mode: 'classic',
      seed: Math.floor(Math.random() * 1_000_000),
      skipCountdown: true,
    });

    let targetMove: { x: number; rotation: number } | null = null;
    let pieceTicks = 0;
    let flashRows: number[] = [];
    let flashTimer = 0;
    let animId = 0;
    let frameCounter = 0;

    const stepLoop = () => {
      frameCounter++;

      if (frameCounter % 4 === 0) {
        if (game.status === 'gameover') {
          game = new TetrisGame({
            mode: 'classic',
            seed: Math.floor(Math.random() * 1_000_000),
            skipCountdown: true,
          });
          targetMove = null;
          pieceTicks = 0;
        }

        if (!targetMove) {
          const chosen = chooseBotPlacement(
            game.board,
            game.activePiece.type,
            'hard',
            0.99,
          );
          targetMove = chosen ? { x: chosen.x, rotation: chosen.rotation } : null;
          pieceTicks = 0;
        }

        let mask = 0;
        pieceTicks++;

        if (targetMove) {
          if (game.activePiece.rotation !== targetMove.rotation && pieceTicks < 10) {
            mask |= INPUT.ROTATE_CW;
          } else if (game.activePiece.x < targetMove.x && pieceTicks < 18) {
            mask |= INPUT.RIGHT;
          } else if (game.activePiece.x > targetMove.x && pieceTicks < 18) {
            mask |= INPUT.LEFT;
          } else {
            mask |= INPUT.HARD_DROP;
            targetMove = null;
          }
        } else {
          mask |= INPUT.HARD_DROP;
        }

        const events = game.tick(mask);
        game.tick(0);

        for (const ev of events) {
          if (ev.type === 'clear' && ev.clearedRows && ev.clearedRows.length > 0) {
            flashRows = ev.clearedRows;
            flashTimer = 14;
          }
        }

        setHud({ score: game.score, lines: game.lines, level: game.level });
      }

      if (flashTimer > 0) flashTimer--;

      renderTetrisBoard(ctx, game.board, game.activePiece, {
        cellSize: PREVIEW_CELL,
        glowIntensity: 1.25,
        ghostOpacity: 0.3,
        flashRows: flashTimer > 0 ? flashRows : undefined,
        flashProgress: flashTimer > 0 ? 1 - flashTimer / 14 : undefined,
      });

      animId = requestAnimationFrame(stepLoop);
    };

    animId = requestAnimationFrame(stepLoop);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div className="arena-grid-bg relative flex min-h-screen flex-col overflow-hidden">
      {/* Faint Ambient Center Glow (Same Cyan #00F0FF as Quick Play) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background: [
            'radial-gradient(640px circle at 50% 48%, rgba(0, 240, 255, 0.13), transparent 68%)',
            'radial-gradient(460px circle at 80% 54%, rgba(0, 240, 255, 0.08), transparent 62%)',
          ].join(', '),
        }}
      />

      {/* Full-viewport falling neon tetrominoes */}
      <FallingBlocksBg />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-between gap-12 px-6 py-12 lg:flex-row lg:px-10">
          {/* Left Hero Column */}
          <section className="max-w-xl space-y-7">
            <div className="inline-flex items-center gap-2 rounded border border-[#FF006E]/40 bg-[#FF006E]/10 px-3.5 py-1.5 backdrop-blur-sm">
              <Zap className="h-3.5 w-3.5 text-[#FF006E]" />
              <span className="font-display text-[11px] font-bold tracking-[0.18em] text-[#FF006E] uppercase">
                Competitive Neon Arena · Live Engine
              </span>
            </div>

            <h1 className="font-display text-5xl leading-[1.08] font-black tracking-tight sm:text-6xl">
              <span className="neon-cyan-text">Play.</span>{' '}
              <span className="neon-pink-text">Compete.</span>
              <br />
              <span className="text-white">Dominate.</span>
            </h1>

            <p className="font-mono-tech max-w-md text-sm leading-relaxed text-slate-400 sm:text-base">
              The ultimate competitive Tetris arena. Six game modes, glowing 144Hz neon
              physics, real-time versus, and verified leaderboards — no account required.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/play"
                className="neon-cyan-btn quick-play-pulse font-display inline-flex items-center gap-2.5 rounded px-7 py-3.5 text-xs font-extrabold tracking-[0.18em] uppercase"
              >
                <Play className="h-4 w-4 fill-current" />
                Quick Play
              </Link>

              <Link
                to="/versus"
                className="font-display inline-flex items-center gap-2.5 rounded border border-white/20 bg-[#06070B]/70 px-7 py-3.5 text-xs font-bold tracking-[0.18em] text-slate-200 uppercase backdrop-blur-sm transition hover:border-[#00F0FF]/60 hover:text-[#00F0FF]"
              >
                <Radio className="h-4 w-4 text-[#FF006E]" />
                Versus Arena
              </Link>
            </div>
          </section>

          {/* Right Live Preview Board */}
          <section className="flex flex-col items-center">
            <span className="font-display mb-3 text-[11px] font-bold tracking-[0.25em] text-[#00F0FF]/80 uppercase">
              Live Preview
            </span>

            <div className="board-glow-frame rounded bg-[#070910] p-1">
              <canvas
                ref={canvasRef}
                style={{
                  width: `${BOARD_WIDTH * PREVIEW_CELL}px`,
                  height: `${VISIBLE_HEIGHT * PREVIEW_CELL}px`,
                }}
                className="block rounded-sm"
              />
            </div>

            <div className="font-mono-tech mt-3 flex w-full items-center justify-between px-1 text-xs">
              <div>
                <span className="text-slate-500">SCORE </span>
                <span className="font-bold text-[#00F0FF]">
                  {hud.score.toLocaleString()}
                </span>
              </div>
              <div>
                <span className="text-slate-500">LINES </span>
                <span className="font-bold text-[#FF006E]">{hud.lines}</span>
              </div>
              <div>
                <span className="text-slate-500">LVL </span>
                <span className="font-bold text-[#B026FF]">{hud.level}</span>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}