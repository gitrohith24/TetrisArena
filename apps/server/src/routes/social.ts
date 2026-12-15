import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { getRankTier } from '@tetris-arena/engine';
import { getAuthFromRequest } from '../auth/crypto.js';
import { db, evaluateUserAchievements, toPublicProfile } from '../db/store.js';
import type {
  StoredTournament,
  StoredUser,
  TournamentMatch,
  TournamentParticipant,
} from '../db/store.js';

const BOT_POOL: TournamentParticipant[] = [
  { userId: 'bot-neon', username: 'NeonPulse [AI]', rating: 1580, isBot: true },
  { userId: 'bot-cipher', username: 'CipherStack [AI]', rating: 1510, isBot: true },
  { userId: 'bot-vortex', username: 'VortexT [AI]', rating: 1640, isBot: true },
  { userId: 'bot-prism', username: 'PrismDrop [AI]', rating: 1475, isBot: true },
  { userId: 'bot-zero', username: 'ZeroDelay [AI]', rating: 1720, isBot: true },
  { userId: 'bot-nova', username: 'NovaSpin [AI]', rating: 1545, isBot: true },
  { userId: 'bot-kilo', username: 'KiloClear [AI]', rating: 1490, isBot: true },
];

function serializeFriend(user: StoredUser) {
  return {
    id: user.id,
    username: user.username,
    glickoRating: user.glickoRating,
    tier: getRankTier(user.glickoRating),
    wins: user.wins,
    losses: user.losses,
    gamesPlayed: user.gamesPlayed,
  };
}

function buildSingleEliminationBracket(
  participants: TournamentParticipant[],
  bracketSize: 4 | 8,
): TournamentMatch[][] {
  const seeded = [...participants].sort((a, b) => b.rating - a.rating);
  const totalRounds = bracketSize === 8 ? 3 : 2;
  const rounds: TournamentMatch[][] = [];

  const roundOne: TournamentMatch[] = [];
  for (let i = 0; i < bracketSize / 2; i++) {
    const playerA = seeded[i] ?? null;
    const playerB = seeded[bracketSize - 1 - i] ?? null;
    roundOne.push({
      id: `r0-m${i}`,
      roundIndex: 0,
      matchIndex: i,
      playerA,
      playerB,
      winnerId: null,
      scoreA: null,
      scoreB: null,
      status: playerA && playerB ? 'ready' : 'pending',
    });
  }
  rounds.push(roundOne);

  for (let r = 1; r < totalRounds; r++) {
    const matchCount = bracketSize / Math.pow(2, r + 1);
    const nextRound: TournamentMatch[] = [];
    for (let m = 0; m < matchCount; m++) {
      nextRound.push({
        id: `r${r}-m${m}`,
        roundIndex: r,
        matchIndex: m,
        playerA: null,
        playerB: null,
        winnerId: null,
        scoreA: null,
        scoreB: null,
        status: 'pending',
      });
    }
    rounds.push(nextRound);
  }

  return rounds;
}

function advanceWinner(
  tournament: StoredTournament,
  match: TournamentMatch,
  winner: TournamentParticipant,
): void {
  const nextRound = tournament.rounds[match.roundIndex + 1];
  if (!nextRound) {
    tournament.status = 'completed';
    tournament.champion = winner;

    if (!winner.isBot) {
      const champUser = db.findUserById(winner.userId);
      if (champUser) {
        champUser.totalXp += 250;
        champUser.wins += 1;
        champUser.unlockedAchievements = evaluateUserAchievements(champUser);
      }
    }
    return;
  }

  const targetMatch = nextRound[Math.floor(match.matchIndex / 2)];
  if (!targetMatch) return;

  if (match.matchIndex % 2 === 0) {
    targetMatch.playerA = winner;
  } else {
    targetMatch.playerB = winner;
  }

  if (targetMatch.playerA && targetMatch.playerB && targetMatch.status === 'pending') {
    targetMatch.status = 'ready';
  }
}

function ensureStarterTournament(): void {
  if (db.getTournaments().length > 0) return;
  db.addTournament({
    id: randomUUID(),
    name: 'Neon Open Cup #1',
    format: '4-player',
    status: 'open',
    createdBy: 'Arena Host',
    createdAt: new Date().toISOString(),
    participants: [BOT_POOL[0]!, BOT_POOL[1]!],
    rounds: [],
    champion: null,
  });
}

export async function registerSocialRoutes(app: FastifyInstance): Promise<void> {
  // -------------------------------------------------------------------------
  // FRIENDS API
  // -------------------------------------------------------------------------
  app.get('/api/friends', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const me = db.findUserById(auth.sub);
    if (!me) return reply.code(404).send({ error: 'User not found' });

    const friendIdSet = new Set(me.friends);
    const friends = me.friends
      .map((fid) => db.findUserById(fid))
      .filter((u): u is StoredUser => Boolean(u))
      .map(serializeFriend);

    const directory = db
      .getUsers()
      .filter((u) => u.id !== me.id && !friendIdSet.has(u.id))
      .slice(0, 12)
      .map(serializeFriend);

    return reply.send({ friends, directory });
  });

  app.post<{ Body: { username?: string } }>('/api/friends/add', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const me = db.findUserById(auth.sub);
    if (!me) return reply.code(404).send({ error: 'User not found' });

    const targetName = req.body?.username?.trim() ?? '';
    if (!targetName) {
      return reply.code(400).send({ error: 'Enter a username to add.' });
    }

    const target = db.findUserByUsername(targetName);
    if (!target) {
      return reply.code(404).send({ error: `Player "${targetName}" not found.` });
    }
    if (target.id === me.id) {
      return reply.code(400).send({ error: 'You cannot add yourself as a friend.' });
    }

    if (!me.friends.includes(target.id)) {
      me.friends.push(target.id);
    }
    if (!target.friends.includes(me.id)) {
      target.friends.push(me.id);
    }
    db.save();

    return reply.send({ ok: true, added: serializeFriend(target) });
  });

  app.post<{ Body: { friendId?: string } }>('/api/friends/remove', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const me = db.findUserById(auth.sub);
    if (!me) return reply.code(404).send({ error: 'User not found' });

    const friendId = req.body?.friendId ?? '';
    me.friends = me.friends.filter((id) => id !== friendId);

    const target = db.findUserById(friendId);
    if (target) {
      target.friends = target.friends.filter((id) => id !== me.id);
    }
    db.save();

    return reply.send({ ok: true });
  });

  // -------------------------------------------------------------------------
  // AUTOMATED TOURNAMENT BRACKETS API
  // -------------------------------------------------------------------------
  app.get('/api/tournaments', async () => {
    ensureStarterTournament();
    return { tournaments: db.getTournaments() };
  });

  app.post<{ Body: { name?: string; format?: '4-player' | '8-player' } }>(
    '/api/tournaments',
    async (req, reply) => {
      const auth = getAuthFromRequest(req);
      if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

      const user = db.findUserById(auth.sub);
      if (!user) return reply.code(404).send({ error: 'User not found' });

      const format = req.body?.format === '8-player' ? '8-player' : '4-player';
      const cleanName =
        req.body?.name?.trim().slice(0, 40) ||
        `${user.username}'s ${format === '8-player' ? '8P' : '4P'} Cup`;

      const tournament: StoredTournament = {
        id: randomUUID(),
        name: cleanName,
        format,
        status: 'open',
        createdBy: user.username,
        createdAt: new Date().toISOString(),
        participants: [
          {
            userId: user.id,
            username: user.username,
            rating: user.glickoRating,
          },
        ],
        rounds: [],
        champion: null,
      };

      db.addTournament(tournament);
      return reply.code(201).send({ tournament });
    },
  );

  app.post<{ Params: { id: string } }>('/api/tournaments/:id/join', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const user = db.findUserById(auth.sub);
    if (!user) return reply.code(404).send({ error: 'User not found' });

    const tournament = db.findTournamentById(req.params.id);
    if (!tournament) return reply.code(404).send({ error: 'Tournament not found.' });
    if (tournament.status !== 'open') {
      return reply.code(400).send({ error: 'Tournament has already started.' });
    }

    const cap = tournament.format === '8-player' ? 8 : 4;
    if (tournament.participants.some((p) => p.userId === user.id)) {
      return reply.send({ tournament });
    }
    if (tournament.participants.length >= cap) {
      return reply.code(400).send({ error: 'Tournament bracket is full.' });
    }

    tournament.participants.push({
      userId: user.id,
      username: user.username,
      rating: user.glickoRating,
    });
    db.save();

    return reply.send({ tournament });
  });

  app.post<{ Params: { id: string } }>('/api/tournaments/:id/start', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const tournament = db.findTournamentById(req.params.id);
    if (!tournament) return reply.code(404).send({ error: 'Tournament not found.' });
    if (tournament.status !== 'open') {
      return reply.code(400).send({ error: 'Tournament already started.' });
    }

    const cap: 4 | 8 = tournament.format === '8-player' ? 8 : 4;
    const existingIds = new Set(tournament.participants.map((p) => p.userId));
    let botIdx = 0;

    while (tournament.participants.length < cap) {
      const candidate = BOT_POOL[botIdx % BOT_POOL.length]!;
      const botId = existingIds.has(candidate.userId)
        ? `${candidate.userId}-${botIdx}`
        : candidate.userId;
      tournament.participants.push({
        ...candidate,
        userId: botId,
      });
      existingIds.add(botId);
      botIdx++;
    }

    tournament.rounds = buildSingleEliminationBracket(tournament.participants, cap);
    tournament.status = 'active';
    db.save();

    return reply.send({ tournament });
  });

  app.post<{
    Params: { id: string; matchId: string };
    Body: { winnerId?: string; scoreA?: number; scoreB?: number };
  }>('/api/tournaments/:id/matches/:matchId/report', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const tournament = db.findTournamentById(req.params.id);
    if (!tournament) return reply.code(404).send({ error: 'Tournament not found.' });

    let targetMatch: TournamentMatch | undefined;
    for (const round of tournament.rounds) {
      const found = round.find((m) => m.id === req.params.matchId);
      if (found) {
        targetMatch = found;
        break;
      }
    }

    if (!targetMatch || !targetMatch.playerA || !targetMatch.playerB) {
      return reply.code(400).send({ error: 'Match is not ready yet.' });
    }
    if (targetMatch.status === 'completed') {
      return reply.send({ tournament });
    }

    let winner: TournamentParticipant;
    if (req.body?.winnerId === targetMatch.playerA.userId) {
      winner = targetMatch.playerA;
    } else if (req.body?.winnerId === targetMatch.playerB.userId) {
      winner = targetMatch.playerB;
    } else {
      // Auto-simulate rating-weighted result for Bot vs Bot matches
      const aChance =
        1 /
        (1 + Math.pow(10, (targetMatch.playerB.rating - targetMatch.playerA.rating) / 400));
      winner = Math.random() < aChance ? targetMatch.playerA : targetMatch.playerB;
    }

    targetMatch.winnerId = winner.userId;
    targetMatch.scoreA =
      typeof req.body?.scoreA === 'number'
        ? req.body.scoreA
        : winner.userId === targetMatch.playerA.userId
          ? 2
          : 0;
    targetMatch.scoreB =
      typeof req.body?.scoreB === 'number'
        ? req.body.scoreB
        : winner.userId === targetMatch.playerB.userId
          ? 2
          : 0;
    targetMatch.status = 'completed';

    advanceWinner(tournament, targetMatch, winner);
    db.save();

    const caller = db.findUserById(auth.sub);
    return reply.send({
      tournament,
      user: caller ? toPublicProfile(caller) : undefined,
    });
  });
}