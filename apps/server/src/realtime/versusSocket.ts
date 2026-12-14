import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Board } from '@tetris-arena/engine';
import { verifyAuthToken } from '../auth/crypto.js';
import { db, evaluateUserAchievements, toPublicProfile } from '../db/store.js';
import type { StoredUser } from '../db/store.js';

type MatchMode = 'ranked' | 'casual' | 'private';

interface RoomPlayer {
  socketId: string;
  userId: string;
  username: string;
  rating: number;
  rd: number;
  ready: boolean;
  alive: boolean;
  score: number;
  lines: number;
  board?: Board;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface VersusRoom {
  code: string;
  mode: MatchMode;
  hostUserId: string;
  status: 'waiting' | 'playing' | 'finished';
  seed: number;
  players: Map<string, RoomPlayer>;
  spectators: Set<string>;
}

interface QueueEntry {
  socketId: string;
  userId: string;
  username: string;
  rating: number;
  rd: number;
  mode: 'ranked' | 'casual';
  joinedAt: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 15_000;
const GLICKO2_SCALE = 173.7178;

function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? 'A';
  }
  return code;
}

function computeGlicko2Update(
  player: { rating: number; rd: number; vol: number },
  opponent: { rating: number; rd: number },
  outcome: 1 | 0,
): { rating: number; rd: number; vol: number; delta: number } {
  const mu = (player.rating - 1500) / GLICKO2_SCALE;
  const phi = player.rd / GLICKO2_SCALE;
  const muOpp = (opponent.rating - 1500) / GLICKO2_SCALE;
  const phiOpp = opponent.rd / GLICKO2_SCALE;

  const g = 1 / Math.sqrt(1 + (3 * phiOpp * phiOpp) / (Math.PI * Math.PI));
  const expected = 1 / (1 + Math.exp(-g * (mu - muOpp)));
  const v = 1 / (g * g * expected * (1 - expected));
  const deltaTerm = v * g * (outcome - expected);

  const tau = 0.5;
  const a = Math.log(player.vol * player.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const num1 = ex * (deltaTerm * deltaTerm - phi * phi - v - ex);
    const den1 = 2 * Math.pow(phi * phi + v + ex, 2);
    return num1 / den1 - (x - a) / (tau * tau);
  };

  let A = a;
  let B =
    deltaTerm * deltaTerm > phi * phi + v
      ? Math.log(deltaTerm * deltaTerm - phi * phi - v)
      : a - tau;

  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 25 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }

  const nextVol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + nextVol * nextVol);
  const nextPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const nextMu = mu + nextPhi * nextPhi * g * (outcome - expected);

  const nextRating = Math.max(100, Math.round(nextMu * GLICKO2_SCALE + 1500));
  const nextRd = Math.max(35, Math.min(350, Math.round(nextPhi * GLICKO2_SCALE)));

  return {
    rating: nextRating,
    rd: nextRd,
    vol: nextVol,
    delta: nextRating - player.rating,
  };
}

export function attachVersusSocket(
  httpServer: HttpServer,
  corsOrigin: string,
): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin === '*' ? true : [corsOrigin, 'http://localhost:5173'],
      credentials: true,
    },
  });

  const rooms = new Map<string, VersusRoom>();
  const queues: Record<'ranked' | 'casual', Map<string, QueueEntry>> = {
    ranked: new Map(),
    casual: new Map(),
  };

  const serializeRoom = (room: VersusRoom) => ({
    code: room.code,
    mode: room.mode,
    hostUserId: room.hostUserId,
    status: room.status,
    seed: room.seed,
    spectatorCount: room.spectators.size,
    players: Array.from(room.players.values()).map((p) => ({
      userId: p.userId,
      username: p.username,
      rating: p.rating,
      ready: p.ready,
      alive: p.alive,
      score: p.score,
      lines: p.lines,
    })),
  });

  const findRoomByUser = (userId: string): VersusRoom | undefined => {
    for (const room of rooms.values()) {
      if (room.players.has(userId)) return room;
    }
    return undefined;
  };

  const removeFromQueues = (userId: string) => {
    queues.ranked.delete(userId);
    queues.casual.delete(userId);
  };

  const launchRoomMatch = (room: VersusRoom) => {
    room.status = 'playing';
    room.seed = Math.floor(Math.random() * 2_000_000_000);
    for (const p of room.players.values()) {
      p.alive = true;
      p.score = 0;
      p.lines = 0;
    }
    io.to(room.code).emit('room:state', serializeRoom(room));
    io.to(room.code).emit('match:start', {
      code: room.code,
      mode: room.mode,
      seed: room.seed,
      players: Array.from(room.players.values()).map((p) => ({
        userId: p.userId,
        username: p.username,
        rating: p.rating,
      })),
    });
  };

  const concludeMatch = (
    room: VersusRoom,
    winnerUserId: string | null,
    loserUserId: string | null,
    reason?: string,
  ) => {
    if (room.status === 'finished') return;
    room.status = 'finished';

    const ratingChanges: Record<
      string,
      { oldRating: number; newRating: number; delta: number; xpEarned: number }
    > = {};

    const pList = Array.from(room.players.values());
    const winnerPlayer = pList.find((p) => p.userId === winnerUserId);
    const loserPlayer = pList.find((p) => p.userId === loserUserId);

    const winnerUser: StoredUser | undefined = winnerPlayer
      ? db.findUserById(winnerPlayer.userId)
      : undefined;
    const loserUser: StoredUser | undefined = loserPlayer
      ? db.findUserById(loserPlayer.userId)
      : undefined;

    if (winnerUser) {
      const xp = room.mode === 'ranked' ? 180 : 120;
      winnerUser.totalXp += xp;
      winnerUser.wins += 1;
      winnerUser.gamesPlayed += 1;
      winnerUser.unlockedAchievements = evaluateUserAchievements(winnerUser);

      if (room.mode === 'ranked') {
        const oldR = winnerUser.glickoRating;
        const updated = computeGlicko2Update(
          {
            rating: winnerUser.glickoRating,
            rd: winnerUser.glickoRd,
            vol: winnerUser.glickoVol,
          },
          {
            rating: loserPlayer?.rating ?? 1500,
            rd: loserPlayer?.rd ?? 350,
          },
          1,
        );
        winnerUser.glickoRating = updated.rating;
        winnerUser.glickoRd = updated.rd;
        winnerUser.glickoVol = updated.vol;
        if (winnerPlayer) winnerPlayer.rating = updated.rating;
        ratingChanges[winnerUser.id] = {
          oldRating: oldR,
          newRating: updated.rating,
          delta: updated.delta,
          xpEarned: xp,
        };
      } else {
        ratingChanges[winnerUser.id] = {
          oldRating: winnerUser.glickoRating,
          newRating: winnerUser.glickoRating,
          delta: 0,
          xpEarned: xp,
        };
      }
    }

    if (loserUser) {
      const xp = 45;
      loserUser.totalXp += xp;
      loserUser.losses += 1;
      loserUser.gamesPlayed += 1;

      if (room.mode === 'ranked') {
        const oldR = loserUser.glickoRating;
        const updated = computeGlicko2Update(
          {
            rating: loserUser.glickoRating,
            rd: loserUser.glickoRd,
            vol: loserUser.glickoVol,
          },
          {
            rating: winnerPlayer?.rating ?? 1500,
            rd: winnerPlayer?.rd ?? 350,
          },
          0,
        );
        loserUser.glickoRating = updated.rating;
        loserUser.glickoRd = updated.rd;
        loserUser.glickoVol = updated.vol;
        if (loserPlayer) loserPlayer.rating = updated.rating;
        ratingChanges[loserUser.id] = {
          oldRating: oldR,
          newRating: updated.rating,
          delta: updated.delta,
          xpEarned: xp,
        };
      } else {
        ratingChanges[loserUser.id] = {
          oldRating: loserUser.glickoRating,
          newRating: loserUser.glickoRating,
          delta: 0,
          xpEarned: xp,
        };
      }
    }

    if (winnerUser || loserUser) {
      db.save();
    }

    io.to(room.code).emit('room:state', serializeRoom(room));
    io.to(room.code).emit('match:over', {
      winnerUserId,
      loserUserId,
      mode: room.mode,
      reason,
      ratingChanges,
      updatedProfiles: {
        ...(winnerUser ? { [winnerUser.id]: toPublicProfile(winnerUser) } : {}),
        ...(loserUser ? { [loserUser.id]: toPublicProfile(loserUser) } : {}),
      },
    });
  };

  setInterval(() => {
    const now = Date.now();

    for (const mode of ['ranked', 'casual'] as const) {
      const entries = Array.from(queues[mode].values());
      if (entries.length < 2) continue;

      const matched = new Set<string>();
      for (let i = 0; i < entries.length; i++) {
        const a = entries[i];
        if (!a || matched.has(a.userId)) continue;

        for (let j = i + 1; j < entries.length; j++) {
          const b = entries[j];
          if (!b || matched.has(b.userId)) continue;

          if (mode === 'ranked') {
            const waitSec = Math.max(now - a.joinedAt, now - b.joinedAt) / 1000;
            const allowedDiff = 150 + waitSec * 35;
            if (Math.abs(a.rating - b.rating) > allowedDiff) continue;
          }

          matched.add(a.userId);
          matched.add(b.userId);
          queues[mode].delete(a.userId);
          queues[mode].delete(b.userId);

          let code = makeRoomCode();
          while (rooms.has(code)) code = makeRoomCode();

          const room: VersusRoom = {
            code,
            mode,
            hostUserId: a.userId,
            status: 'waiting',
            seed: Math.floor(Math.random() * 2_000_000_000),
            players: new Map(),
            spectators: new Set(),
          };

          room.players.set(a.userId, {
            socketId: a.socketId,
            userId: a.userId,
            username: a.username,
            rating: a.rating,
            rd: a.rd,
            ready: true,
            alive: true,
            score: 0,
            lines: 0,
          });
          room.players.set(b.userId, {
            socketId: b.socketId,
            userId: b.userId,
            username: b.username,
            rating: b.rating,
            rd: b.rd,
            ready: true,
            alive: true,
            score: 0,
            lines: 0,
          });

          rooms.set(code, room);
          const sockA = io.sockets.sockets.get(a.socketId);
          const sockB = io.sockets.sockets.get(b.socketId);
          sockA?.join(code);
          sockB?.join(code);

          launchRoomMatch(room);
          break;
        }
      }
    }
  }, 1500);

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    const payload = token ? verifyAuthToken(token) : null;
    const user = payload ? db.findUserById(payload.sub) : undefined;

    socket.data.userId = user?.id ?? `guest-${socket.id}`;
    socket.data.username =
      user?.username ??
      (typeof socket.handshake.auth?.username === 'string' &&
      socket.handshake.auth.username.trim()
        ? socket.handshake.auth.username.trim().slice(0, 18)
        : `Guest${socket.id.slice(0, 4)}`);
    socket.data.rating = user?.glickoRating ?? 1500;
    socket.data.rd = user?.glickoRd ?? 350;
    next();
  });

  io.on('connection', (socket) => {
    const userId: string = socket.data.userId;
    const username: string = socket.data.username;
    const rating: number = socket.data.rating;
    const rd: number = socket.data.rd;

    const activeRoom = findRoomByUser(userId);
    if (activeRoom) {
      const existing = activeRoom.players.get(userId);
      if (existing?.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      if (existing) existing.socketId = socket.id;
      socket.join(activeRoom.code);
      io.to(activeRoom.code).emit('room:state', serializeRoom(activeRoom));
    }

    socket.on(
      'queue:join',
      (mode: 'ranked' | 'casual', cb?: (res: { ok: boolean }) => void) => {
        const cleanMode = mode === 'ranked' ? 'ranked' : 'casual';
        removeFromQueues(userId);
        queues[cleanMode].set(userId, {
          socketId: socket.id,
          userId,
          username,
          rating,
          rd,
          mode: cleanMode,
          joinedAt: Date.now(),
        });
        cb?.({ ok: true });
      },
    );

    socket.on('queue:leave', () => {
      removeFromQueues(userId);
    });

    socket.on('room:create', (cb?: (res: unknown) => void) => {
      removeFromQueues(userId);
      const existingRoom = findRoomByUser(userId);
      if (existingRoom) existingRoom.players.delete(userId);

      let code = makeRoomCode();
      while (rooms.has(code)) code = makeRoomCode();

      const room: VersusRoom = {
        code,
        mode: 'private',
        hostUserId: userId,
        status: 'waiting',
        seed: Math.floor(Math.random() * 2_000_000_000),
        players: new Map(),
        spectators: new Set(),
      };

      room.players.set(userId, {
        socketId: socket.id,
        userId,
        username,
        rating,
        rd,
        ready: true,
        alive: true,
        score: 0,
        lines: 0,
      });

      rooms.set(code, room);
      socket.join(code);
      const state = serializeRoom(room);
      io.to(code).emit('room:state', state);
      cb?.({ ok: true, room: state });
    });

    socket.on(
      'room:join',
      (
        rawCode: string,
        cb?: (res: { ok: boolean; error?: string; room?: unknown; spectator?: boolean }) => void,
      ) => {
        removeFromQueues(userId);
        const code = (rawCode ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          cb?.({ ok: false, error: 'Room not found. Check the 6-character code.' });
          return;
        }

        if (room.players.size >= 2 && !room.players.has(userId)) {
          room.spectators.add(socket.id);
          socket.join(code);
          const state = serializeRoom(room);
          io.to(code).emit('room:state', state);
          cb?.({ ok: true, room: state, spectator: true });
          return;
        }

        const priorRoom = findRoomByUser(userId);
        if (priorRoom && priorRoom.code !== code) {
          priorRoom.players.delete(userId);
          socket.leave(priorRoom.code);
          io.to(priorRoom.code).emit('room:state', serializeRoom(priorRoom));
        }

        room.players.set(userId, {
          socketId: socket.id,
          userId,
          username,
          rating,
          rd,
          ready: true,
          alive: true,
          score: 0,
          lines: 0,
        });

        socket.join(code);
        const state = serializeRoom(room);
        io.to(code).emit('room:state', state);

        if (room.players.size === 2 && room.status === 'waiting') {
          launchRoomMatch(room);
        }

        cb?.({ ok: true, room: state });
      },
    );

    socket.on(
      'room:chat',
      (
        rawPayload: { text?: string; emote?: string },
        cb?: (res: { ok: boolean }) => void,
      ) => {
        const room = findRoomByUser(userId);
        if (!room) {
          cb?.({ ok: false });
          return;
        }

        const text =
          typeof rawPayload?.text === 'string'
            ? rawPayload.text.trim().slice(0, 120)
            : '';
        const emote =
          typeof rawPayload?.emote === 'string'
            ? rawPayload.emote.trim().slice(0, 24)
            : '';

        if (!text && !emote) {
          cb?.({ ok: false });
          return;
        }

        io.to(room.code).emit('room:chat', {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userId,
          username,
          text: text || undefined,
          emote: emote || undefined,
          sentAt: new Date().toISOString(),
        });

        cb?.({ ok: true });
      },
    );

    socket.on('room:rematch', () => {
      const room = findRoomByUser(userId);
      if (!room || room.players.size < 2 || room.status !== 'finished') return;
      launchRoomMatch(room);
    });

    socket.on('room:leave', () => {
      removeFromQueues(userId);
      const room = findRoomByUser(userId);
      if (!room) return;
      room.players.delete(userId);
      socket.leave(room.code);

      if (room.players.size === 0) {
        rooms.delete(room.code);
        return;
      }

      if (room.hostUserId === userId) {
        const nextHost = room.players.values().next().value;
        if (nextHost) room.hostUserId = nextHost.userId;
      }
      room.status = 'waiting';
      io.to(room.code).emit('room:state', serializeRoom(room));
    });

    socket.on(
      'match:progress',
      (payload: { board: Board; score: number; lines: number }) => {
        const room = findRoomByUser(userId);
        if (!room || room.status !== 'playing') return;
        const me = room.players.get(userId);
        if (!me) return;

        me.score = payload.score;
        me.lines = payload.lines;
        me.board = payload.board;

        socket.to(room.code).emit('opponent:progress', {
          userId,
          username: me.username,
          board: payload.board,
          score: payload.score,
          lines: payload.lines,
        });
      },
    );

    socket.on('match:attack', (payload: { lines: number }) => {
      const room = findRoomByUser(userId);
      if (!room || room.status !== 'playing') return;
      const lines = Math.max(1, Math.min(20, Math.floor(payload.lines)));
      const holeColumn = Math.floor(Math.random() * 10);

      socket.to(room.code).emit('match:garbage', {
        fromUserId: userId,
        lines,
        holeColumn,
      });
    });

    socket.on('match:topped_out', () => {
      const room = findRoomByUser(userId);
      if (!room || room.status !== 'playing') return;
      const me = room.players.get(userId);
      if (me) me.alive = false;

      const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
      if (alivePlayers.length <= 1) {
        const winner = alivePlayers[0] ?? null;
        concludeMatch(room, winner?.userId ?? null, userId);
      }
    });

    socket.on('disconnect', () => {
      removeFromQueues(userId);
      for (const r of rooms.values()) {
        if (r.spectators.delete(socket.id)) {
          io.to(r.code).emit('room:state', serializeRoom(r));
        }
      }

      const room = findRoomByUser(userId);
      if (!room) return;
      const me = room.players.get(userId);
      if (!me || me.socketId !== socket.id) return;

      me.disconnectTimer = setTimeout(() => {
        const currentRoom = findRoomByUser(userId);
        if (!currentRoom) return;
        currentRoom.players.delete(userId);

        if (currentRoom.players.size === 0) {
          rooms.delete(currentRoom.code);
          return;
        }

        if (currentRoom.status === 'playing') {
          const remaining = Array.from(currentRoom.players.values())[0];
          concludeMatch(
            currentRoom,
            remaining?.userId ?? null,
            userId,
            'disconnect',
          );
        }
        io.to(currentRoom.code).emit('room:state', serializeRoom(currentRoom));
      }, RECONNECT_GRACE_MS);
    });
  });

  return io;
}