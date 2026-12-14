import { ALL_PIECES } from './constants.js';
import type { PieceType } from './types.js';

/**
 * Deterministic 32-bit PRNG (Mulberry32).
 * Same seed always produces the exact same sequence across browsers and Node.js.
 */
export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Returns a float in [0, 1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [0, maxExclusive) */
  nextInt(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }
}

/**
 * Guideline 7-Bag Randomizer.
 * Deals all 7 Tetrominoes in a shuffled batch before starting the next bag.
 */
export class SevenBag {
  private readonly rng: SeededRNG;
  private queue: PieceType[] = [];

  constructor(seed: number) {
    this.rng = new SeededRNG(seed);
    this.refill();
    this.refill();
  }

  private refill(): void {
    const bag: PieceType[] = [...ALL_PIECES];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = this.rng.nextInt(i + 1);
      const a = bag[i];
      const b = bag[j];
      if (a !== undefined && b !== undefined) {
        bag[i] = b;
        bag[j] = a;
      }
    }
    this.queue.push(...bag);
  }

  next(): PieceType {
    if (this.queue.length <= 7) {
      this.refill();
    }
    const piece = this.queue.shift();
    if (!piece) {
      throw new Error('SevenBag queue unexpectedly empty');
    }
    return piece;
  }

  peek(count = 6): PieceType[] {
    while (this.queue.length < count) {
      this.refill();
    }
    return this.queue.slice(0, count);
  }
}