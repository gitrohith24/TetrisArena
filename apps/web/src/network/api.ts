import type { GameMode, ReplayPayload, VerifiedRunResult } from '@tetris-arena/engine';

export const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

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
  verified?: boolean;
  playedAt: string;
}

export interface ServerUserProfile {
  id: string;
  username: string;
  isGuest: boolean;
  email: string | null;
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
  missionResetDate: string;
  dailyMissions: ServerDailyMission[];
  unlockedAchievements: string[];
  pinnedAchievements: string[];
  history: ServerHistoryItem[];
  settingsJson: Record<string, unknown> | null;
}

export interface AuthResponse {
  token: string;
  user: ServerUserProfile;
  upgradedFromGuest?: boolean;
}

export interface SubmitRunResponse {
  verified: boolean;
  runId?: string;
  xpEarned?: number;
  verifiedStats?: VerifiedRunResult;
  user?: ServerUserProfile;
  error?: string;
}

export interface StoredReplayRun {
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

export interface LeaderboardEntry {
  rank: number;
  runId: string;
  userId: string;
  username: string;
  mode: GameMode;
  score: number;
  lines: number;
  durationMs: number;
  pps: number;
  createdAt: string;
}

export interface FriendSummary {
  id: string;
  username: string;
  glickoRating: number;
  tier: { name: string; color: string; minRating: number };
  wins: number;
  losses: number;
  gamesPlayed: number;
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

export interface TournamentData {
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

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH';
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const arenaApi = {
  createGuest(username?: string) {
    return request<AuthResponse>('/api/auth/guest', {
      method: 'POST',
      body: { username },
    });
  },

  register(
    body: { username: string; email: string; password: string },
    token?: string | null,
  ) {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      token,
      body,
    });
  },

  login(body: { email: string; password: string }) {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body,
    });
  },

  getMe(token: string) {
    return request<{ user: ServerUserProfile }>('/api/auth/me', {
      method: 'GET',
      token,
    });
  },

  updateUsername(username: string, token: string) {
    return request<{ user: ServerUserProfile }>('/api/profile/username', {
      method: 'PATCH',
      token,
      body: { username },
    });
  },

  claimMission(missionId: string, token: string) {
    return request<{ xpEarned: number; user: ServerUserProfile }>(
      `/api/missions/${encodeURIComponent(missionId)}/claim`,
      { method: 'POST', token },
    );
  },

  togglePinAchievement(achievementId: string, token: string) {
    return request<{ user: ServerUserProfile }>(
      `/api/achievements/${encodeURIComponent(achievementId)}/pin`,
      { method: 'POST', token },
    );
  },

  submitVerifiedRun(
    payload: {
      replay: ReplayPayload;
      claimedScore: number;
      won: boolean;
    },
    token: string,
  ) {
    return request<SubmitRunResponse>('/api/runs', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  getReplay(runId: string) {
    return request<{ run: StoredReplayRun }>(
      `/api/runs/${encodeURIComponent(runId)}`,
      { method: 'GET' },
    );
  },

  getLeaderboard(mode: GameMode, limit = 25) {
    return request<{ mode: GameMode; entries: LeaderboardEntry[] }>(
      `/api/leaderboards/${encodeURIComponent(mode)}?limit=${limit}`,
      { method: 'GET' },
    );
  },

  getFriends(token: string) {
    return request<{ friends: FriendSummary[]; directory: FriendSummary[] }>(
      '/api/friends',
      { method: 'GET', token },
    );
  },

  addFriend(username: string, token: string) {
    return request<{ ok: boolean; added: FriendSummary }>('/api/friends/add', {
      method: 'POST',
      token,
      body: { username },
    });
  },

  removeFriend(friendId: string, token: string) {
    return request<{ ok: boolean }>('/api/friends/remove', {
      method: 'POST',
      token,
      body: { friendId },
    });
  },

  getTournaments() {
    return request<{ tournaments: TournamentData[] }>('/api/tournaments', {
      method: 'GET',
    });
  },

  createTournament(
    body: { name: string; format: '4-player' | '8-player' },
    token: string,
  ) {
    return request<{ tournament: TournamentData }>('/api/tournaments', {
      method: 'POST',
      token,
      body,
    });
  },

  joinTournament(id: string, token: string) {
    return request<{ tournament: TournamentData }>(
      `/api/tournaments/${encodeURIComponent(id)}/join`,
      { method: 'POST', token },
    );
  },

  startTournament(id: string, token: string) {
    return request<{ tournament: TournamentData }>(
      `/api/tournaments/${encodeURIComponent(id)}/start`,
      { method: 'POST', token },
    );
  },

  reportTournamentMatch(
    tournamentId: string,
    matchId: string,
    body: { winnerId?: string; scoreA?: number; scoreB?: number },
    token: string,
  ) {
    return request<{ tournament: TournamentData; user?: ServerUserProfile }>(
      `/api/tournaments/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/report`,
      { method: 'POST', token, body },
    );
  },
};