import type { TSpinType } from './types.js';

export interface ClearScoreResult {
  points: number;
  attack: number;
  label: string | null;
  isDifficult: boolean; // Maintains Back-to-Back (Tetris or T-Spin clear)
}

const COMBO_ATTACK_TABLE = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5] as const;

export function getGravityCellsPerTick(level: number): number {
  const clamped = Math.max(1, Math.min(20, level));
  if (clamped >= 20) return 20; // 20G instant fall
  const secondsPerRow = Math.pow(0.8 - (clamped - 1) * 0.007, clamped - 1);
  return 1 / 60 / secondsPerRow;
}

export function calculateClearScore(params: {
  clearedCount: number;
  tSpin: TSpinType;
  level: number;
  combo: number; // 0 on first clear, 1 on 2nd consecutive clear, etc.
  b2bCount: number; // Existing B2B streak before this clear
  isPerfectClear: boolean;
}): ClearScoreResult {
  const { clearedCount, tSpin, level, combo, b2bCount, isPerfectClear } = params;

  let basePoints = 0;
  let baseAttack = 0;
  let label: string | null = null;
  let isDifficult = false;

  if (tSpin === 'full') {
    isDifficult = clearedCount > 0;
    if (clearedCount === 0) {
      basePoints = 400;
      label = 'T-SPIN';
    } else if (clearedCount === 1) {
      basePoints = 800;
      baseAttack = 2;
      label = 'T-SPIN SINGLE';
    } else if (clearedCount === 2) {
      basePoints = 1200;
      baseAttack = 4;
      label = 'T-SPIN DOUBLE';
    } else if (clearedCount >= 3) {
      basePoints = 1600;
      baseAttack = 6;
      label = 'T-SPIN TRIPLE';
    }
  } else if (tSpin === 'mini') {
    isDifficult = clearedCount > 0;
    if (clearedCount === 0) {
      basePoints = 100;
      label = 'T-SPIN MINI';
    } else if (clearedCount === 1) {
      basePoints = 200;
      baseAttack = 0;
      label = 'T-SPIN MINI SINGLE';
    } else if (clearedCount >= 2) {
      basePoints = 400;
      baseAttack = 1;
      label = 'T-SPIN MINI DOUBLE';
    }
  } else {
    if (clearedCount === 1) {
      basePoints = 100;
      baseAttack = 0;
      label = 'SINGLE';
    } else if (clearedCount === 2) {
      basePoints = 300;
      baseAttack = 1;
      label = 'DOUBLE';
    } else if (clearedCount === 3) {
      basePoints = 500;
      baseAttack = 2;
      label = 'TRIPLE';
    } else if (clearedCount >= 4) {
      basePoints = 800;
      baseAttack = 4;
      label = 'TETRIS';
      isDifficult = true;
    }
  }

  let points = basePoints * level;
  let attack = baseAttack;

  // Back-to-Back bonus
  if (isDifficult && b2bCount > 0) {
    points = Math.round(points * 1.5);
    attack += b2bCount >= 3 ? 2 : 1;
    label = label ? `B2B ${label}` : 'BACK-TO-BACK';
  }

  // Combo bonus
  if (clearedCount > 0 && combo > 0) {
    points += 50 * combo * level;
    const comboIdx = Math.min(combo, COMBO_ATTACK_TABLE.length - 1);
    attack += COMBO_ATTACK_TABLE[comboIdx] ?? 0;
  }

  // Perfect Clear bonus
  if (isPerfectClear) {
    points += 3500 * level;
    attack += 10;
    label = 'PERFECT CLEAR';
  }

  return { points, attack, label, isDifficult };
}

/** XP progression curve for player profiles */
export function getXpForNextLevel(profileLevel: number): number {
  return Math.round(250 * Math.pow(Math.max(1, profileLevel), 1.35));
}

export function getProfileLevelFromXp(totalXp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
} {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));

  while (true) {
    const needed = getXpForNextLevel(level);
    if (remaining < needed) {
      return {
        level,
        currentLevelXp: remaining,
        nextLevelXp: needed,
        progressPercent: Math.min(100, Math.round((remaining / needed) * 100)),
      };
    }
    remaining -= needed;
    level++;
  }
}

export interface RankTier {
  name: string;
  color: string;
  minRating: number;
}

export const RANK_TIERS: readonly RankTier[] = [
  { name: 'BRONZE', color: '#CD7F32', minRating: 0 },
  { name: 'SILVER', color: '#C0C0C0', minRating: 1100 },
  { name: 'GOLD', color: '#FFD60A', minRating: 1350 },
  { name: 'PLATINUM', color: '#00F0FF', minRating: 1600 },
  { name: 'DIAMOND', color: '#B026FF', minRating: 1850 },
  { name: 'MASTER', color: '#FF006E', minRating: 2100 },
  { name: 'GRANDMASTER', color: '#00FF88', minRating: 2350 },
];

export function getRankTier(rating: number): RankTier {
  let matched: RankTier = RANK_TIERS[0]!;
  for (const tier of RANK_TIERS) {
    if (rating >= tier.minRating) {
      matched = tier;
    }
  }
  return matched;
}