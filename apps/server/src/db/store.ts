import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getProfileLevelFromXp, getRankTier } from '@tetris-arena/engine';
import type { GameMode, ReplayPayload } from '@tetris-arena/engine';

export interface ServerDailyMission {
  id: string;
  title: string;
  description: string;
  type: 'lines' | 'score' | 'pieces';
  target: number;
  progress: number;
  xpReward: number;
  claimed: boolean;
}

export interface ServerHistoryItem {
  id: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  xpEarned: number;
  verified: boolean;
  playedAt: string;
}

export interface StoredUser {
  id: string;
  username: string;
  isGuest: boolean;
  email: string | null;
  passwordHash: string | null;
  totalXp: number;
  glickoRating: number;
  glickoRd: number;
  glickoVol: number;
  gamesPlayed: number;
  totalLines: number;
  totalPiecesPlaced: number;
  bestClassicScore: number;
  bestSprintMs: number | null;
  bestUltraScore: number;
  wins: number;
  losses: number;
  missionResetDate: string;
  dailyMissions: ServerDailyMission[];
  unlockedAchievements: string[];
  pinnedAchievements: string[];
  friends: string[];
  history: ServerHistoryItem[];
  settingsJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface StoredVerifiedRun {
  id: string;
  userId: string;
  username: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  replay: ReplayPayload;
  createdAt: string;
}

export interface TournamentParticipant {
  userId: string;
  username: string;
  rating: number;
  isBot?: boolean;
}

export interface TournamentMatch {
  id: string;
  roundIndex: number;
  matchIndex: number;
  playerA: TournamentParticipant | null;
  playerB: TournamentParticipant | null;
  winnerId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  status: 'pending' | 'ready' | 'completed';
}

export interface StoredTournament {
  id: string;
  name: string;
  format: '4-player' | '8-player';
  status: 'open' | 'active' | 'completed';
  createdBy: string;
  createdAt: string;
  participants: TournamentParticipant[];
  rounds: TournamentMatch[][];
  champion: TournamentParticipant | null;
}

interface DatabaseFile {
  users: StoredUser[];
  runs: StoredVerifiedRun[];
  tournaments: StoredTournament[];
}

export interface PublicUserProfile {
  id: string;
  username: string;
  isGuest: boolean;
  email: string | null;
  totalXp: number;
  levelInfo: ReturnType<typeof getProfileLevelFromXp>;
  tier: ReturnType<typeof getRankTier>;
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
  missionResetDate: string;
  dailyMissions: ServerDailyMission[];
  unlockedAchievements: string[];
  pinnedAchievements: string[];
  history: ServerHistoryItem[];
  settingsJson: Record<string, unknown> | null;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(__dirname, '../../data/arena-db.json');

export function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createDefaultDailyMissions(): ServerDailyMission[] {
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

export function evaluateUserAchievements(user: StoredUser): string[] {
  const unlocked = new Set(user.unlockedAchievements);

  if (user.gamesPlayed >= 1) unlocked.add('first_match');
  if (user.totalLines >= 50) unlocked.add('line_hunter_50');
  if (user.bestClassicScore >= 5000 || user.bestUltraScore >= 5000) {
    unlocked.add('score_5k');
  }
  if (user.bestSprintMs !== null && user.bestSprintMs <= 90_000) {
    unlocked.add('speed_demon');
  }
  if (user.wins >= 1) unlocked.add('bot_slayer');
  if (getProfileLevelFromXp(user.totalXp).level >= 5) {
    unlocked.add('level_5');
  }

  return Array.from(unlocked);
}

export function toPublicProfile(user: StoredUser): PublicUserProfile {
  return {
    id: user.id,
    username: user.username,
    isGuest: user.isGuest,
    email: user.email,
    totalXp: user.totalXp,
    levelInfo: getProfileLevelFromXp(user.totalXp),
    tier: getRankTier(user.glickoRating),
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
    settingsJson: user.settingsJson,
  };
}

class ArenaDatabase {
  private data: DatabaseFile;

  constructor() {
    this.data = this.load();
  }

  private load(): DatabaseFile {
    try {
      if (existsSync(DB_PATH)) {
        const raw = readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<DatabaseFile>;
        const users = Array.isArray(parsed.users)
          ? parsed.users.map((u) => ({
              ...u,
              friends: Array.isArray(u.friends) ? u.friends : [],
            }))
          : [];
        return {
          users,
          runs: Array.isArray(parsed.runs) ? parsed.runs : [],
          tournaments: Array.isArray(parsed.tournaments) ? parsed.tournaments : [],
        };
      }
    } catch {
      // Start fresh if file is unreadable
    }
    return { users: [], runs: [], tournaments: [] };
  }

  save(): void {
    const dir = dirname(DB_PATH);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${DB_PATH}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    renameSync(tmpPath, DB_PATH);
  }

  findUserById(id: string): StoredUser | undefined {
    const user = this.data.users.find((u) => u.id === id);
    if (user) this.ensureMissionsFresh(user);
    return user;
  }

  findUserByUsername(username: string): StoredUser | undefined {
    const lower = username.trim().toLowerCase();
    const user = this.data.users.find((u) => u.username.toLowerCase() === lower);
    if (user) this.ensureMissionsFresh(user);
    return user;
  }

  findUserByEmail(email: string): StoredUser | undefined {
    const lower = email.trim().toLowerCase();
    const user = this.data.users.find((u) => u.email?.toLowerCase() === lower);
    if (user) this.ensureMissionsFresh(user);
    return user;
  }

  isUsernameTaken(username: string, excludeUserId?: string): boolean {
    const lower = username.trim().toLowerCase();
    return this.data.users.some(
      (u) => u.id !== excludeUserId && u.username.toLowerCase() === lower,
    );
  }

  ensureMissionsFresh(user: StoredUser): void {
    const today = getTodayUtcKey();
    if (user.missionResetDate !== today) {
      user.missionResetDate = today;
      user.dailyMissions = createDefaultDailyMissions();
      this.save();
    }
  }

  createGuestUser(preferredName?: string): StoredUser {
    let username =
      preferredName?.trim().slice(0, 18) ||
      `Player${Math.floor(1000 + Math.random() * 9000)}`;

    while (this.isUsernameTaken(username)) {
      username = `Player${Math.floor(1000 + Math.random() * 9000)}`;
    }

    const user: StoredUser = {
      id: randomUUID(),
      username,
      isGuest: true,
      email: null,
      passwordHash: null,
      totalXp: 320,
      glickoRating: 1500,
      glickoRd: 350,
      glickoVol: 0.06,
      gamesPlayed: 0,
      totalLines: 0,
      totalPiecesPlaced: 0,
      bestClassicScore: 0,
      bestSprintMs: null,
      bestUltraScore: 0,
      wins: 0,
      losses: 0,
      missionResetDate: getTodayUtcKey(),
      dailyMissions: createDefaultDailyMissions(),
      unlockedAchievements: [],
      pinnedAchievements: [],
      friends: [],
      history: [],
      settingsJson: null,
      createdAt: new Date().toISOString(),
    };

    this.data.users.push(user);
    this.save();
    return user;
  }

  createRegisteredUser(params: {
    username: string;
    email: string;
    passwordHash: string;
  }): StoredUser {
    const user = this.createGuestUser(params.username);
    user.username = params.username;
    user.email = params.email.toLowerCase();
    user.passwordHash = params.passwordHash;
    user.isGuest = false;
    this.save();
    return user;
  }

  addVerifiedRun(run: StoredVerifiedRun): void {
    this.data.runs.push(run);
    this.save();
  }

  getRuns(): StoredVerifiedRun[] {
    return this.data.runs;
  }

  getUsers(): StoredUser[] {
    return this.data.users;
  }

  getTournaments(): StoredTournament[] {
    return this.data.tournaments;
  }

  findTournamentById(id: string): StoredTournament | undefined {
    return this.data.tournaments.find((t) => t.id === id);
  }

  addTournament(tournament: StoredTournament): void {
    this.data.tournaments.unshift(tournament);
    this.data.tournaments = this.data.tournaments.slice(0, 25);
    this.save();
  }
}

export const db = new ArenaDatabase();