import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getProfileLevelFromXp, getRankTier } from '@tetris-arena/engine';
import type { GameMode } from '@tetris-arena/engine';
import { arenaApi } from '../network/api';
import type { ServerUserProfile } from '../network/api';

export interface MatchHistoryItem {
  id: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  xpEarned: number;
  verified?: boolean;
  playedAt: string;
}

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  type: 'lines' | 'score' | 'pieces';
  target: number;
  progress: number;
  xpReward: number;
  claimed: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  color: string;
}

export const ACHIEVEMENT_CATALOG: readonly AchievementDef[] = [
  {
    id: 'first_match',
    title: 'Arena Debut',
    description: 'Complete your first match in any mode.',
    color: '#00F0FF',
  },
  {
    id: 'line_hunter_50',
    title: 'Neon Sweeper',
    description: 'Clear 50 total lines across all modes.',
    color: '#00FF88',
  },
  {
    id: 'score_5k',
    title: 'High Voltage',
    description: 'Score 5,000+ points in a single Classic or Ultra run.',
    color: '#FFD60A',
  },
  {
    id: 'speed_demon',
    title: 'Speedrunner',
    description: 'Finish a 40-Line Sprint under 90 seconds.',
    color: '#FF006E',
  },
  {
    id: 'bot_slayer',
    title: 'Machine Breaker',
    description: 'Defeat an AI opponent in AI Versus mode.',
    color: '#FF2A4B',
  },
  {
    id: 'level_5',
    title: 'Rising Contender',
    description: 'Reach Profile Level 5 through gameplay and missions.',
    color: '#B026FF',
  },
];

function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function createDailyMissions(): DailyMission[] {
  return [
    {
      id: 'daily_lines',
      title: 'Line Sweeper',
      description: 'Clear 20 lines in any mode',
      type: 'lines',
      target: 20,
      progress: 0,
      xpReward: 150,
      claimed: false,
    },
    {
      id: 'daily_score',
      title: 'Score Surge',
      description: 'Earn 4,000 total score today',
      type: 'score',
      target: 4000,
      progress: 0,
      xpReward: 200,
      claimed: false,
    },
    {
      id: 'daily_pieces',
      title: 'Stack Architect',
      description: 'Place 60 tetrominoes in matches',
      type: 'pieces',
      target: 60,
      progress: 0,
      xpReward: 120,
      claimed: false,
    },
  ];
}

const randomGuestName = () => `Player${Math.floor(1000 + Math.random() * 9000)}`;

function evaluateAchievements(state: {
  gamesPlayed: number;
  totalLines: number;
  bestClassicScore: number;
  bestUltraScore: number;
  bestSprintMs: number | null;
  wins: number;
  totalXp: number;
  unlockedAchievements: string[];
}): string[] {
  const unlocked = new Set(state.unlockedAchievements);

  if (state.gamesPlayed >= 1) unlocked.add('first_match');
  if (state.totalLines >= 50) unlocked.add('line_hunter_50');
  if (state.bestClassicScore >= 5000 || state.bestUltraScore >= 5000) {
    unlocked.add('score_5k');
  }
  if (state.bestSprintMs !== null && state.bestSprintMs <= 90_000) {
    unlocked.add('speed_demon');
  }
  if (state.wins >= 1) unlocked.add('bot_slayer');
  if (getProfileLevelFromXp(state.totalXp).level >= 5) {
    unlocked.add('level_5');
  }

  return Array.from(unlocked);
}

function mapServerUser(user: ServerUserProfile) {
  return {
    userId: user.id,
    username: user.username,
    isGuest: user.isGuest,
    email: user.email,
    totalXp: user.totalXp,
    glickoRating: user.glickoRating,
    glickoRd: user.glickoRd,
    gamesPlayed: user.gamesPlayed,
    totalLines: user.totalLines,
    totalPiecesPlaced: user.totalPiecesPlaced,
    bestClassicScore: user.bestClassicScore,
    bestSprintMs: user.bestSprintMs,
    bestUltraScore: user.bestUltraScore,
    wins: user.wins,
    losses: user.losses,
    missionResetDate: user.missionResetDate,
    dailyMissions: user.dailyMissions,
    unlockedAchievements: user.unlockedAchievements,
    pinnedAchievements: user.pinnedAchievements,
    history: user.history,
    serverConnected: true,
  };
}

interface ProfileState {
  userId: string | null;
  authToken: string | null;
  email: string | null;
  serverConnected: boolean;
  username: string;
  isGuest: boolean;
  totalXp: number;
  glickoRating: number;
  glickoRd: number;
  gamesPlayed: number;
  totalLines: number;
  totalPiecesPlaced: number;
  bestClassicScore: number;
  bestSprintMs: number | null;
  bestUltraScore: number;
  wins: number;
  losses: number;
  history: MatchHistoryItem[];
  missionResetDate: string;
  dailyMissions: DailyMission[];
  unlockedAchievements: string[];
  pinnedAchievements: string[];

  initSession: () => Promise<void>;
  registerAccount: (params: {
    username: string;
    email: string;
    password: string;
  }) => Promise<void>;
  loginAccount: (params: { email: string; password: string }) => Promise<void>;
  logoutAccount: () => Promise<void>;
  hydrateFromServer: (user: ServerUserProfile) => void;
  setUsername: (name: string) => Promise<string | null>;
  ensureDailyMissionsFresh: () => void;
  claimMission: (missionId: string) => Promise<number>;
  togglePinAchievement: (achievementId: string) => Promise<void>;
  recordSinglePlayerRun: (run: {
    mode: GameMode;
    score: number;
    lines: number;
    durationMs: number;
    pps: number;
    won: boolean;
    piecesPlaced?: number;
  }) => number;
}

export const useProfileStore = create<ProfileState>()(
  persist(
    (set, get) => ({
      userId: null,
      authToken: null,
      email: null,
      serverConnected: false,
      username: randomGuestName(),
      isGuest: true,
      totalXp: 320,
      glickoRating: 1500,
      glickoRd: 350,
      gamesPlayed: 0,
      totalLines: 0,
      totalPiecesPlaced: 0,
      bestClassicScore: 0,
      bestSprintMs: null,
      bestUltraScore: 0,
      wins: 0,
      losses: 0,
      history: [],
      missionResetDate: getTodayUtcKey(),
      dailyMissions: createDailyMissions(),
      unlockedAchievements: [],
      pinnedAchievements: [],

      hydrateFromServer: (user) => set(mapServerUser(user)),

      initSession: async () => {
        const { authToken, username } = get();
        try {
          if (authToken) {
            try {
              const { user } = await arenaApi.getMe(authToken);
              set(mapServerUser(user));
              return;
            } catch {
              // Stored token expired or server restarted with fresh DB; mint new guest
            }
          }

          const { token, user } = await arenaApi.createGuest(username);
          set({ authToken: token, ...mapServerUser(user) });
        } catch {
          // Server is offline — continue smoothly in local mode
          set({ serverConnected: false });
        }
      },

      registerAccount: async ({ username, email, password }) => {
        const { authToken } = get();
        const { token, user } = await arenaApi.register(
          { username, email, password },
          authToken,
        );
        set({ authToken: token, ...mapServerUser(user) });
      },

      loginAccount: async ({ email, password }) => {
        const { token, user } = await arenaApi.login({ email, password });
        set({ authToken: token, ...mapServerUser(user) });
      },

      logoutAccount: async () => {
        set({ authToken: null, email: null, isGuest: true });
        try {
          const { token, user } = await arenaApi.createGuest();
          set({ authToken: token, ...mapServerUser(user) });
        } catch {
          set({
            userId: null,
            username: randomGuestName(),
            totalXp: 320,
            glickoRating: 1500,
            glickoRd: 350,
            gamesPlayed: 0,
            totalLines: 0,
            totalPiecesPlaced: 0,
            bestClassicScore: 0,
            bestSprintMs: null,
            bestUltraScore: 0,
            wins: 0,
            losses: 0,
            history: [],
            missionResetDate: getTodayUtcKey(),
            dailyMissions: createDailyMissions(),
            unlockedAchievements: [],
            pinnedAchievements: [],
            serverConnected: false,
          });
        }
      },

      setUsername: async (name) => {
        const cleaned = name.trim().slice(0, 18);
        if (!cleaned) return 'Username cannot be empty.';

        const { authToken, serverConnected } = get();
        if (authToken && serverConnected) {
          try {
            const { user } = await arenaApi.updateUsername(cleaned, authToken);
            set(mapServerUser(user));
            return null;
          } catch (err) {
            return err instanceof Error ? err.message : 'Could not update username.';
          }
        }

        set({ username: cleaned });
        return null;
      },

      ensureDailyMissionsFresh: () => {
        const today = getTodayUtcKey();
        if (get().missionResetDate !== today) {
          set({
            missionResetDate: today,
            dailyMissions: createDailyMissions(),
          });
        }
      },

      claimMission: async (missionId) => {
        const state = get();
        if (state.authToken && state.serverConnected) {
          try {
            const { xpEarned, user } = await arenaApi.claimMission(
              missionId,
              state.authToken,
            );
            set(mapServerUser(user));
            return xpEarned;
          } catch {
            // Fall through to local check if offline or unverified local progress
          }
        }

        const target = state.dailyMissions.find((m) => m.id === missionId);
        if (!target || target.claimed || target.progress < target.target) {
          return 0;
        }

        const nextTotalXp = state.totalXp + target.xpReward;
        const nextUnlocked = evaluateAchievements({
          ...state,
          totalXp: nextTotalXp,
        });

        set({
          totalXp: nextTotalXp,
          dailyMissions: state.dailyMissions.map((m) =>
            m.id === missionId ? { ...m, claimed: true } : m,
          ),
          unlockedAchievements: nextUnlocked,
        });

        return target.xpReward;
      },

      togglePinAchievement: async (achievementId) => {
        const state = get();
        if (state.authToken && state.serverConnected) {
          try {
            const { user } = await arenaApi.togglePinAchievement(
              achievementId,
              state.authToken,
            );
            set(mapServerUser(user));
            return;
          } catch {
            // Fallback to local toggle
          }
        }

        if (!state.unlockedAchievements.includes(achievementId)) return;
        const exists = state.pinnedAchievements.includes(achievementId);
        if (exists) {
          set({
            pinnedAchievements: state.pinnedAchievements.filter(
              (id) => id !== achievementId,
            ),
          });
        } else if (state.pinnedAchievements.length >= 3) {
          set({
            pinnedAchievements: [
              ...state.pinnedAchievements.slice(1),
              achievementId,
            ],
          });
        } else {
          set({
            pinnedAchievements: [...state.pinnedAchievements, achievementId],
          });
        }
      },

      recordSinglePlayerRun: (run) => {
        const today = getTodayUtcKey();
        const estimatedPieces =
          run.piecesPlaced ??
          Math.max(1, Math.round(run.pps * (run.durationMs / 1000)));

        const baseXp = Math.max(
          25,
          Math.round(run.lines * 12 + run.score / 200 + (run.won ? 100 : 0)),
        );

        set((state) => {
          const activeMissions =
            state.missionResetDate === today
              ? state.dailyMissions
              : createDailyMissions();

          const updatedMissions = activeMissions.map((m) => {
            if (m.claimed) return m;
            let delta = 0;
            if (m.type === 'lines') delta = run.lines;
            else if (m.type === 'score') delta = run.score;
            else if (m.type === 'pieces') delta = estimatedPieces;

            return {
              ...m,
              progress: Math.min(m.target, m.progress + delta),
            };
          });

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

          const nextState = {
            totalXp: state.totalXp + baseXp,
            gamesPlayed: state.gamesPlayed + 1,
            totalLines: state.totalLines + run.lines,
            totalPiecesPlaced: state.totalPiecesPlaced + estimatedPieces,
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
            losses:
              run.mode === 'ai_versus' && !run.won ? state.losses + 1 : state.losses,
            history: [entry, ...state.history].slice(0, 30),
            missionResetDate: today,
            dailyMissions: updatedMissions,
            unlockedAchievements: state.unlockedAchievements,
          };

          return {
            ...nextState,
            unlockedAchievements: evaluateAchievements(nextState),
          };
        });

        return baseXp;
      },
    }),
    {
      name: 'tetris-arena-profile-v1',
      merge: (persistedState, currentState) => {
        const persisted = (persistedState as Partial<ProfileState> | undefined) ?? {};
        return {
          ...currentState,
          ...persisted,
          dailyMissions: persisted.dailyMissions ?? currentState.dailyMissions,
          missionResetDate:
            persisted.missionResetDate ?? currentState.missionResetDate,
          unlockedAchievements:
            persisted.unlockedAchievements ?? currentState.unlockedAchievements,
          pinnedAchievements:
            persisted.pinnedAchievements ?? currentState.pinnedAchievements,
          totalPiecesPlaced:
            persisted.totalPiecesPlaced ?? currentState.totalPiecesPlaced,
        };
      },
    },
  ),
);

export function useProfileSummary() {
  const { username, totalXp, glickoRating, glickoRd, isGuest, serverConnected } =
    useProfileStore();
  const levelInfo = getProfileLevelFromXp(totalXp);
  const tier = getRankTier(glickoRating);
  return {
    username,
    totalXp,
    glickoRating,
    glickoRd,
    isGuest,
    serverConnected,
    levelInfo,
    tier,
  };
}