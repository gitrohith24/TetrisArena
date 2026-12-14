import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  Eye,
  Loader2,
  RotateCcw,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BOARD_WIDTH,
  INPUT,
  TetrisGame,
  VISIBLE_HEIGHT,
  createEmptyBoard,
  exportReplay,
} from '@tetris-arena/engine';
import type { Board, PieceType } from '@tetris-arena/engine';
import { renderTetrisBoard } from '../canvas/renderBoard';
import { MiniPieceCanvas } from '../components/MiniPieceCanvas';
import { soundEngine } from '../audio/soundEngine';
import { arenaApi, API_BASE_URL } from '../network/api';
import type { ServerUserProfile } from '../network/api';
import { useProfileStore, useProfileSummary } from '../stores/profileStore';
import { useSettingsStore } from '../stores/settingsStore';

interface RoomPlayerView {
  userId: string;
  username: string;
  rating: number;
  ready: boolean;
  alive: boolean;
  score: number;
  lines: number;
}

interface RoomStateView {
  code: string;
  mode: 'ranked' | 'casual' | 'private';
  hostUserId: string;
  status: 'waiting' | 'playing' | 'finished';
  seed: number;
  spectatorCount?: number;
  players: RoomPlayerView[];
}

interface RatingChangeInfo {
  oldRating: number;
  newRating: number;
  delta: number;
  xpEarned: number;
}

interface ChatMessageItem {
  id: string;
  userId: string;
  username: string;
  text?: string;
  emote?: string;
  sentAt: string;
}

const MAIN_CELL = 26;
const OPP_CELL = 18;
const TICK_MS = 1000 / 60;
const QUICK_EMOTES = ['GLHF', 'GG', 'NICE!', 'BRB', 'REMATCH?'] as const;

export function VersusPage() {
  const { username, glickoRating, glickoRd, tier } = useProfileSummary();
  const userId = useProfileStore((s) => s.userId);
  const authToken = useProfileStore((s) => s.authToken);
  const setUsername = useProfileStore((s) => s.setUsername);
  const hydrateFromServer = useProfileStore((s) => s.hydrateFromServer);

  const handling = useSettingsStore((s) => s.handling);
  const keybinds = useSettingsStore((s) => s.keybinds);
  const glowIntensity = useSettingsStore((s) => s.glowIntensity);
  const ghostOpacity = useSettingsStore((s) => s.ghostOpacity);
  const colorblindMode = useSettingsStore((s) => s.colorblindMode);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);

  const [connected, setConnected] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(username);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [roomState, setRoomState] = useState<RoomStateView | null>(null);
  const [isSpectating, setIsSpectating] = useState(false);
  const [searchingQueue, setSearchingQueue] = useState<'ranked' | 'casual' | null>(
    null,
  );
  const [queueSeconds, setQueueSeconds] = useState(0);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');

  const [matchSeed, setMatchSeed] = useState<number | null>(null);
  const [matchRound, setMatchRound] = useState(0);
  const [opponentInfo, setOpponentInfo] = useState<{
    userId: string;
    username: string;
    rating: number;
  } | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [myRatingChange, setMyRatingChange] = useState<RatingChangeInfo | null>(null);

  const [hud, setHud] = useState({
    score: 0,
    lines: 0,
    combo: -1,
    pps: 0,
    holdPiece: null as PieceType | null,
    canHold: true,
    nextQueue: [] as PieceType[],
    pendingGarbage: 0,
    oppScore: 0,
    oppLines: 0,
  });

  const socketRef = useRef<Socket | null>(null);
  const gameRef = useRef<TetrisGame | null>(null);
  const oppBoardRef = useRef<Board>(createEmptyBoard());
  const myCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const oppCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!searchingQueue) {
      setQueueSeconds(0);
      return;
    }
    const interval = setInterval(() => setQueueSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [searchingQueue]);

  useEffect(() => {
    const sock = io(API_BASE_URL, {
      auth: { token: authToken, username },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = sock;

    sock.on('connect', () => setConnected(true));
    sock.on('disconnect', () => setConnected(false));

    sock.on('room:state', (nextRoom: RoomStateView) => {
      setRoomState(nextRoom);
    });

    sock.on('room:chat', (msg: ChatMessageItem) => {
      setChatMessages((prev) => [...prev.slice(-29), msg]);
    });

    sock.on(
      'match:start',
      (payload: {
        seed: number;
        mode: 'ranked' | 'casual' | 'private';
        players: { userId: string; username: string; rating: number }[];
      }) => {
        setSearchingQueue(null);
        oppBoardRef.current = createEmptyBoard();
        setWinnerId(null);
        setMyRatingChange(null);
        setMatchSeed(payload.seed);
        setMatchRound((r) => r + 1);

        const opp =
          payload.players.find((p) => p.userId !== userId) ??
          payload.players[1] ??
          null;
        setOpponentInfo(opp);
        setHud((h) => ({ ...h, oppScore: 0, oppLines: 0, pendingGarbage: 0 }));
      },
    );

    sock.on(
      'opponent:progress',
      (payload: { userId: string; board: Board; score: number; lines: number }) => {
        if (payload.userId === userId) return;
        oppBoardRef.current = payload.board;
        setHud((h) => ({ ...h, oppScore: payload.score, oppLines: payload.lines }));
      },
    );

    sock.on('match:garbage', (payload: { lines: number; holeColumn: number }) => {
      const game = gameRef.current;
      if (!game || game.status !== 'playing') return;
      game.receiveGarbage(payload.lines, payload.holeColumn);
      soundEngine.garbage();
    });

    sock.on(
      'match:over',
      (payload: {
        winnerUserId: string | null;
        ratingChanges?: Record<string, RatingChangeInfo>;
        updatedProfiles?: Record<string, ServerUserProfile>;
      }) => {
        setWinnerId(payload.winnerUserId);
        const game = gameRef.current;
        const won = Boolean(userId && payload.winnerUserId === userId);
        if (won) soundEngine.win();
        else soundEngine.gameover();

        if (userId && payload.ratingChanges?.[userId]) {
          setMyRatingChange(payload.ratingChanges[userId]);
        }
        if (userId && payload.updatedProfiles?.[userId]) {
          hydrateFromServer(payload.updatedProfiles[userId]);
        }

        if (game && authToken) {
          void arenaApi
            .submitVerifiedRun(
              { replay: exportReplay(game), claimedScore: game.score, won },
              authToken,
            )
            .then((res) => {
              if (res.user) hydrateFromServer(res.user);
            })
            .catch(() => {});
        }
      },
    );

    return () => {
      sock.disconnect();
      socketRef.current = null;
    };
  }, [authToken, username, userId, hydrateFromServer]);

  useEffect(() => {
    if (matchSeed === null || isSpectating) return;
    const myCanvas = myCanvasRef.current;
    if (!myCanvas) return;
    const myCtx = myCanvas.getContext('2d');
    if (!myCtx) return;

    const oppCtx = oppCanvasRef.current?.getContext('2d') ?? null;
    const dpr = window.devicePixelRatio || 1;

    myCanvas.width = BOARD_WIDTH * MAIN_CELL * dpr;
    myCanvas.height = VISIBLE_HEIGHT * MAIN_CELL * dpr;
    myCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (oppCanvasRef.current && oppCtx) {
      oppCanvasRef.current.width = BOARD_WIDTH * OPP_CELL * dpr;
      oppCanvasRef.current.height = VISIBLE_HEIGHT * OPP_CELL * dpr;
      oppCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const game = new TetrisGame({
      mode: 'ai_versus',
      seed: matchSeed,
      handling,
    });
    gameRef.current = game;
    pressedKeysRef.current.clear();

    let reportedTopOut = false;

    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat) return;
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
    };

    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeysRef.current.delete(e.code);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const buildMask = () => {
      const k = pressedKeysRef.current;
      let mask = 0;
      if (k.has(keybinds.left)) mask |= INPUT.LEFT;
      if (k.has(keybinds.right)) mask |= INPUT.RIGHT;
      if (k.has(keybinds.softDrop)) mask |= INPUT.SOFT_DROP;
      if (k.has(keybinds.hardDrop)) mask |= INPUT.HARD_DROP;
      if (k.has(keybinds.rotateCw) || k.has(keybinds.rotateCwAlt)) mask |= INPUT.ROTATE_CW;
      if (k.has(keybinds.rotateCcw)) mask |= INPUT.ROTATE_CCW;
      if (k.has(keybinds.rotate180)) mask |= INPUT.ROTATE_180;
      if (k.has(keybinds.hold) || k.has(keybinds.holdAlt)) mask |= INPUT.HOLD;
      return mask;
    };

    let last = performance.now();
    let acc = 0;
    let tickNum = 0;
    let animId = 0;

    const frame = (now: number) => {
      acc += Math.min(100, now - last);
      last = now;

      while (acc >= TICK_MS) {
        acc -= TICK_MS;
        tickNum++;
        const events = game.tick(buildMask());

        for (const ev of events) {
          if (ev.type === 'clear') {
            soundEngine.clear(
              ev.clearedRows?.length ?? 0,
              ev.combo ?? 0,
              ev.tSpin !== undefined && ev.tSpin !== 'none',
            );
            if (ev.outgoingAttack && ev.outgoingAttack > 0) {
              socketRef.current?.emit('match:attack', { lines: ev.outgoingAttack });
            }
          } else if (ev.type === 'lock') {
            soundEngine.lock();
          } else if (ev.type === 'gameover' && !reportedTopOut) {
            reportedTopOut = true;
            socketRef.current?.emit('match:topped_out');
          }
        }

        if (tickNum % 5 === 0 && game.status === 'playing') {
          socketRef.current?.emit('match:progress', {
            board: game.board,
            score: game.score,
            lines: game.lines,
          });
        }
      }

      renderTetrisBoard(myCtx, game.board, game.activePiece, {
        cellSize: MAIN_CELL,
        glowIntensity,
        ghostOpacity,
        colorblindMode,
      });

      if (oppCtx) {
        renderTetrisBoard(oppCtx, oppBoardRef.current, null, {
          cellSize: OPP_CELL,
          glowIntensity: glowIntensity * 0.85,
          ghostOpacity: 0,
          colorblindMode,
        });
      }

      if (tickNum % 4 === 0) {
        setHud((h) => ({
          ...h,
          score: game.score,
          lines: game.lines,
          combo: game.combo,
          pps: game.getPps(),
          holdPiece: game.holdPiece,
          canHold: game.canHold,
          nextQueue: game.getNextQueue(4),
          pendingGarbage: game.getTotalPendingGarbage(),
        }));
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    matchSeed,
    matchRound,
    isSpectating,
    handling,
    keybinds,
    glowIntensity,
    ghostOpacity,
    colorblindMode,
  ]);

  const joinMatchmaking = useCallback((mode: 'ranked' | 'casual') => {
    setNotice(null);
    if (!socketRef.current?.connected) {
      setNotice('Realtime server is offline. Make sure pnpm dev:server is running.');
      return;
    }
    socketRef.current.emit('queue:join', mode, () => {
      setSearchingQueue(mode);
    });
  }, []);

  const cancelMatchmaking = useCallback(() => {
    socketRef.current?.emit('queue:leave');
    setSearchingQueue(null);
  }, []);

  const createPrivateRoom = useCallback(() => {
    setNotice(null);
    if (!socketRef.current?.connected) {
      setNotice('Realtime server is offline. Make sure pnpm dev:server is running.');
      return;
    }
    socketRef.current.emit('room:create', (res: { ok: boolean; room?: RoomStateView }) => {
      if (res?.ok && res.room) {
        setIsSpectating(false);
        setChatMessages([]);
        setRoomState(res.room);
      }
    });
  }, []);

  const joinPrivateRoom = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const code = roomCodeInput.trim().toUpperCase();
      if (!code) return;
      setNotice(null);
      if (!socketRef.current?.connected) {
        setNotice('Realtime server is offline. Make sure pnpm dev:server is running.');
        return;
      }
      socketRef.current.emit(
        'room:join',
        code,
        (res: {
          ok: boolean;
          error?: string;
          room?: RoomStateView;
          spectator?: boolean;
        }) => {
          if (!res?.ok) {
            setNotice(res?.error ?? 'Could not join room.');
          } else if (res.room) {
            setIsSpectating(Boolean(res.spectator));
            setChatMessages([]);
            setRoomState(res.room);
          }
        },
      );
    },
    [roomCodeInput],
  );

  const sendChat = (text?: string, emote?: string) => {
    if (!socketRef.current?.connected || !roomState) return;
    socketRef.current.emit('room:chat', { text, emote });
  };

  const triggerRematch = useCallback(() => {
    socketRef.current?.emit('room:rematch');
  }, []);

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    setRoomState(null);
    setMatchSeed(null);
    setOpponentInfo(null);
    setWinnerId(null);
    setMyRatingChange(null);
    setChatMessages([]);
    setChatInput('');
    setIsSpectating(false);
  }, []);

  const copyCode = async () => {
    if (!roomState?.code) return;
    try {
      await navigator.clipboard.writeText(roomState.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  // VIEW 1: SPECTATOR LIVE VIEW
  if (isSpectating && roomState) {
    return (
      <div className="flex min-h-screen flex-col bg-[#05060A] text-white">
        <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
          <button
            type="button"
            onClick={leaveRoom}
            className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase hover:text-[#00F0FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Leave
          </button>
          <span className="font-display inline-flex items-center gap-2 text-xs font-bold tracking-[0.22em] text-[#B026FF] uppercase">
            <Eye className="h-4 w-4" /> Spectating Room {roomState.code}
          </span>
          <div className="w-16" />
        </header>

        <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center gap-6 px-6 py-10 text-center">
          <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
            {roomState.players.map((p) => (
              <div
                key={p.userId}
                className="rounded-lg border border-white/15 bg-[#090B14] p-5 text-left"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-base font-bold text-[#00F0FF]">
                    {p.username}
                  </span>
                  <span className="font-mono-tech text-xs text-slate-400">
                    {p.rating} SR
                  </span>
                </div>
                <div className="font-mono-tech mt-3 flex gap-6 text-xs text-slate-300">
                  <span>SCORE: {p.score.toLocaleString()}</span>
                  <span>LINES: {p.lines}</span>
                </div>
              </div>
            ))}
          </div>
          <p className="font-mono-tech text-xs text-slate-500">
            Status: {roomState.status.toUpperCase()} · Live match telemetry updates
            automatically.
          </p>
        </main>
      </div>
    );
  }

  // VIEW 2: ACTIVE 1V1 MATCH
  if (matchSeed !== null) {
    const iWon = Boolean(winnerId && userId && winnerId === userId);
    const matchEnded = winnerId !== null;

    return (
      <div className="flex min-h-screen flex-col bg-[#05060A] text-white select-none">
        <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
          <button
            type="button"
            onClick={leaveRoom}
            className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase hover:text-[#00F0FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Leave
          </button>
          <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
            {roomState?.mode === 'ranked'
              ? 'Ranked 1v1'
              : roomState?.mode === 'casual'
                ? 'Casual 1v1'
                : `Room ${roomState?.code}`}
          </span>
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="text-slate-400 hover:text-[#00F0FF]"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-wrap items-center justify-center gap-8 px-4 py-6">
          <div className="flex items-start gap-4">
            <aside className="flex w-24 flex-col gap-3">
              <div className="flex h-[70px] items-center justify-center rounded border border-[#00F0FF]/25 bg-[#090B12]">
                <MiniPieceCanvas
                  piece={hud.holdPiece}
                  width={84}
                  height={56}
                  cellSize={15}
                  glowIntensity={glowIntensity}
                  dimmed={!hud.canHold}
                />
              </div>
              <div className="rounded border border-[#00F0FF]/20 bg-[#090B12] px-3 py-2">
                <div className="font-display text-[10px] text-slate-500 uppercase">Score</div>
                <div className="font-display text-base font-bold text-[#00F0FF]">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div className="rounded border border-[#00F0FF]/20 bg-[#090B12] px-3 py-2">
                <div className="font-display text-[10px] text-slate-500 uppercase">Lines</div>
                <div className="font-display text-base font-bold text-[#00F0FF]">
                  {hud.lines}
                </div>
              </div>
            </aside>

            <div className="relative flex items-stretch gap-1.5">
              <div className="flex w-2.5 flex-col justify-end overflow-hidden rounded-sm border border-white/10 bg-[#090B12]">
                <div
                  className="w-full bg-[#FF2A4B] transition-all duration-150"
                  style={{ height: `${Math.min(100, (hud.pendingGarbage / 20) * 100)}%` }}
                />
              </div>

              <div className="board-glow-frame relative rounded bg-[#070910] p-0.5">
                <canvas
                  ref={myCanvasRef}
                  style={{
                    width: `${BOARD_WIDTH * MAIN_CELL}px`,
                    height: `${VISIBLE_HEIGHT * MAIN_CELL}px`,
                  }}
                  className="block rounded-sm"
                />

                {matchEnded && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-[#06070B]/92 p-5 text-center backdrop-blur-sm">
                    <h2
                      className={`font-display text-3xl font-black uppercase ${
                        iWon ? 'neon-cyan-text' : 'neon-pink-text'
                      }`}
                    >
                      {iWon ? 'Victory!' : 'Defeat'}
                    </h2>

                    {myRatingChange && (
                      <div className="w-full rounded border border-white/15 bg-white/[0.04] px-3 py-2.5 font-mono-tech text-xs">
                        {myRatingChange.delta !== 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">GLICKO-2</span>
                            <span
                              className={`font-bold ${
                                myRatingChange.delta > 0
                                  ? 'text-[#00FF88]'
                                  : 'text-[#FF2A4B]'
                              }`}
                            >
                              {myRatingChange.newRating} (
                              {myRatingChange.delta > 0
                                ? `+${myRatingChange.delta}`
                                : myRatingChange.delta}
                              )
                            </span>
                          </div>
                        )}
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-slate-400">XP GAINED</span>
                          <span className="font-bold text-[#00F0FF]">
                            +{myRatingChange.xpEarned} XP
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex w-full flex-col gap-2">
                      <button
                        type="button"
                        onClick={triggerRematch}
                        className="neon-cyan-btn font-display inline-flex w-full items-center justify-center gap-1.5 rounded py-2.5 text-xs font-bold tracking-[0.16em] uppercase"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Rematch
                      </button>
                      <button
                        type="button"
                        onClick={leaveRoom}
                        className="font-display w-full rounded border border-white/20 py-2 text-xs tracking-[0.16em] text-slate-300 uppercase hover:border-[#00F0FF]"
                      >
                        Back to Lobby
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <aside className="flex w-24 flex-col gap-2">
              <div className="font-display text-[10px] tracking-[0.2em] text-slate-500 uppercase">
                Next
              </div>
              <div className="flex flex-col items-center gap-1 rounded border border-[#00F0FF]/25 bg-[#090B12] py-2">
                {hud.nextQueue.map((piece, idx) => (
                  <MiniPieceCanvas
                    key={`${idx}-${piece}`}
                    piece={piece}
                    width={84}
                    height={50}
                    cellSize={15}
                    glowIntensity={glowIntensity}
                  />
                ))}
              </div>
              <div className="rounded border border-[#FF006E]/25 bg-[#090B12] px-3 py-2">
                <div className="font-display text-[10px] text-slate-500 uppercase">Combo</div>
                <div className="font-display text-base font-bold text-[#FF006E]">
                  {hud.combo > 0 ? `${hud.combo}x` : '—'}
                </div>
              </div>
            </aside>
          </div>

          <section className="flex flex-col items-center rounded border border-[#FF2A4B]/30 bg-[#090B12]/90 p-4">
            <div className="mb-2 flex w-full items-center justify-between text-xs">
              <span className="font-display font-bold text-[#FF2A4B]">
                {opponentInfo?.username ?? 'Opponent'}
              </span>
              <span className="font-mono-tech text-slate-400">
                {opponentInfo?.rating ?? 1500}
              </span>
            </div>
            <div className="rounded border border-[#FF2A4B]/40 bg-[#070910] p-0.5">
              <canvas
                ref={oppCanvasRef}
                style={{
                  width: `${BOARD_WIDTH * OPP_CELL}px`,
                  height: `${VISIBLE_HEIGHT * OPP_CELL}px`,
                }}
                className="block rounded-sm"
              />
            </div>
            <div className="font-mono-tech mt-2 flex w-full justify-between text-[11px] text-slate-400">
              <span>SCORE {hud.oppScore.toLocaleString()}</span>
              <span>LINES {hud.oppLines}</span>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // VIEW 3: ROOM CODE WAITING LOBBY WITH CHAT & EMOTES
  if (roomState) {
    return (
      <div className="flex min-h-screen flex-col bg-[#05060A] text-white">
        <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
          <button
            type="button"
            onClick={leaveRoom}
            className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase hover:text-[#00F0FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
            Versus
          </span>
          <div
            className={`h-2.5 w-2.5 rounded-full ${
              connected
                ? 'bg-[#00FF88] shadow-[0_0_8px_rgba(0,255,136,0.85)]'
                : 'bg-[#FF2A4B]'
            }`}
          />
        </header>

        <main className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
          <div className="w-full max-w-sm rounded border border-[#00F0FF]/30 bg-[#080B14] px-7 py-6 shadow-[0_0_28px_rgba(0,240,255,0.12)]">
            <div className="font-display text-[11px] tracking-[0.25em] text-slate-400 uppercase">
              Room Code
            </div>

            <button
              type="button"
              onClick={() => void copyCode()}
              className="neon-cyan-text font-display mt-3 inline-flex items-center gap-3 text-4xl font-black tracking-[0.28em]"
            >
              <span>{roomState.code}</span>
              {copied ? (
                <Check className="h-5 w-5 text-[#00FF88]" />
              ) : (
                <Copy className="h-5 w-5 text-[#00F0FF]/70" />
              )}
            </button>

            <p className="font-mono-tech mt-3 text-xs text-slate-400">
              {copied ? 'Room code copied!' : 'Share this code with your opponent'}
            </p>

            <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-left text-xs">
              {roomState.players.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between rounded bg-white/[0.03] px-3 py-2"
                >
                  <span className="font-display font-bold text-white">{p.username}</span>
                  <span className="font-mono-tech text-[#00F0FF]">{p.rating}</span>
                </div>
              ))}
              {roomState.players.length < 2 && (
                <div className="font-mono-tech py-1.5 text-center text-[11px] text-slate-500">
                  Waiting for opponent to join...
                </div>
              )}
            </div>

            {/* Live Lobby Chat & Quick Emotes */}
            <div className="mt-4 border-t border-white/10 pt-4 text-left">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_EMOTES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => sendChat(undefined, em)}
                    className="font-display rounded border border-[#00F0FF]/30 bg-[#00F0FF]/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#00F0FF] uppercase transition hover:border-[#00F0FF] hover:bg-[#00F0FF]/20"
                  >
                    {em}
                  </button>
                ))}
              </div>

              <div className="max-h-28 space-y-1.5 overflow-y-auto rounded border border-white/5 bg-black/40 p-2.5 font-mono-tech text-[11px]">
                {chatMessages.length === 0 ? (
                  <div className="text-slate-600">Say GLHF or drop an emote...</div>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="leading-snug">
                      <span className="font-bold text-[#00F0FF]">{m.username}: </span>
                      {m.emote ? (
                        <span className="font-display rounded bg-[#FF006E]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#FF006E]">
                          {m.emote}
                        </span>
                      ) : (
                        <span className="text-slate-200">{m.text}</span>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = chatInput.trim();
                  if (!trimmed) return;
                  sendChat(trimmed);
                  setChatInput('');
                }}
                className="mt-2 flex gap-1.5"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message room..."
                  maxLength={120}
                  className="font-mono-tech flex-1 rounded border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600 focus:border-[#00F0FF]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  className="font-display rounded border border-[#00F0FF]/40 bg-[#00F0FF]/15 px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] text-[#00F0FF] uppercase hover:bg-[#00F0FF]/25"
                >
                  Send
                </button>
              </form>
            </div>
          </div>

          <button
            type="button"
            onClick={leaveRoom}
            className="font-display mt-6 text-xs font-bold tracking-[0.25em] text-slate-400 uppercase hover:text-[#FF006E]"
          >
            Leave
          </button>
        </main>
      </div>
    );
  }

  // VIEW 4: VERSUS HUB + MATCHMAKING QUEUE OVERLAY
  return (
    <div className="flex min-h-screen flex-col bg-[#05060A] text-white">
      <header className="flex h-14 items-center justify-between border-b border-white/10 px-6">
        <Link
          to="/"
          className="font-display inline-flex items-center gap-2 text-xs tracking-[0.2em] text-slate-400 uppercase hover:text-[#00F0FF]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>
        <span className="font-display text-xs font-bold tracking-[0.25em] text-[#00F0FF] uppercase">
          Versus
        </span>
        <div
          className={`h-2.5 w-2.5 rounded-full ${
            connected
              ? 'bg-[#00FF88] shadow-[0_0_8px_rgba(0,255,136,0.85)]'
              : 'bg-[#FF2A4B] shadow-[0_0_8px_rgba(255,42,75,0.85)]'
          }`}
          title={connected ? 'Realtime server connected' : 'Realtime server offline'}
        />
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-6 py-12">
        <div className="mb-8 flex flex-wrap items-center justify-center gap-2.5 rounded border border-white/15 bg-[#090C16] px-5 py-2.5 text-xs">
          <span className="font-mono-tech text-slate-400">Playing as</span>
          {isEditingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void setUsername(draftName);
                setIsEditingName(false);
              }}
            >
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => {
                  void setUsername(draftName);
                  setIsEditingName(false);
                }}
                autoFocus
                maxLength={18}
                className="font-display w-36 rounded border border-[#00F0FF]/60 bg-black px-2 py-0.5 text-xs font-bold text-[#00F0FF] outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftName(username);
                setIsEditingName(true);
              }}
              className="font-display inline-flex items-center gap-1.5 font-bold text-[#00F0FF] hover:underline"
            >
              <span>{username}</span>
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}
          <span className="font-mono-tech text-slate-400">
            {glickoRating} ±{glickoRd}
          </span>
          <span
            className="font-display rounded border border-white/10 bg-black/50 px-2 py-0.5 text-[10px] font-bold"
            style={{ color: tier.color }}
          >
            {tier.name}
          </span>
        </div>

        <h1 className="font-display text-3xl font-bold tracking-wide text-white sm:text-4xl">
          Versus
        </h1>
        <p className="font-mono-tech mt-3 text-center text-xs text-slate-400">
          Challenge players worldwide in real-time Tetris battles.
        </p>

        {searchingQueue ? (
          <div className="mt-10 flex w-full max-w-md flex-col items-center rounded-lg border border-[#00F0FF]/40 bg-[#090B14] p-8 text-center shadow-[0_0_32px_rgba(0,240,255,0.16)]">
            <Loader2 className="h-9 w-9 animate-spin text-[#00F0FF]" />
            <h2 className="font-display mt-4 text-lg font-bold tracking-[0.18em] text-white uppercase">
              Searching {searchingQueue} Match...
            </h2>
            <p className="font-mono-tech mt-2 text-xs text-slate-400">
              {searchingQueue === 'ranked'
                ? `Matching near ${glickoRating} SR (±${150 + queueSeconds * 35})`
                : 'Finding next available opponent'}{' '}
              · {queueSeconds}s
            </p>
            <button
              type="button"
              onClick={cancelMatchmaking}
              className="font-display mt-6 rounded border border-white/20 px-6 py-2 text-xs font-bold tracking-[0.18em] text-slate-300 uppercase transition hover:border-[#FF006E] hover:text-[#FF006E]"
            >
              Cancel Queue
            </button>
          </div>
        ) : (
          <>
            <div className="mt-10 grid w-full grid-cols-1 gap-4 md:grid-cols-3">
              <button
                type="button"
                onClick={() => joinMatchmaking('ranked')}
                className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#00F0FF]/50"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-[#00F0FF]">
                    Ranked
                  </h2>
                  <Swords className="h-4 w-4 text-[#00F0FF]" />
                </div>
                <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
                  Compete for rating. Glicko-2 matchmaking finds your closest rival.
                </p>
              </button>

              <button
                type="button"
                onClick={() => joinMatchmaking('casual')}
                className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#00FF88]/50"
              >
                <h2 className="font-display text-base font-bold text-[#00FF88]">
                  Casual
                </h2>
                <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
                  Play for fun with no rating on the line. Quick FIFO matchmaking.
                </p>
              </button>

              <button
                type="button"
                onClick={createPrivateRoom}
                className="flex flex-col rounded border border-white/10 bg-[#0A0C16] p-6 text-left transition hover:-translate-y-0.5 hover:border-[#B026FF]/50"
              >
                <h2 className="font-display text-base font-bold text-[#B026FF]">
                  Private Lobby
                </h2>
                <p className="font-mono-tech mt-3 text-xs leading-relaxed text-slate-400">
                  Create a room and share the code with a friend (or spectate live).
                </p>
              </button>
            </div>

            <div className="mt-5 flex w-full flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={createPrivateRoom}
                className="font-display flex-1 rounded border border-[#00F0FF]/45 bg-[#00F0FF]/[0.04] px-5 py-3 text-xs font-bold tracking-[0.18em] text-[#00F0FF] uppercase transition hover:bg-[#00F0FF]/15"
              >
                + Create Private Room
              </button>

              <form onSubmit={joinPrivateRoom} className="flex flex-1 gap-2">
                <input
                  type="text"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="ROOM CODE"
                  maxLength={6}
                  className="font-display flex-1 rounded border border-white/15 bg-[#090B14] px-4 py-3 text-xs tracking-[0.22em] text-white uppercase placeholder:text-slate-600 focus:border-[#00F0FF]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  className="font-display rounded border border-[#00F0FF]/45 bg-[#00F0FF]/15 px-6 py-3 text-xs font-bold tracking-[0.18em] text-[#00F0FF] uppercase transition hover:bg-[#00F0FF]/25"
                >
                  Join
                </button>
              </form>
            </div>
          </>
        )}

        {notice && (
          <div className="mt-5 w-full rounded border border-[#FF2A4B]/40 bg-[#FF2A4B]/10 px-4 py-3 font-mono-tech text-xs text-[#FF2A4B]">
            {notice}
          </div>
        )}
      </main>
    </div>
  );
}