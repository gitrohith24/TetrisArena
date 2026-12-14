import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Board } from '@tetris-arena/engine';
import { verifyAuthToken } from '../auth/crypto.js';
import { db } from '../db/store.js';

interface RoomPlayer {
  socketId: string;
  userId: string;
  username: string;
  rating: number;
  ready: boolean;
  alive: boolean;
  score: number;
  lines: number;
  board?: Board;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface VersusRoom {
  code: string;
  hostUserId: string;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  seed: number;
  players: Map<string, RoomPlayer>; // keyed by userId
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 15_000;

function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)] ?? 'A';
  }
  return code;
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

  const serializeRoom = (room: VersusRoom) => ({
    code: room.code,
    hostUserId: room.hostUserId,
    status: room.status,
    seed: room.seed,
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
    next();
  });

  io.on('connection', (socket) => {
    const userId: string = socket.data.userId;
    const username: string = socket.data.username;
    const rating: number = socket.data.rating;

    // Cancel pending disconnect timer if reconnecting within grace period
    const activeRoom = findRoomByUser(userId);
    if (activeRoom) {
      const existing = activeRoom.players.get(userId);
      if (existing?.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = undefined;
      }
      if (existing) {
        existing.socketId = socket.id;
      }
      socket.join(activeRoom.code);
      io.to(activeRoom.code).emit('room:state', serializeRoom(activeRoom));
    }

    socket.on('room:create', (cb?: (res: unknown) => void) => {
      const existingRoom = findRoomByUser(userId);
      if (existingRoom) existingRoom.players.delete(userId);

      let code = makeRoomCode();
      while (rooms.has(code)) code = makeRoomCode();

      const room: VersusRoom = {
        code,
        hostUserId: userId,
        status: 'waiting',
        seed: Math.floor(Math.random() * 2_000_000_000),
        players: new Map(),
      };

      room.players.set(userId, {
        socketId: socket.id,
        userId,
        username,
        rating,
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
      (rawCode: string, cb?: (res: { ok: boolean; error?: string; room?: unknown }) => void) => {
        const code = (rawCode ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          cb?.({ ok: false, error: 'Room not found. Check the 6-character code.' });
          return;
        }
        if (room.players.size >= 2 && !room.players.has(userId)) {
          cb?.({ ok: false, error: 'Room is already full.' });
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
          ready: true,
          alive: true,
          score: 0,
          lines: 0,
        });

        socket.join(code);
        const state = serializeRoom(room);
        io.to(code).emit('room:state', state);

        // Auto-start 1v1 match once 2 players are in the room
        if (room.players.size === 2 && room.status === 'waiting') {
          room.status = 'playing';
          room.seed = Math.floor(Math.random() * 2_000_000_000);
          for (const p of room.players.values()) {
            p.alive = true;
            p.score = 0;
            p.lines = 0;
          }
          io.to(code).emit('match:start', {
            seed: room.seed,
            players: Array.from(room.players.values()).map((p) => ({
              userId: p.userId,
              username: p.username,
              rating: p.rating,
            })),
          });
        }

        cb?.({ ok: true, room: state });
      },
    );

    socket.on('room:leave', () => {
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
        room.status = 'finished';
        const winner = alivePlayers[0] ?? null;
        io.to(room.code).emit('match:over', {
          winnerUserId: winner?.userId ?? null,
          loserUserId: userId,
        });
      }
    });

    socket.on('disconnect', () => {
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
          currentRoom.status = 'finished';
          io.to(currentRoom.code).emit('match:over', {
            winnerUserId: remaining?.userId ?? null,
            loserUserId: userId,
            reason: 'disconnect',
          });
        }
        io.to(currentRoom.code).emit('room:state', serializeRoom(currentRoom));
      }, RECONNECT_GRACE_MS);
    });
  });

  return io;
}