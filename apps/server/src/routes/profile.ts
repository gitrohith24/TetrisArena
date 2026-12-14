import type { FastifyInstance } from 'fastify';
import { getAuthFromRequest } from '../auth/crypto.js';
import { db, evaluateUserAchievements, toPublicProfile } from '../db/store.js';

interface UsernameBody {
  username?: string;
}

interface SettingsBody {
  settings?: Record<string, unknown>;
}

export async function registerProfileRoutes(app: FastifyInstance): Promise<void> {
  // Update Display Name
  app.patch<{ Body: UsernameBody }>('/api/profile/username', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const user = db.findUserById(auth.sub);
    if (!user) return reply.code(404).send({ error: 'User not found' });

    const nextName = req.body?.username?.trim() ?? '';
    if (!/^[a-zA-Z0-9_-]{3,18}$/.test(nextName)) {
      return reply.code(400).send({
        error: 'Username must be 3–18 characters (letters, numbers, _ or -).',
      });
    }
    if (db.isUsernameTaken(nextName, user.id)) {
      return reply.code(409).send({ error: 'Username already taken.' });
    }

    user.username = nextName;
    db.save();
    return reply.send({ user: toPublicProfile(user) });
  });

  // Cloud-Sync Settings (Handling, Keybinds, Glow, Audio)
  app.patch<{ Body: SettingsBody }>('/api/profile/settings', async (req, reply) => {
    const auth = getAuthFromRequest(req);
    if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

    const user = db.findUserById(auth.sub);
    if (!user) return reply.code(404).send({ error: 'User not found' });

    if (req.body?.settings && typeof req.body.settings === 'object') {
      user.settingsJson = req.body.settings;
      db.save();
    }
    return reply.send({ user: toPublicProfile(user) });
  });

  // Server-Validated Daily Mission XP Claim
  app.post<{ Params: { missionId: string } }>(
    '/api/missions/:missionId/claim',
    async (req, reply) => {
      const auth = getAuthFromRequest(req);
      if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

      const user = db.findUserById(auth.sub);
      if (!user) return reply.code(404).send({ error: 'User not found' });

      const mission = user.dailyMissions.find((m) => m.id === req.params.missionId);
      if (!mission) {
        return reply.code(404).send({ error: 'Mission not found.' });
      }
      if (mission.claimed) {
        return reply.code(400).send({ error: 'Mission already claimed.' });
      }
      if (mission.progress < mission.target) {
        return reply.code(400).send({ error: 'Mission is not completed yet.' });
      }

      mission.claimed = true;
      user.totalXp += mission.xpReward;
      user.unlockedAchievements = evaluateUserAchievements(user);
      db.save();

      return reply.send({
        xpEarned: mission.xpReward,
        user: toPublicProfile(user),
      });
    },
  );

  // Pin / Unpin Unlocked Achievement Badge (up to 3)
  app.post<{ Params: { achievementId: string } }>(
    '/api/achievements/:achievementId/pin',
    async (req, reply) => {
      const auth = getAuthFromRequest(req);
      if (!auth) return reply.code(401).send({ error: 'Unauthorized' });

      const user = db.findUserById(auth.sub);
      if (!user) return reply.code(404).send({ error: 'User not found' });

      const id = req.params.achievementId;
      if (!user.unlockedAchievements.includes(id)) {
        return reply.code(400).send({ error: 'Achievement not unlocked yet.' });
      }

      if (user.pinnedAchievements.includes(id)) {
        user.pinnedAchievements = user.pinnedAchievements.filter((p) => p !== id);
      } else if (user.pinnedAchievements.length >= 3) {
        user.pinnedAchievements = [...user.pinnedAchievements.slice(1), id];
      } else {
        user.pinnedAchievements = [...user.pinnedAchievements, id];
      }

      db.save();
      return reply.send({ user: toPublicProfile(user) });
    },
  );
}