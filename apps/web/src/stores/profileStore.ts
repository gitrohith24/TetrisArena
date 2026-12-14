import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getProfileLevelFromXp, getRankTier } from '@tetris-arena/engine';
import type { GameMode } from '@tetris-arena/engine';

export interface MatchHistoryItem {
  id: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  xpEarned: number;
  playedAt: string;
}

interface ProfileState {
  username: string;
  isGuest: boolean;
  totalXp: number;
  glickoRating: number;
  glickoRd: number;
  gamesPlayed: number;
  totalLines: number;
  bestClassicScore: number;
  bestSprintMs: number | null;
  bestUltraScore: number;
  wins: number;
  losses: number;
  history: MatchHistoryItem[];
  setUsername: (name: string) => void;
  recordSinglePlayerRun: (run: {
    mode: GameMode;
    score: number;
    lines: number;
    durationMs: number;
    pps: number;
    won: boolean;
  }) => number;
}

const randomGuestName = () => `Player${Math.floor(1000 + Math.random() * 9000)}`;

export const useProfileStore = create<ProfileState>()(
  persist(
    (set) => ({
      username: randomGuestName(),
      isGuest: true,
      totalXp: 320,
      glickoRating: 1500,
      glickoRd: 350,
      gamesPlayed: 0,
      totalLines: 0,
      bestClassicScore: 0,
      bestSprintMs: null,
      bestUltraScore: 0,
      wins: 0,
      losses: 0,
      history: [],

      setUsername: (name) =>
        set({ username: name.trim().slice(0, 18) || randomGuestName() }),

      recordSinglePlayerRun: (run) => {
        const baseXp = Math.max(
          25,
          Math.round(run.lines * 12 + run.score / 200 + (run.won ? 100 : 0)),
        );

        set((state) => {
          const nextBestSprint =
            run.mode === 'sprint' && run.won
              ? state.bestSprintMs === null
                ? run.durationMs
                : Math.min(state.bestSprintMs, run.durationMs)
              : state.bestSprintMs;

          const entry: MatchHistoryItem = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            mode: run.mode,
            score: run.score,
            lines: run.lines,
            durationMs: run.durationMs,
            pps: run.pps,
            xpEarned: baseXp,
            playedAt: new Date().toISOString(),
          };

          return {
            totalXp: state.totalXp + baseXp,
            gamesPlayed: state.gamesPlayed + 1,
            totalLines: state.totalLines + run.lines,
            bestClassicScore:
              run.mode === 'classic'
                ? Math.max(state.bestClassicScore, run.score)
                : state.bestClassicScore,
            bestSprintMs: nextBestSprint,
            bestUltraScore:
              run.mode === 'ultra'
                ? Math.max(state.bestUltraScore, run.score)
                : state.bestUltraScore,
            wins: run.mode === 'ai_versus' && run.won ? state.wins + 1 : state.wins,
            losses: run.mode === 'ai_versus' && !run.won ? state.losses + 1 : state.losses,
            history: [entry, ...state.history].slice(0, 30),
          };
        });

        return baseXp;
      },
    }),
    { name: 'tetris-arena-profile-v1' },
  ),
);

export function useProfileSummary() {
  const { username, totalXp, glickoRating, glickoRd } = useProfileStore();
  const levelInfo = getProfileLevelFromXp(totalXp);
  const tier = getRankTier(glickoRating);
  return { username, totalXp, glickoRating, glickoRd, levelInfo, tier };
}