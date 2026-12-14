import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BOARD_WIDTH,
  BOT_PROFILES,
  INPUT,
  TetrisGame,
  VISIBLE_HEIGHT,
  chooseBotPlacement,
  exportReplay,
} from '@tetris-arena/engine';
import type { BotDifficulty, GameMode, PieceType } from '@tetris-arena/engine';
import { renderTetrisBoard } from '../canvas/renderBoard';
import { MiniPieceCanvas } from '../components/MiniPieceCanvas';
import { TouchControls } from '../components/TouchControls';
import { useSettingsModal } from '../components/SettingsModal';
import { soundEngine } from '../audio/soundEngine';
import { arenaApi } from '../network/api';
import { useProfileStore, useProfileSummary } from '../stores/profileStore';
import { useSettingsStore } from '../stores/settingsStore';

const MAIN_CELL = 28;
const BOT_CELL = 18;
const TICK_MS = 1000 / 60;

interface ModeCardInfo {
  id: GameMode;
  title: string;
  color: string;
  description: string;
}

const MODE_CARDS: ModeCardInfo[] = [
  {
    id: 'classic',
    title: 'Classic',
    color: '#00F0FF',
    description: 'Marathon — survive as long as possible. Speed increases every 10 lines.',
  },
  {
    id: 'sprint',
    title: 'Sprint',
    color: '#00FF88',
    description: '40 Lines — clear 40 lines as fast as possible. Beat your PB.',
  },
  {
    id: 'ultra',
    title: 'Ultra',
    color: '#FF006E',
    description: '2-Minute Blitz — score as many points as possible in 2 minutes.',
  },
  {
    id: 'zen',
    title: 'Zen',
    color: '#B026FF',
    description: 'Zen Mode — no gravity, no game over. Undo moves freely. Perfect for practice.',
  },
  {
    id: 'cheese',
    title: 'Cheese Race',
    color: '#FFD60A',
    description: 'Dig Race — clear 10 garbage lines as fast as possible.',
  },
  {
    id: 'ai_versus',
    title: 'AI Versus',
    color: '#FF2A4B',
    description: 'Bot Battle — play against an AI opponent. Choose your difficulty.',
  },
];

const BOT_DIFFICULTIES: { id: BotDifficulty; label: string }[] = [
  { id: 'beginner', label: 'BEGINNER' },
  { id: 'easy', label: 'EASY' },
  { id: 'medium', label: 'MEDIUM' },
  { id: 'hard', label: 'HARD' },
  { id: 'grandmaster', label: 'GRANDMASTER' },
];

interface HudSnapshot {
  score: number;
  level: number;
  lines: number;
  combo: number;
  pps: number;
  elapsedMs: number;
  ultraRemainingMs: number;
  cheeseRemaining: number;
  pendingGarbage: number;
  botPendingGarbage: number;
  holdPiece: PieceType | null;
  canHold: boolean;
  nextQueue: PieceType[];
  status: TetrisGame['status'];
  countdown: number;
  callout: string | null;
  botScore: number;
  botLines: number;
  botApm: number;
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

export function PlayPage() {
  const [selectedMode, setSelectedMode] = useState<GameMode | null>(null);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');
  const [sessionId, setSessionId] = useState(0);
  const [xpEarned, setXpEarned] = useState<number | null>(null);
  const [matchWinner, setMatchWinner] = useState<'player' | 'bot' | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<'pending' | 'verified' | 'local'>(
    'pending',
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const botCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<TetrisGame | null>(null);
  const botGameRef = useRef<TetrisGame | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const touchHeldMaskRef = useRef<number>(0);
  const oneShotMaskRef = useRef<number>(0);

  const openSettings = useSettingsModal((s) => s.open);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);
  const glowIntensity = useSettingsStore((s) => s.glowIntensity);
  const ghostOpacity = useSettingsStore((s) => s.ghostOpacity);
  const colorblindMode = useSettingsStore((s) => s.colorblindMode);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const handling = useSettingsStore((s) => s.handling);
  const keybinds = useSettingsStore((s) => s.keybinds);

  const recordSinglePlayerRun = useProfileStore((s) => s.recordSinglePlayerRun);
  const hydrateFromServer = useProfileStore((s) => s.hydrateFromServer);
  const { levelInfo, tier } = useProfileSummary();

  const [hud, setHud] = useState<HudSnapshot>({
    score: 0,
    level: 1,
    lines: 0,
    combo: -1,
    pps: 0,
    elapsedMs: 0,
    ultraRemainingMs: 120_000,
    cheeseRemaining: 10,
    pendingGarbage: 0,
    botPendingGarbage: 0,
    holdPiece: null,
    canHold: true,
    nextQueue: [],
    status: 'countdown',
    countdown: 3,
    callout: null,
    botScore: 0,
    botLines: 0,
    botApm: 0,
  });

  const startMode = useCallback((mode: GameMode) => {
    setXpEarned(null);
    setMatchWinner(null);
    setVerifyStatus('pending');
    setSelectedMode(mode);
    setSessionId((n) => n + 1);
  }, []);

  const restartCurrent = useCallback(() => {
    setXpEarned(null);
    setMatchWinner(null);
    setVerifyStatus('pending');
    setSessionId((n) => n + 1);
  }, []);

  const togglePause = useCallback(() => {
    gameRef.current?.togglePause();
    botGameRef.current?.togglePause();
    if (gameRef.current) {
      setHud((prev) => ({ ...prev, status: gameRef.current!.status }));
    }
  }, []);

  const triggerUndo = useCallback(() => {
    oneShotMaskRef.current |= INPUT.UNDO;
  }, []);

  const handleTouchHoldStart = useCallback((bit: number) => {
    touchHeldMaskRef.current |= bit;
    if (bit === INPUT.LEFT || bit === INPUT.RIGHT) soundEngine.move();
  }, []);

  const handleTouchHoldEnd = useCallback((bit: number) => {
    touchHeldMaskRef.current &= ~bit;
  }, []);

  const handleTouchTap = useCallback((bit: number) => {
    oneShotMaskRef.current |= bit;
    if (bit === INPUT.ROTATE_CW || bit === INPUT.ROTATE_CCW) soundEngine.rotate();
    if (bit === INPUT.HOLD) soundEngine.hold();
    if (bit === INPUT.HARD_DROP) soundEngine.hardDrop();
  }, []);

  useEffect(() => {
    if (!selectedMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const boardW = BOARD_WIDTH * MAIN_CELL;
    const boardH = VISIBLE_HEIGHT * MAIN_CELL;
    canvas.width = boardW * dpr;
    canvas.height = boardH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let botCtx: CanvasRenderingContext2D | null = null;
    if (selectedMode === 'ai_versus' && botCanvasRef.current) {
      const bc = botCanvasRef.current;
      botCtx = bc.getContext('2d');
      if (botCtx) {
        bc.width = BOARD_WIDTH * BOT_CELL * dpr;
        bc.height = VISIBLE_HEIGHT * BOT_CELL * dpr;
        botCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }

    const seed = Math.floor(Math.random() * 2_000_000_000);
    const game = new TetrisGame({ mode: selectedMode, seed, handling });
    gameRef.current = game;

    const botGame =
      selectedMode === 'ai_versus'
        ? new TetrisGame({ mode: 'ai_versus', seed })
        : null;
    botGameRef.current = botGame;

    pressedKeysRef.current.clear();
    touchHeldMaskRef.current = 0;
    oneShotMaskRef.current = 0;

    let flashRows: number[] = [];
    let flashTimer = 0;
    let calloutText: string | null = null;
    let calloutTimer = 0;
    let lastCountdownNum = game.getCountdownNumber();
    let runRecorded = false;

    const botProfile = BOT_PROFILES[botDifficulty];
    let botCooldown = botProfile.thinkIntervalTicks;
    let botTarget: { x: number; rotation: number } | null = null;
    let botStepTicks = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (useSettingsModal.getState().isOpen) return;
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }
      if (e.repeat) return;

      if (e.code === keybinds.pause || e.code === 'Escape') {
        game.togglePause();
        botGame?.togglePause();
        return;
      }
      if (e.code === keybinds.restart) {
        restartCurrent();
        return;
      }

      pressedKeysRef.current.add(e.code);

      if (e.code === keybinds.left || e.code === keybinds.right) soundEngine.move();
      if (
        e.code === keybinds.rotateCw ||
        e.code === keybinds.rotateCwAlt ||
        e.code === keybinds.rotateCcw ||
        e.code === keybinds.rotate180
      ) {
        soundEngine.rotate();
      }
      if (e.code === keybinds.hold || e.code === keybinds.holdAlt) soundEngine.hold();
      if (e.code === keybinds.hardDrop) soundEngine.hardDrop();
      if (selectedMode === 'zen' && (e.code === keybinds.undo || e.code === 'Backspace')) {
        oneShotMaskRef.current |= INPUT.UNDO;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.code);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const buildInputMask = (): number => {
      const k = pressedKeysRef.current;
      let mask = oneShotMaskRef.current | touchHeldMaskRef.current;
      oneShotMaskRef.current = 0;

      if (k.has(keybinds.left)) mask |= INPUT.LEFT;
      if (k.has(keybinds.right)) mask |= INPUT.RIGHT;
      if (k.has(keybinds.softDrop)) mask |= INPUT.SOFT_DROP;
      if (k.has(keybinds.hardDrop)) mask |= INPUT.HARD_DROP;
      if (k.has(keybinds.rotateCw) || k.has(keybinds.rotateCwAlt)) {
        mask |= INPUT.ROTATE_CW;
      }
      if (k.has(keybinds.rotateCcw)) mask |= INPUT.ROTATE_CCW;
      if (k.has(keybinds.rotate180)) mask |= INPUT.ROTATE_180;
      if (k.has(keybinds.hold) || k.has(keybinds.holdAlt)) mask |= INPUT.HOLD;
      return mask;
    };

    let lastTime = performance.now();
    let accumulator = 0;
    let hudThrottle = 0;
    let animId = 0;

    const finalizeRun = (won: boolean) => {
      if (runRecorded) return;
      runRecorded = true;
      if (selectedMode === 'ai_versus') {
        setMatchWinner(won ? 'player' : 'bot');
      }

      const replay = exportReplay(game);
      const token = useProfileStore.getState().authToken;

      if (token && selectedMode !== 'zen') {
        arenaApi
          .submitVerifiedRun(
            { replay, claimedScore: game.score, won },
            token,
          )
          .then((res) => {
            if (res.verified && res.user) {
              hydrateFromServer(res.user);
              setXpEarned(res.xpEarned ?? 0);
              setVerifyStatus('verified');
            } else {
              const gained = recordSinglePlayerRun({
                mode: selectedMode,
                score: game.score,
                lines: game.lines,
                durationMs: game.getElapsedMs(),
                pps: game.getPps(),
                won,
                piecesPlaced: game.piecesPlaced,
              });
              setXpEarned(gained);
              setVerifyStatus('local');
            }
          })
          .catch(() => {
            const gained = recordSinglePlayerRun({
              mode: selectedMode,
              score: game.score,
              lines: game.lines,
              durationMs: game.getElapsedMs(),
              pps: game.getPps(),
              won,
              piecesPlaced: game.piecesPlaced,
            });
            setXpEarned(gained);
            setVerifyStatus('local');
          });
      } else {
        const gained = recordSinglePlayerRun({
          mode: selectedMode,
          score: game.score,
          lines: game.lines,
          durationMs: game.getElapsedMs(),
          pps: game.getPps(),
          won,
          piecesPlaced: game.piecesPlaced,
        });
        setXpEarned(gained);
        setVerifyStatus('local');
      }

      if (won) soundEngine.win();
      else soundEngine.gameover();
    };

    const loop = (now: number) => {
      const delta = Math.min(100, now - lastTime);
      lastTime = now;
      accumulator += delta;

      while (accumulator >= TICK_MS) {
        accumulator -= TICK_MS;

        const prevStatus = game.status;
        const events = game.tick(buildInputMask());

        const cd = game.getCountdownNumber();
        if (cd !== lastCountdownNum) {
          lastCountdownNum = cd;
          soundEngine.countdown(cd);
        } else if (prevStatus === 'countdown' && game.status === 'playing') {
          soundEngine.countdown(0);
        }

        for (const ev of events) {
          if (ev.type === 'clear') {
            soundEngine.clear(
              ev.clearedRows?.length ?? 0,
              ev.combo ?? 0,
              ev.tSpin !== undefined && ev.tSpin !== 'none',
            );
            if (ev.clearedRows && ev.clearedRows.length > 0 && !reducedMotion) {
              flashRows = ev.clearedRows;
              flashTimer = 14;
            }
            if (ev.label) {
              calloutText =
                ev.combo && ev.combo > 0 ? `${ev.label} · ${ev.combo}x COMBO` : ev.label;
              calloutTimer = 75;
            }
            if (botGame && ev.outgoingAttack && ev.outgoingAttack > 0) {
              botGame.receiveGarbage(ev.outgoingAttack);
            }
          } else if (ev.type === 'lock') {
            soundEngine.lock();
          } else if (ev.type === 'levelup' || ev.type === 'milestone') {
            soundEngine.levelUp();
            if (ev.label) {
              calloutText = ev.label;
              calloutTimer = 85;
            }
          } else if (ev.type === 'garbage') {
            soundEngine.garbage();
          } else if (ev.type === 'win') {
            finalizeRun(true);
          } else if (ev.type === 'gameover') {
            finalizeRun(false);
          }
        }

        if (botGame && game.status === 'playing' && botGame.status !== 'gameover') {
          let botMask = 0;
          if (botGame.status === 'playing') {
            botCooldown--;
            if (botCooldown <= 0) {
              botCooldown = Math.max(2, Math.floor(botProfile.thinkIntervalTicks / 4));
              if (!botTarget) {
                const chosen = chooseBotPlacement(
                  botGame.board,
                  botGame.activePiece.type,
                  botDifficulty,
                );
                botTarget = chosen ? { x: chosen.x, rotation: chosen.rotation } : null;
                botStepTicks = 0;
              }
              botStepTicks++;
              if (botTarget) {
                if (botGame.activePiece.rotation !== botTarget.rotation && botStepTicks < 8) {
                  botMask |= INPUT.ROTATE_CW;
                } else if (botGame.activePiece.x < botTarget.x && botStepTicks < 16) {
                  botMask |= INPUT.RIGHT;
                } else if (botGame.activePiece.x > botTarget.x && botStepTicks < 16) {
                  botMask |= INPUT.LEFT;
                } else {
                  botMask |= INPUT.HARD_DROP;
                  botTarget = null;
                  botCooldown = botProfile.thinkIntervalTicks;
                }
              } else {
                botMask |= INPUT.HARD_DROP;
                botCooldown = botProfile.thinkIntervalTicks;
              }
            }
          }

          const botEvents = botGame.tick(botMask);
          for (const bev of botEvents) {
            if (bev.type === 'clear' && bev.outgoingAttack && bev.outgoingAttack > 0) {
              game.receiveGarbage(bev.outgoingAttack);
            } else if (bev.type === 'gameover') {
              game.status = 'won';
              finalizeRun(true);
            }
          }
        }

        if (flashTimer > 0) flashTimer--;
        if (calloutTimer > 0) {
          calloutTimer--;
          if (calloutTimer === 0) calloutText = null;
        }
      }

      renderTetrisBoard(
        ctx,
        game.board,
        game.status === 'countdown' ? null : game.activePiece,
        {
          cellSize: MAIN_CELL,
          glowIntensity: reducedMotion ? Math.min(0.6, glowIntensity) : glowIntensity,
          ghostOpacity,
          colorblindMode,
          flashRows: flashTimer > 0 ? flashRows : undefined,
          flashProgress: flashTimer > 0 ? 1 - flashTimer / 14 : undefined,
        },
      );

      if (botCtx && botGame) {
        renderTetrisBoard(
          botCtx,
          botGame.board,
          botGame.status === 'countdown' ? null : botGame.activePiece,
          {
            cellSize: BOT_CELL,
            glowIntensity: glowIntensity * 0.9,
            ghostOpacity: 0.2,
            colorblindMode,
          },
        );
      }

      hudThrottle++;
      if (hudThrottle % 4 === 0 || game.status !== 'playing') {
        setHud({
          score: game.score,
          level: game.level,
          lines: game.lines,
          combo: game.combo,
          pps: game.getPps(),
          elapsedMs: game.getElapsedMs(),
          ultraRemainingMs: game.getRemainingUltraMs(),
          cheeseRemaining: game.getRemainingCheeseRows(),
          pendingGarbage: game.getTotalPendingGarbage(),
          botPendingGarbage: botGame?.getTotalPendingGarbage() ?? 0,
          holdPiece: game.holdPiece,
          canHold: game.canHold,
          nextQueue: game.getNextQueue(4),
          status: game.status,
          countdown: game.getCountdownNumber(),
          callout: calloutText,
          botScore: botGame?.score ?? 0,
          botLines: botGame?.lines ?? 0,
          botApm: botGame?.getApm() ?? 0,
        });
      }

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    selectedMode,
    botDifficulty,
    sessionId,
    handling,
    keybinds,
    glowIntensity,
    ghostOpacity,
    colorblindMode,
    reducedMotion,
    recordSinglePlayerRun,
    hydrateFromServer,
    restartCurrent,
  ]);

  if (!selectedMode) {
    return (
      <div className="flex min-h-screen flex-col bg-[#06070B] text-white">
        <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
          <Link
            to="/"
            className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase transition hover:text-[#00F0FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
          <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
            Single Player
          </span>
          <button
            type="button"
            onClick={openSettings}
            className="text-slate-400 transition hover:text-[#00F0FF]"
            title="Arena Settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 py-12">
          <h1 className="font-display text-center text-3xl font-bold tracking-wide text-white sm:text-4xl">
            Choose a Mode
          </h1>
          <p className="font-mono-tech mt-3 text-center text-xs text-slate-500">
            Arrow keys + Space · Z/X rotate · C hold · P pause · R restart
          </p>

          <div className="mt-10 grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODE_CARDS.map((card) => (
              <div
                key={card.id}
                onClick={() => startMode(card.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') startMode(card.id);
                }}
                className="group flex cursor-pointer flex-col justify-between rounded border border-white/10 bg-[#0A0C14] p-5 text-left transition duration-200 hover:-translate-y-0.5 hover:border-[#00F0FF]/45 hover:bg-[#0D101C]"
              >
                <div>
                  <h2
                    className="font-display text-base font-bold tracking-wide"
                    style={{ color: card.color }}
                  >
                    {card.title}
                  </h2>
                  <p className="font-mono-tech mt-2.5 text-xs leading-relaxed text-slate-400">
                    {card.description}
                  </p>
                </div>

                {card.id === 'ai_versus' && (
                  <div
                    className="mt-4 flex flex-wrap gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {BOT_DIFFICULTIES.map((diff) => {
                      const active = botDifficulty === diff.id;
                      return (
                        <button
                          key={diff.id}
                          type="button"
                          onClick={() => setBotDifficulty(diff.id)}
                          className={`font-mono-tech rounded border px-2 py-0.5 text-[10px] tracking-wider uppercase transition ${
                            active
                              ? 'border-[#FF2A4B] bg-[#FF2A4B]/20 text-[#FF2A4B]'
                              : 'border-white/15 bg-black/30 text-slate-400 hover:border-white/40 hover:text-white'
                          }`}
                        >
                          {diff.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  const activeModeMeta = MODE_CARDS.find((m) => m.id === selectedMode)!;

  return (
    <div className="flex min-h-screen flex-col bg-[#05060A] text-white select-none">
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
        <button
          type="button"
          onClick={() => setSelectedMode(null)}
          className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase transition hover:text-[#00F0FF]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        <span
          className="font-display text-xs font-bold tracking-[0.25em] uppercase"
          style={{ color: activeModeMeta.color }}
        >
          {activeModeMeta.title}
          {selectedMode === 'ai_versus' ? ` · ${botDifficulty.toUpperCase()}` : ''}
        </span>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={openSettings}
            className="text-slate-400 transition hover:text-[#00F0FF]"
            title="Arena Settings"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="text-slate-400 transition hover:text-[#00F0FF]"
            title={soundEnabled ? 'Mute SFX' : 'Enable SFX'}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={togglePause}
            className="font-display inline-flex items-center gap-1.5 text-xs tracking-[0.18em] text-slate-300 uppercase transition hover:text-[#00F0FF]"
          >
            {hud.status === 'paused' ? (
              <>
                <Play className="h-3.5 w-3.5" /> Resume
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" /> Pause
              </>
            )}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-6">
        <div className="flex flex-wrap items-center justify-center gap-8">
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
                  {selectedMode === 'sprint'
                    ? 'Lines / 40'
                    : selectedMode === 'cheese'
                      ? 'Cheese Left'
                      : 'Lines'}
                </div>
                <div className="font-display mt-1 text-base font-bold text-[#00F0FF] sm:text-lg">
                  {selectedMode === 'cheese' ? hud.cheeseRemaining : hud.lines}
                </div>
              </div>

              {(selectedMode === 'sprint' ||
                selectedMode === 'ultra' ||
                selectedMode === 'cheese') && (
                <div className="rounded border border-[#00FF88]/25 bg-[#090B12] px-3 py-2.5">
                  <div className="font-display text-[10px] tracking-[0.18em] text-slate-500 uppercase">
                    {selectedMode === 'ultra' ? 'Time Left' : 'Time'}
                  </div>
                  <div className="font-mono-tech mt-1 text-sm font-bold text-[#00FF88]">
                    {formatClock(
                      selectedMode === 'ultra' ? hud.ultraRemainingMs : hud.elapsedMs,
                    )}
                  </div>
                </div>
              )}

              {selectedMode === 'zen' && (
                <button
                  type="button"
                  onClick={triggerUndo}
                  className="font-display flex items-center justify-center gap-1.5 rounded border border-[#B026FF]/40 bg-[#B026FF]/10 py-2 text-[10px] font-bold tracking-[0.18em] text-[#B026FF] uppercase transition hover:bg-[#B026FF]/20"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo (U)
                </button>
              )}
            </aside>

            {/* CENTER BOARD */}
            <div className="relative flex items-stretch gap-1.5">
              {selectedMode === 'ai_versus' && (
                <div className="flex w-2.5 flex-col justify-end overflow-hidden rounded-sm border border-white/10 bg-[#090B12]">
                  <div
                    className="w-full bg-[#FF2A4B] shadow-[0_0_12px_rgba(255,42,75,0.85)] transition-all duration-150"
                    style={{ height: `${Math.min(100, (hud.pendingGarbage / 20) * 100)}%` }}
                  />
                </div>
              )}

              <div className="board-glow-frame relative rounded bg-[#070910] p-0.5">
                <canvas
                  ref={canvasRef}
                  style={{
                    width: `${BOARD_WIDTH * MAIN_CELL}px`,
                    height: `${VISIBLE_HEIGHT * MAIN_CELL}px`,
                  }}
                  className="block rounded-sm"
                />

                {hud.status === 'countdown' && hud.countdown > 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                    <span className="neon-cyan-text font-display text-7xl font-black">
                      {hud.countdown}
                    </span>
                  </div>
                )}

                {hud.callout && hud.status === 'playing' && (
                  <div className="pointer-events-none absolute inset-x-0 top-12 flex justify-center">
                    <span className="font-display rounded border border-[#00F0FF]/40 bg-[#06070B]/85 px-3 py-1 text-xs font-bold tracking-[0.18em] text-[#00F0FF] shadow-[0_0_18px_rgba(0,240,255,0.4)]">
                      {hud.callout}
                    </span>
                  </div>
                )}

                {hud.status === 'paused' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#06070B]/85 backdrop-blur-sm">
                    <h2 className="neon-cyan-text font-display text-2xl font-black tracking-[0.2em] uppercase">
                      Paused
                    </h2>
                    <button
                      type="button"
                      onClick={togglePause}
                      className="neon-cyan-btn font-display rounded px-6 py-2.5 text-xs font-bold tracking-[0.18em] uppercase"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={restartCurrent}
                      className="font-display rounded border border-white/20 px-6 py-2 text-xs tracking-[0.18em] text-slate-300 uppercase hover:border-[#00F0FF] hover:text-[#00F0FF]"
                    >
                      Restart
                    </button>
                  </div>
                )}

                {(hud.status === 'gameover' || hud.status === 'won') && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#06070B]/92 p-6 text-center backdrop-blur-sm">
                    <h2
                      className={`font-display text-2xl font-black tracking-[0.18em] uppercase ${
                        hud.status === 'won' ? 'neon-cyan-text' : 'neon-pink-text'
                      }`}
                    >
                      {selectedMode === 'ai_versus'
                        ? matchWinner === 'player'
                          ? 'Victory!'
                          : 'Bot Wins'
                        : hud.status === 'won'
                          ? 'Complete!'
                          : 'Game Over'}
                    </h2>

                    {selectedMode !== 'zen' && (
                      <div className="mt-2 inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono-tech text-[10px]">
                        {verifyStatus === 'verified' ? (
                          <span className="inline-flex items-center gap-1 text-[#00FF88]">
                            <ShieldCheck className="h-3 w-3" /> SERVER REPLAY VERIFIED
                          </span>
                        ) : verifyStatus === 'local' ? (
                          <span className="text-slate-400">SAVED LOCALLY</span>
                        ) : (
                          <span className="text-[#00F0FF]">VERIFYING REPLAY...</span>
                        )}
                      </div>
                    )}

                    <div className="font-mono-tech mt-3 grid w-full grid-cols-2 gap-2 text-xs">
                      <div className="rounded border border-white/10 bg-white/[0.03] p-2">
                        <div className="text-[10px] text-slate-500">SCORE</div>
                        <div className="font-bold text-[#00F0FF]">
                          {hud.score.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded border border-white/10 bg-white/[0.03] p-2">
                        <div className="text-[10px] text-slate-500">TIME / PPS</div>
                        <div className="font-bold text-white">
                          {formatClock(hud.elapsedMs)} · {hud.pps}
                        </div>
                      </div>
                    </div>

                    {xpEarned !== null && (
                      <div className="mt-3 w-full rounded border border-[#00F0FF]/30 bg-[#0A0E1A] p-3 text-left">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-display font-bold text-[#00F0FF]">
                            LVL {levelInfo.level} ·{' '}
                            <span style={{ color: tier.color }}>{tier.name}</span>
                          </span>
                          <span className="font-mono-tech font-bold text-[#00FF88]">
                            +{xpEarned} XP
                          </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full bg-gradient-to-r from-[#00F0FF] to-[#FF006E] transition-all duration-500"
                            style={{ width: `${levelInfo.progressPercent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="mt-4 flex w-full gap-2.5">
                      <button
                        type="button"
                        onClick={restartCurrent}
                        className="neon-cyan-btn font-display flex flex-1 items-center justify-center gap-1.5 rounded py-2.5 text-xs font-bold tracking-[0.14em] uppercase"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Play Again
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMode(null)}
                        className="font-display rounded border border-white/20 px-4 py-2.5 text-xs tracking-[0.14em] text-slate-300 uppercase hover:border-[#00F0FF]"
                      >
                        Modes
                      </button>
                    </div>
                  </div>
                )}
              </div>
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

          {/* AI BOT BOARD */}
          {selectedMode === 'ai_versus' && (
            <section className="flex flex-col items-center rounded border border-[#FF2A4B]/30 bg-[#090B12]/90 p-4">
              <div className="mb-2 flex w-full items-center justify-between">
                <span className="font-display text-[11px] font-bold tracking-[0.18em] text-[#FF2A4B] uppercase">
                  AI · {botDifficulty}
                </span>
                <span className="font-mono-tech text-[11px] text-slate-400">
                  APM {hud.botApm}
                </span>
              </div>

              <div className="flex items-stretch gap-1.5">
                <div className="flex w-2 flex-col justify-end overflow-hidden rounded-sm border border-white/10 bg-black">
                  <div
                    className="w-full bg-[#00F0FF] transition-all duration-150"
                    style={{
                      height: `${Math.min(100, (hud.botPendingGarbage / 20) * 100)}%`,
                    }}
                  />
                </div>

                <div className="rounded border border-[#FF2A4B]/40 bg-[#070910] p-0.5">
                  <canvas
                    ref={botCanvasRef}
                    style={{
                      width: `${BOARD_WIDTH * BOT_CELL}px`,
                      height: `${VISIBLE_HEIGHT * BOT_CELL}px`,
                    }}
                    className="block rounded-sm"
                  />
                </div>
              </div>

              <div className="font-mono-tech mt-2.5 flex w-full justify-between text-[11px] text-slate-400">
                <span>SCORE {hud.botScore.toLocaleString()}</span>
                <span>LINES {hud.botLines}</span>
              </div>
            </section>
          )}
        </div>

        <TouchControls
          onHoldStart={handleTouchHoldStart}
          onHoldEnd={handleTouchHoldEnd}
          onTap={handleTouchTap}
        />
      </main>
    </div>
  );
}