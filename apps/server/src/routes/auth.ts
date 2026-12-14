import type { FastifyInstance } from 'fastify';
import {
  getAuthFromRequest,
  hashPassword,
  signAuthToken,
  verifyPassword,
} from '../auth/crypto.js';
import { db, toPublicProfile } from '../db/store.js';

interface GuestBody {
  username?: string;
}

interface RegisterBody {
  username?: string;
  email?: string;
  password?: string;
}

interface LoginBody {
  email?: string;
  password?: string;
}

function isValidUsername(name: string): boolean {
  return /^[a-zA-Z0-9_-]{3,18}$/.test(name);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function registerAuthRoutes(app: FastifyInstance): Promise<void> {
  // 1. Instant frictionless Guest Session
  app.post<{ Body: GuestBody }>('/api/auth/guest', async (req, reply) => {
    const requestedName = req.body?.username;
    const user = db.createGuestUser(requestedName);
    const token = signAuthToken(user.id, true);
    return reply.code(201).send({ token, user: toPublicProfile(user) });
  });

  // 2. Register new account OR upgrade current Guest account seamlessly
  app.post<{ Body: RegisterBody }>('/api/auth/register', async (req, reply) => {
    const username = req.body?.username?.trim() ?? '';
    const email = req.body?.email?.trim().toLowerCase() ?? '';
    const password = req.body?.password ?? '';

    if (!isValidUsername(username)) {
      return reply.code(400).send({
        error: 'Username must be 3–18 characters (letters, numbers, _ or -).',
      });
    }
    if (!isValidEmail(email)) {
      return reply.code(400).send({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return reply
        .code(400)
        .send({ error: 'Password must be at least 6 characters.' });
    }

    if (db.findUserByEmail(email)) {
      return reply
        .code(409)
        .send({ error: 'An account with this email already exists.' });
    }

    const existingAuth = getAuthFromRequest(req);
    const existingGuest = existingAuth
      ? db.findUserById(existingAuth.sub)
      : undefined;

    const excludeId = existingGuest?.isGuest ? existingGuest.id : undefined;
    if (db.isUsernameTaken(username, excludeId)) {
      return reply.code(409).send({ error: 'That username is already taken.' });
    }

    const passwordHash = hashPassword(password);

    // Seamless upgrade: keep guest's XP, Level, Rank, Missions & History!
    if (existingGuest && existingGuest.isGuest) {
      existingGuest.username = username;
      existingGuest.email = email;
      existingGuest.passwordHash = passwordHash;
      existingGuest.isGuest = false;
      db.save();

      const token = signAuthToken(existingGuest.id, false);
      return reply.code(200).send({
        token,
        upgradedFromGuest: true,
        user: toPublicProfile(existingGuest),
      });
    }

    const created = db.createRegisteredUser({ username, email, passwordHash });
    const token = signAuthToken(created.id, false);
    return reply.code(201).send({
      token,
      upgradedFromGuest: false,
      user: toPublicProfile(created),
    });
  });

  // 3. Sign In to existing account
  app.post<{ Body: LoginBody }>('/api/auth/login', async (req, reply) => {
    const email = req.body?.email?.trim().toLowerCase() ?? '';
    const password = req.body?.password ?? '';

    const user = db.findUserByEmail(email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return reply.code(401).send({ error: 'Invalid email or password.' });
    }

    const token = signAuthToken(user.id, false);
    return reply.send({ token, user: toPublicProfile(user) });
  });

  // 4. Fetch authenticated user profile
  app.get('/api/auth/me', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
    const user = db.findUserById(auth.sub);
    if (!user) {
      return reply.code(401).send({ error: 'Session no longer valid' });
    }
    return reply.send({ user: toPublicProfile(user) });
  });
}