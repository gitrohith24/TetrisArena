import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Pause,
  Play,
  RotateCcw,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  BOARD_WIDTH,
  TetrisGame,
  VISIBLE_HEIGHT,
} from '@tetris-arena/engine';
import type { PieceType, ReplayPayload } from '@tetris-arena/engine';
import { renderTetrisBoard } from '../canvas/renderBoard';
import { MiniPieceCanvas } from '../components/MiniPieceCanvas';
import { arenaApi } from '../network/api';
import type { StoredReplayRun } from '../network/api';
import { useSettingsStore } from '../stores/settingsStore';

const MAIN_CELL = 28;
const TICK_MS = 1000 / 60;
const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

interface ReplayHudSnapshot {
  tick: number;
  score: number;
  level: number;
  lines: number;
  combo: number;
  pps: number;
  elapsedMs: number;
  holdPiece: PieceType | null;
  canHold: boolean;
  nextQueue: PieceType[];
  callout: string | null;
  finished: boolean;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths,
  ).padStart(2, '0')}`;
}

function buildEngineAtTick(payload: ReplayPayload, targetTick: number): {
  game: TetrisGame;
  frameIndex: number;
  activeMask: number;
} {
  const game = new TetrisGame({
    mode: payload.mode,
    seed: payload.seed,
    handling: payload.handling,
    skipCountdown: true,
  });

  let frameIndex = 0;
  let activeMask = 0;
  const clampedTarget = Math.max(0, Math.min(targetTick, payload.totalTicks));

  for (let t = 0; t < clampedTarget; t++) {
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

  return { game, frameIndex, activeMask };
}

export function ReplayViewerPage() {
  const { runId } = useParams<{ runId: string }>();

  const [run, setRun] = useState<StoredReplayRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [copiedLink, setCopiedLink] = useState(false);

  const glowIntensity = useSettingsStore((s) => s.glowIntensity);
  const ghostOpacity = useSettingsStore((s) => s.ghostOpacity);
  const colorblindMode = useSettingsStore((s) => s.colorblindMode);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<{
    game: TetrisGame;
    frameIndex: number;
    activeMask: number;
    flashRows: number[];
    flashTimer: number;
    calloutText: string | null;
    calloutTimer: number;
  } | null>(null);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const speedRef = useRef(speed);
  speedRef.current = speed;

  const [hud, setHud] = useState<ReplayHudSnapshot>({
    tick: 0,
    score: 0,
    level: 1,
    lines: 0,
    combo: -1,
    pps: 0,
    elapsedMs: 0,
    holdPiece: null,
    canHold: true,
    nextQueue: [],
    callout: null,
    finished: false,
  });

  const syncHudFromSim = useCallback((totalTicks: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const { game } = sim;
    const finished =
      game.tickCount >= totalTicks ||
      game.status === 'won' ||
      game.status === 'gameover';

    setHud({
      tick: game.tickCount,
      score: game.score,
      level: game.level,
      lines: game.lines,
      combo: game.combo,
      pps: game.getPps(),
      elapsedMs: game.getElapsedMs(),
      holdPiece: game.holdPiece,
      canHold: game.canHold,
      nextQueue: game.getNextQueue(4),
      callout: sim.calloutText,
      finished,
    });
  }, []);

  // Fetch replay payload from Fastify backend
  useEffect(() => {
    if (!runId) return;
    let cancelled = false;

    setLoading(true);
    setError(null);

    arenaApi
      .getReplay(runId)
      .then((res) => {
        if (cancelled) return;
        setRun(res.run);
        const initial = buildEngineAtTick(res.run.replay, 0);
        simRef.current = {
          ...initial,
          flashRows: [],
          flashTimer: 0,
          calloutText: null,
          calloutTimer: 0,
        };
        setIsPlaying(true);
        syncHudFromSim(res.run.replay.totalTicks);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : 'Could not load replay from server.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [runId, syncHudFromSim]);

  // Playback & Canvas Render Loop
  useEffect(() => {
    if (!run) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = BOARD_WIDTH * MAIN_CELL * dpr;
    canvas.height = VISIBLE_HEIGHT * MAIN_CELL * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const payload = run.replay;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudThrottle = 0;
    let animId = 0;

    const stepOneReplayTick = () => {
      const sim = simRef.current;
      if (!sim) return;
      const { game } = sim;

      if (
        game.tickCount >= payload.totalTicks ||
        game.status === 'won' ||
        game.status === 'gameover'
      ) {
        if (isPlayingRef.current) {
          setIsPlaying(false);
        }
        syncHudFromSim(payload.totalTicks);
        return;
      }

      const t = game.tickCount;
      while (sim.frameIndex < payload.frames.length) {
        const frame = payload.frames[sim.frameIndex];
        if (!frame || frame[0] > t) break;
        if (frame[0] === t) {
          sim.activeMask = frame[1];
        }
        sim.frameIndex++;
      }

      const events = game.tick(sim.activeMask);
      for (const ev of events) {
        if (ev.type === 'clear') {
          if (ev.clearedRows && ev.clearedRows.length > 0 && !reducedMotion) {
            sim.flashRows = ev.clearedRows;
            sim.flashTimer = 14;
          }
          if (ev.label) {
            sim.calloutText =
              ev.combo && ev.combo > 0 ? `${ev.label} · ${ev.combo}x COMBO` : ev.label;
            sim.calloutTimer = 75;
          }
        } else if ((ev.type === 'levelup' || ev.type === 'milestone') && ev.label) {
          sim.calloutText = ev.label;
          sim.calloutTimer = 85;
        }
      }

      if (sim.flashTimer > 0) sim.flashTimer--;
      if (sim.calloutTimer > 0) {
        sim.calloutTimer--;
        if (sim.calloutTimer === 0) sim.calloutText = null;
      }
    };

    const loop = (now: number) => {
      const delta = Math.min(100, now - lastTime);
      lastTime = now;

      if (isPlayingRef.current) {
        accumulator += delta * speedRef.current;
        while (accumulator >= TICK_MS) {
          accumulator -= TICK_MS;
          stepOneReplayTick();
          if (!isPlayingRef.current) {
            accumulator = 0;
            break;
          }
        }
      }

      const sim = simRef.current;
      if (sim) {
        renderTetrisBoard(ctx, sim.game.board, sim.game.activePiece, {
          cellSize: MAIN_CELL,
          glowIntensity: reducedMotion ? Math.min(0.6, glowIntensity) : glowIntensity,
          ghostOpacity,
          colorblindMode,
          flashRows: sim.flashTimer > 0 ? sim.flashRows : undefined,
          flashProgress: sim.flashTimer > 0 ? 1 - sim.flashTimer / 14 : undefined,
        });

        hudThrottle++;
        if (hudThrottle % 3 === 0 || !isPlayingRef.current) {
          syncHudFromSim(payload.totalTicks);
        }
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [
    run,
    glowIntensity,
    ghostOpacity,
    colorblindMode,
    reducedMotion,
    syncHudFromSim,
  ]);

  const handleSeek = (targetTick: number) => {
    if (!run) return;
    const rebuilt = buildEngineAtTick(run.replay, targetTick);
    simRef.current = {
      ...rebuilt,
      flashRows: [],
      flashTimer: 0,
      calloutText: null,
      calloutTimer: 0,
    };
    syncHudFromSim(run.replay.totalTicks);
  };

  const handleTogglePlay = () => {
    if (!run) return;
    if (hud.finished && !isPlaying) {
      handleSeek(0);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#05060A] text-white select-none">
      {/* Header */}
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
        <Link
          to="/leaderboards"
          className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase transition hover:text-[#00F0FF]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Leaderboards
        </Link>

        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#00FF88]" />
          <span className="font-display text-xs font-bold tracking-[0.22em] text-[#00F0FF] uppercase">
            {run ? `${run.username} · ${run.mode.replace('_', ' ')}` : 'Replay Viewer'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyShareLink()}
          className="font-display inline-flex items-center gap-1.5 text-xs tracking-[0.18em] text-slate-300 uppercase transition hover:text-[#00F0FF]"
        >
          {copiedLink ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#00FF88]" /> Copied
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5" /> Share
            </>
          )}
        </button>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-6">
        {loading ? (
          <p className="font-mono-tech text-xs text-slate-400">
            Loading deterministic replay stream...
          </p>
        ) : error || !run ? (
          <div className="text-center">
            <p className="font-mono-tech text-xs text-[#FF2A4B]">
              {error ?? 'Replay not found.'}
            </p>
            <Link
              to="/leaderboards"
              className="neon-cyan-btn font-display mt-4 inline-block rounded px-5 py-2 text-xs font-bold tracking-[0.16em] uppercase"
            >
              Back to Leaderboards
            </Link>
          </div>
        ) : (
          <>
            {/* Player Arena Cluster */}
            <div className="flex items-start gap-4 sm:gap-5">
              {/* LEFT HUD */}
              <aside className="flex w-24 flex-col gap-3 sm:w-28">
                <div>
                  <div className="font-display mb-1.5 text-right text-[10px] tracking-[0.2em] text-slate-500 uppercase">
                    Hold
                  </div>
                  <div className="flex h-[74px] items-center justify-center rounded border border-[#00F0FF]/25 bg-[#090B12]">
                    <MiniPieceCanvas
                      piece={hud.holdPiece}
                      width={92}
                      height={62}
                      cellSize={16}
                      glowIntensity={glowIntensity}
                      dimmed={!hud.canHold}
                    />
                  </div>
                </div>

                <div className="rounded border border-[#00F0FF]/20 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    Score
                  </div>
                  <div className="font-display mt-1 text-base font-bold text-[#00F0FF] sm:text-lg">
                    {hud.score.toLocaleString()}
                  </div>
                </div>

                <div className="rounded border border-[#00F0FF]/20 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    Level
                  </div>
                  <div className="font-display mt-1 text-base font-bold text-[#00F0FF] sm:text-lg">
                    {hud.level}
                  </div>
                </div>

                <div className="rounded border border-[#00F0FF]/20 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    Lines
                  </div>
                  <div className="font-display mt-1 text-base font-bold text-[#00F0FF] sm:text-lg">
                    {hud.lines}
                  </div>
                </div>

                <div className="rounded border border-[#00FF88]/25 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    Time
                  </div>
                  <div className="font-mono-tech mt-1 text-sm font-bold text-[#00FF88]">
                    {formatClock(hud.elapsedMs)}
                  </div>
                </div>
              </aside>

              {/* CENTER BOARD */}
              <div className="board-glow-frame relative rounded bg-[#070910] p-0.5">
                <canvas
                  ref={canvasRef}
                  style={{
                    width: `${BOARD_WIDTH * MAIN_CELL}px`,
                    height: `${VISIBLE_HEIGHT * MAIN_CELL}px`,
                  }}
                  className="block rounded-sm"
                />

                {hud.callout && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center">
                    <span className="font-display rounded border border-[#00F0FF]/40 bg-[#06070B]/85 px-3 py-1 text-xs font-bold tracking-[0.18em] text-[#00F0FF] shadow-[0_0_18px_rgba(0,240,255,0.4)]">
                      {hud.callout}
                    </span>
                  </div>
                )}

                {hud.finished && !isPlaying && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center">
                    <span className="font-display rounded border border-[#00FF88]/45 bg-[#06070B]/90 px-4 py-1.5 text-xs font-bold tracking-[0.2em] text-[#00FF88] uppercase">
                      Replay Complete · Final Score {run.score.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {/* RIGHT HUD */}
              <aside className="flex w-24 flex-col gap-3 sm:w-28">
                <div>
                  <div className="font-display mb-1.5 text-[10px] tracking-[0.2em] text-slate-500 uppercase">
                    Next
                  </div>
                  <div className="flex flex-col items-center gap-1 rounded border border-[#00F0FF]/25 bg-[#090B12] py-2">
                    {hud.nextQueue.map((piece, idx) => (
                      <MiniPieceCanvas
                        key={`${idx}-${piece}`}
                        piece={piece}
                        width={92}
                        height={54}
                        cellSize={idx === 0 ? 17 : 15}
                        glowIntensity={idx === 0 ? glowIntensity : glowIntensity * 0.85}
                      />
                    ))}
                  </div>
                </div>

                <div className="rounded border border-[#FF006E]/25 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    Combo
                  </div>
                  <div className="font-display mt-1 text-lg font-bold text-[#FF006E]">
                    {hud.combo > 0 ? `${hud.combo}x` : '—'}
                  </div>
                </div>

                <div className="rounded border border-white/10 bg-[#090B12] px-3 py-2">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    PPS
                  </div>
                  <div className="font-mono-tech mt-0.5 text-sm font-bold text-slate-200">
                    {hud.pps.toFixed(2)}
                  </div>
                </div>
              </aside>
            </div>

            {/* REPLAY TRANSPORT CONTROLS & SCRUBBER */}
            <div className="mt-6 w-full max-w-xl rounded-lg border border-white/10 bg-[#090B14] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="font-mono-tech w-16 text-[11px] text-[#00F0FF]">
                  {formatClock(hud.elapsedMs)}
                </span>

                <input
                  type="range"
                  min={0}
                  max={Math.max(1, run.replay.totalTicks)}
                  value={Math.min(hud.tick, run.replay.totalTicks)}
                  onChange={(e) => {
                    setIsPlaying(false);
                    handleSeek(Number(e.target.value));
                  }}
                  aria-label="Replay Timeline Scrubber"
                  className="flex-1 accent-[#00F0FF]"
                />

                <span className="font-mono-tech w-16 text-right text-[11px] text-slate-500">
                  {formatClock(run.durationMs)}
                </span>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="neon-cyan-btn font-display inline-flex items-center gap-1.5 rounded px-4 py-2 text-xs font-bold tracking-[0.15em] uppercase"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" /> Play
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSeek(0);
                      setIsPlaying(true);
                    }}
                    className="font-display inline-flex items-center gap-1.5 rounded border border-white/15 px-3.5 py-2 text-xs font-bold tracking-[0.15em] text-slate-300 uppercase transition hover:border-[#00F0FF] hover:text-[#00F0FF]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restart
                  </button>
                </div>

                {/* Speed Pills */}
                <div className="flex items-center gap-1.5">
                  {SPEED_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSpeed(opt)}
                      className={`font-mono-tech rounded border px-2.5 py-1 text-xs font-bold transition ${
                        speed === opt
                          ? 'border-[#00F0FF] bg-[#00F0FF]/15 text-[#00F0FF]'
                          : 'border-white/10 bg-black/40 text-slate-400 hover:border-white/30 hover:text-white'
                      }`}
                    >
                      {opt}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}