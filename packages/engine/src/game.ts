import {
  addGarbageLines,
  clearLines,
  cloneBoard,
  createEmptyBoard,
  createSpawnPiece,
  getGhostY,
  isGrounded,
  isValidPosition,
  lockPiece,
} from './board.js';
import { BOARD_WIDTH } from './constants.js';
import { SeededRNG, SevenBag } from './rng.js';
import { detectTSpin, tryRotate } from './rotation.js';
import { calculateClearScore, getGravityCellsPerTick } from './scoring.js';
import type {
  ActivePiece,
  Board,
  GameMode,
  HandlingSettings,
  PieceType,
  TSpinType,
} from './types.js';

export const INPUT = {
  LEFT: 1 << 0,
  RIGHT: 1 << 1,
  SOFT_DROP: 1 << 2,
  HARD_DROP: 1 << 3,
  ROTATE_CW: 1 << 4,
  ROTATE_CCW: 1 << 5,
  ROTATE_180: 1 << 6,
  HOLD: 1 << 7,
  UNDO: 1 << 8,
} as const;

export type GameStatus = 'countdown' | 'playing' | 'paused' | 'won' | 'gameover';

export interface GarbagePacket {
  lines: number;
  holeColumn: number;
  delayTicks: number;
}

export interface GameEvent {
  tick: number;
  type: 'clear' | 'lock' | 'levelup' | 'milestone' | 'garbage' | 'win' | 'gameover';
  label: string | null;
  clearedRows?: number[];
  outgoingAttack?: number;
  tSpin?: TSpinType;
  combo?: number;
  isPerfectClear?: boolean;
}

export type ReplayFrame = [tick: number, inputMask: number];

export interface GameConfig {
  mode: GameMode;
  seed: number;
  handling?: Partial<HandlingSettings>;
  skipCountdown?: boolean;
}

interface ZenSnapshot {
  board: Board;
  activePiece: ActivePiece;
  holdPiece: PieceType | null;
  score: number;
  lines: number;
  piecesPlaced: number;
}

const DEFAULT_HANDLING: HandlingSettings = {
  dasMs: 133,
  arrMs: 10,
  sdf: 20,
};

const TICK_MS = 1000 / 60;
const LOCK_DELAY_TICKS = 30; // 500ms at 60Hz
const MAX_LOCK_RESETS = 15;
const SPRINT_TARGET_LINES = 40;
const ULTRA_LIMIT_TICKS = 120 * 60; // 2 minutes
const CHEESE_ROWS = 10;
const MILESTONE_LEVELS = new Set([5, 10, 15, 20]);

export class TetrisGame {
  readonly mode: GameMode;
  readonly seed: number;
  readonly handling: HandlingSettings;

  board: Board;
  activePiece: ActivePiece;
  holdPiece: PieceType | null = null;
  canHold = true;
  status: GameStatus;
  countdownTicks: number;

  score = 0;
  lines = 0;
  level = 1;
  combo = -1;
  maxCombo = 0;
  b2bCount = 0;
  piecesPlaced = 0;
  tSpins = 0;
  perfectClears = 0;
  attackSent = 0;
  tickCount = 0;

  pendingGarbage: GarbagePacket[] = [];
  events: GameEvent[] = [];
  replayFrames: ReplayFrame[] = [];

  private readonly bag: SevenBag;
  private readonly cheeseRng: SeededRNG;
  private prevMask = 0;
  private gravityAccumulator = 0;
  private lockTimerTicks = 0;
  private lockResets = 0;
  private lowestYReached = 0;
  private lastActionWasRotation = false;
  private lastKickIndex = 0;

  // DAS / ARR state
  private moveDir: -1 | 0 | 1 = 0;
  private dasAccumulatorMs = 0;
  private arrAccumulatorMs = 0;

  private zenHistory: ZenSnapshot[] = [];

  constructor(config: GameConfig) {
    this.mode = config.mode;
    this.seed = config.seed >>> 0;
    this.handling = { ...DEFAULT_HANDLING, ...config.handling };
    this.bag = new SevenBag(this.seed);
    this.cheeseRng = new SeededRNG(this.seed ^ 0x9e3779b9);
    this.board = createEmptyBoard();

    if (this.mode === 'cheese') {
      this.seedCheeseBoard();
    }

    this.countdownTicks = config.skipCountdown ? 0 : 180; // 3 seconds
    this.status = this.countdownTicks > 0 ? 'countdown' : 'playing';
    this.activePiece = createSpawnPiece(this.bag.next());
    this.lowestYReached = this.activePiece.y;
  }

  private seedCheeseBoard(): void {
    let prevHole = -1;
    for (let i = 0; i < CHEESE_ROWS; i++) {
      let hole = this.cheeseRng.nextInt(BOARD_WIDTH);
      if (hole === prevHole) {
        hole = (hole + 1 + this.cheeseRng.nextInt(BOARD_WIDTH - 1)) % BOARD_WIDTH;
      }
      prevHole = hole;
      addGarbageLines(this.board, 1, hole);
    }
  }

  getNextQueue(count = 6): PieceType[] {
    return this.bag.peek(count);
  }

  getGhostY(): number {
    return getGhostY(this.board, this.activePiece);
  }

  getElapsedMs(): number {
    return Math.round(this.tickCount * TICK_MS);
  }

  getRemainingUltraMs(): number {
    const remainingTicks = Math.max(0, ULTRA_LIMIT_TICKS - this.tickCount);
    return Math.round(remainingTicks * TICK_MS);
  }

  getPps(): number {
    if (this.tickCount === 0) return 0;
    return Number((this.piecesPlaced / (this.tickCount / 60)).toFixed(2));
  }

  getApm(): number {
    if (this.tickCount === 0) return 0;
    return Number(((this.attackSent / (this.tickCount / 60)) * 60).toFixed(1));
  }

  getRemainingCheeseRows(): number {
    let count = 0;
    for (const row of this.board) {
      if (row.includes('G')) count++;
    }
    return count;
  }

  getTotalPendingGarbage(): number {
    return this.pendingGarbage.reduce((sum, p) => sum + p.lines, 0);
  }

  getCountdownNumber(): number {
    if (this.status !== 'countdown') return 0;
    return Math.ceil(this.countdownTicks / 60);
  }

  togglePause(): void {
    if (this.status === 'playing') this.status = 'paused';
    else if (this.status === 'paused') this.status = 'playing';
  }

  receiveGarbage(lines: number, holeColumn?: number): void {
    if (lines <= 0 || this.status !== 'playing') return;
    const hole = holeColumn ?? this.cheeseRng.nextInt(BOARD_WIDTH);
    this.pendingGarbage.push({ lines, holeColumn: hole, delayTicks: 30 });
  }

  /** Advance simulation by exactly one 60Hz tick */
  tick(inputMask: number): GameEvent[] {
    this.events = [];

    if (this.status === 'paused' || this.status === 'won' || this.status === 'gameover') {
      return this.events;
    }

    if (this.status === 'countdown') {
      this.countdownTicks--;
      if (this.countdownTicks <= 0) {
        this.status = 'playing';
      }
      return this.events;
    }

    if (inputMask !== this.prevMask) {
      this.replayFrames.push([this.tickCount, inputMask]);
    }

    const pressed = inputMask & ~this.prevMask;
    this.prevMask = inputMask;
    this.tickCount++;

    // Decrement incoming garbage telegraph timers
    for (const packet of this.pendingGarbage) {
      if (packet.delayTicks > 0) packet.delayTicks--;
    }

    // Zen Undo
    if (this.mode === 'zen' && (pressed & INPUT.UNDO) !== 0) {
      this.performZenUndo();
      return this.events;
    }

    // Hold Piece
    if ((pressed & INPUT.HOLD) !== 0) {
      this.performHold();
    }

    // Rotations
    if ((pressed & INPUT.ROTATE_CW) !== 0) this.performRotate('cw');
    if ((pressed & INPUT.ROTATE_CCW) !== 0) this.performRotate('ccw');
    if ((pressed & INPUT.ROTATE_180) !== 0) this.performRotate('180');

    // Horizontal Movement (DAS / ARR)
    this.handleHorizontalInput(inputMask, pressed);

    // Hard Drop
    if ((pressed & INPUT.HARD_DROP) !== 0) {
      this.performHardDrop();
      this.checkTimeWinCondition();
      return this.events;
    }

    // Gravity + Soft Drop
    const softDropping = (inputMask & INPUT.SOFT_DROP) !== 0;
    const baseGravity = this.mode === 'zen' ? 0 : getGravityCellsPerTick(this.level);

    if (softDropping && this.handling.sdf === Infinity) {
      const ghostY = getGhostY(this.board, this.activePiece);
      const dropRows = ghostY - this.activePiece.y;
      if (dropRows > 0) {
        this.activePiece.y = ghostY;
        this.score += dropRows;
        this.lastActionWasRotation = false;
        this.onLowerRowReached();
      }
    } else {
      const effectiveGravity = softDropping
        ? Math.max(baseGravity * this.handling.sdf, 0.5)
        : baseGravity;

      this.gravityAccumulator += effectiveGravity;
      while (this.gravityAccumulator >= 1) {
        this.gravityAccumulator -= 1;
        if (this.tryMove(0, 1)) {
          if (softDropping) this.score += 1;
          this.lastActionWasRotation = false;
          this.onLowerRowReached();
        } else {
          this.gravityAccumulator = 0;
          break;
        }
      }
    }

    // Extended Lock Delay
    if (isGrounded(this.board, this.activePiece)) {
      if (this.mode !== 'zen') {
        this.lockTimerTicks++;
        if (this.lockTimerTicks >= LOCK_DELAY_TICKS) {
          this.lockActivePiece();
        }
      }
    } else {
      this.lockTimerTicks = 0;
    }

    this.checkTimeWinCondition();
    return this.events;
  }

  private checkTimeWinCondition(): void {
    if (this.mode === 'ultra' && this.status === 'playing' && this.tickCount >= ULTRA_LIMIT_TICKS) {
      this.status = 'won';
      this.events.push({ tick: this.tickCount, type: 'win', label: 'TIME UP!' });
    }
  }

  private handleHorizontalInput(mask: number, pressed: number): void {
    const leftHeld = (mask & INPUT.LEFT) !== 0;
    const rightHeld = (mask & INPUT.RIGHT) !== 0;
    const leftPressed = (pressed & INPUT.LEFT) !== 0;
    const rightPressed = (pressed & INPUT.RIGHT) !== 0;

    let desiredDir: -1 | 0 | 1 = this.moveDir;
    if (leftPressed) desiredDir = -1;
    else if (rightPressed) desiredDir = 1;
    else if (leftHeld && !rightHeld) desiredDir = -1;
    else if (rightHeld && !leftHeld) desiredDir = 1;
    else if (!leftHeld && !rightHeld) desiredDir = 0;

    if (desiredDir !== this.moveDir) {
      this.moveDir = desiredDir;
      this.dasAccumulatorMs = 0;
      this.arrAccumulatorMs = 0;
      if (this.moveDir !== 0 && this.tryMove(this.moveDir, 0)) {
        this.lastActionWasRotation = false;
        this.onGroundedManipulation();
      }
      return;
    }

    if (this.moveDir === 0) return;

    this.dasAccumulatorMs += TICK_MS;
    if (this.dasAccumulatorMs < this.handling.dasMs) return;

    if (this.handling.arrMs === 0) {
      // Instant wall teleport (0ms ARR)
      let moved = false;
      while (this.tryMove(this.moveDir, 0)) {
        moved = true;
      }
      if (moved) {
        this.lastActionWasRotation = false;
        this.onGroundedManipulation();
      }
    } else {
      this.arrAccumulatorMs += TICK_MS;
      while (this.arrAccumulatorMs >= this.handling.arrMs) {
        this.arrAccumulatorMs -= this.handling.arrMs;
        if (this.tryMove(this.moveDir, 0)) {
          this.lastActionWasRotation = false;
          this.onGroundedManipulation();
        } else {
          break;
        }
      }
    }
  }

  private tryMove(dx: number, dy: number): boolean {
    const candidate: ActivePiece = {
      ...this.activePiece,
      x: this.activePiece.x + dx,
      y: this.activePiece.y + dy,
    };
    if (isValidPosition(this.board, candidate)) {
      this.activePiece = candidate;
      return true;
    }
    return false;
  }

  private performRotate(dir: 'cw' | 'ccw' | '180'): void {
    const result = tryRotate(this.board, this.activePiece, dir);
    if (result.success) {
      this.activePiece = result.piece;
      this.lastActionWasRotation = true;
      this.lastKickIndex = result.kickIndex;
      this.onGroundedManipulation();
    }
  }

  private onLowerRowReached(): void {
    if (this.activePiece.y > this.lowestYReached) {
      this.lowestYReached = this.activePiece.y;
      this.lockResets = 0;
      this.lockTimerTicks = 0;
    }
  }

  private onGroundedManipulation(): void {
    if (isGrounded(this.board, this.activePiece) && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimerTicks = 0;
      this.lockResets++;
    }
  }

  private performHold(): void {
    if (!this.canHold) return;
    const currentType = this.activePiece.type;
    if (this.holdPiece === null) {
      this.holdPiece = currentType;
      this.spawnNextPiece();
    } else {
      const swapped = this.holdPiece;
      this.holdPiece = currentType;
      this.activePiece = createSpawnPiece(swapped);
      this.resetPieceTimers();
      if (!isValidPosition(this.board, this.activePiece) && this.mode !== 'zen') {
        this.triggerGameOver();
      }
    }
    this.canHold = false;
  }

  private performHardDrop(): void {
    const ghostY = getGhostY(this.board, this.activePiece);
    const dropRows = ghostY - this.activePiece.y;
    if (dropRows > 0) {
      this.activePiece.y = ghostY;
      this.score += dropRows * 2;
      this.lastActionWasRotation = false;
    }
    this.lockActivePiece();
  }

  private performZenUndo(): void {
    const prev = this.zenHistory.pop();
    if (!prev) return;
    this.board = prev.board;
    this.activePiece = prev.activePiece;
    this.holdPiece = prev.holdPiece;
    this.score = prev.score;
    this.lines = prev.lines;
    this.piecesPlaced = prev.piecesPlaced;
    this.canHold = true;
    this.resetPieceTimers();
  }

  private lockActivePiece(): void {
    if (this.mode === 'zen') {
      this.zenHistory.push({
        board: cloneBoard(this.board),
        activePiece: { ...this.activePiece },
        holdPiece: this.holdPiece,
        score: this.score,
        lines: this.lines,
        piecesPlaced: this.piecesPlaced,
      });
      if (this.zenHistory.length > 30) {
        this.zenHistory.shift();
      }
    }

    const tSpin = detectTSpin(
      this.board,
      this.activePiece,
      this.lastActionWasRotation,
      this.lastKickIndex,
    );

    const lockedAboveVisible = lockPiece(this.board, this.activePiece);
    this.piecesPlaced++;

    if (lockedAboveVisible && this.mode !== 'zen') {
      this.triggerGameOver();
      return;
    }

    const { clearedCount, clearedRows, isPerfectClear } = clearLines(this.board);
    if (tSpin !== 'none') this.tSpins++;
    if (isPerfectClear) this.perfectClears++;

    if (clearedCount > 0) {
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    } else {
      this.combo = -1;
    }

    const clearResult = calculateClearScore({
      clearedCount,
      tSpin,
      level: this.level,
      combo: Math.max(0, this.combo),
      b2bCount: this.b2bCount,
      isPerfectClear,
    });

    this.score += clearResult.points;
    this.lines += clearedCount;

    if (clearedCount > 0) {
      this.b2bCount = clearResult.isDifficult ? this.b2bCount + 1 : 0;
    }

    // Outgoing attack cancels pending garbage before sending remainder
    let outgoingAttack = clearResult.attack;
    if (outgoingAttack > 0) {
      outgoingAttack = this.cancelPendingGarbage(outgoingAttack);
      this.attackSent += outgoingAttack;
    }

    if (clearedCount > 0 || tSpin !== 'none') {
      this.events.push({
        tick: this.tickCount,
        type: 'clear',
        label: clearResult.label,
        clearedRows,
        outgoingAttack,
        tSpin,
        combo: Math.max(0, this.combo),
        isPerfectClear,
      });
    } else {
      this.events.push({ tick: this.tickCount, type: 'lock', label: null });
      this.applyReadyGarbage();
    }

    // Level Progression (Classic / AI Versus)
    if (this.mode === 'classic' || this.mode === 'ai_versus') {
      const nextLevel = Math.floor(this.lines / 10) + 1;
      if (nextLevel > this.level) {
        this.level = nextLevel;
        const isMilestone = MILESTONE_LEVELS.has(this.level);
        this.events.push({
          tick: this.tickCount,
          type: isMilestone ? 'milestone' : 'levelup',
          label: isMilestone ? `MILESTONE LVL ${this.level}` : `LEVEL ${this.level}`,
        });
      }
    }

    // Mode Win Checks
    if (this.mode === 'sprint' && this.lines >= SPRINT_TARGET_LINES) {
      this.status = 'won';
      this.events.push({ tick: this.tickCount, type: 'win', label: '40L COMPLETE!' });
      return;
    }

    if (this.mode === 'cheese' && this.getRemainingCheeseRows() === 0) {
      this.status = 'won';
      this.events.push({ tick: this.tickCount, type: 'win', label: 'CHEESE CLEARED!' });
      return;
    }

    this.canHold = true;
    this.spawnNextPiece();
  }

  private cancelPendingGarbage(attack: number): number {
    let remaining = attack;
    while (remaining > 0 && this.pendingGarbage.length > 0) {
      const front = this.pendingGarbage[0];
      if (!front) break;
      if (front.lines <= remaining) {
        remaining -= front.lines;
        this.pendingGarbage.shift();
      } else {
        front.lines -= remaining;
        remaining = 0;
      }
    }
    return remaining;
  }

  private applyReadyGarbage(): void {
    let applied = 0;
    const maxPerLock = 8;

    while (applied < maxPerLock && this.pendingGarbage.length > 0) {
      const front = this.pendingGarbage[0];
      if (!front || front.delayTicks > 0) break;

      const chunk = Math.min(front.lines, maxPerLock - applied);
      addGarbageLines(this.board, chunk, front.holeColumn);
      applied += chunk;
      front.lines -= chunk;
      if (front.lines <= 0) {
        this.pendingGarbage.shift();
      }
    }

    if (applied > 0) {
      this.events.push({
        tick: this.tickCount,
        type: 'garbage',
        label: `+${applied} GARBAGE`,
      });
    }
  }

  private spawnNextPiece(): void {
    this.activePiece = createSpawnPiece(this.bag.next());
    this.resetPieceTimers();

    if (!isValidPosition(this.board, this.activePiece)) {
      if (this.mode === 'zen') {
        this.board = createEmptyBoard();
      } else {
        this.triggerGameOver();
      }
    }
  }

  private resetPieceTimers(): void {
    this.gravityAccumulator = 0;
    this.lockTimerTicks = 0;
    this.lockResets = 0;
    this.lowestYReached = this.activePiece.y;
    this.lastActionWasRotation = false;
    this.lastKickIndex = 0;
  }

  private triggerGameOver(): void {
    this.status = 'gameover';
    this.events.push({ tick: this.tickCount, type: 'gameover', label: 'TOP OUT' });
  }
}