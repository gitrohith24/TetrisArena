import { describe, expect, it } from 'vitest';
import {
  chooseBotPlacement,
  exportReplay,
  getProfileLevelFromXp,
  getRankTier,
  INPUT,
  TetrisGame,
  verifyReplay,
} from '../src/index.js';

describe('TetrisGame full engine', () => {
  it('replays a game identically and catches tampered scores', () => {
    const game = new TetrisGame({
      mode: 'classic',
      seed: 424242,
      skipCountdown: true,
    });

    // Drop 5 pieces with movements & rotations
    for (let i = 0; i < 5; i++) {
      game.tick(INPUT.LEFT);
      game.tick(INPUT.ROTATE_CW);
      game.tick(INPUT.HARD_DROP);
      game.tick(0);
    }

    const replay = exportReplay(game);
    const legitimate = verifyReplay(replay, game.score);
    expect(legitimate.valid).toBe(true);
    expect(legitimate.score).toBe(game.score);
    expect(legitimate.piecesPlaced).toBe(5);

    const cheated = verifyReplay(replay, game.score + 99999);
    expect(cheated.valid).toBe(false);
  });

  it('seeds 10 garbage rows in Cheese Race mode', () => {
    const game = new TetrisGame({
      mode: 'cheese',
      seed: 101,
      skipCountdown: true,
    });
    expect(game.getRemainingCheeseRows()).toBe(10);
  });

  it('supports undo in Zen mode', () => {
    const game = new TetrisGame({
      mode: 'zen',
      seed: 777,
      skipCountdown: true,
    });
    game.tick(INPUT.HARD_DROP);
    game.tick(0);
    expect(game.piecesPlaced).toBe(1);

    game.tick(INPUT.UNDO);
    expect(game.piecesPlaced).toBe(0);
  });

  it('chooses a valid AI Bot placement', () => {
    const game = new TetrisGame({
      mode: 'ai_versus',
      seed: 888,
      skipCountdown: true,
    });
    const move = chooseBotPlacement(game.board, game.activePiece.type, 'grandmaster', 0.99);
    expect(move).not.toBeNull();
  });

  it('calculates Profile XP levels and Rank tiers accurately', () => {
    const lvl1 = getProfileLevelFromXp(0);
    expect(lvl1.level).toBe(1);

    const higher = getProfileLevelFromXp(1500);
    expect(higher.level).toBeGreaterThan(1);

    expect(getRankTier(1500).name).toBe('GOLD');
    expect(getRankTier(2400).name).toBe('GRANDMASTER');
  });
});