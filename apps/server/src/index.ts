import Fastify from 'fastify';
import cors from '@fastify/cors';
import { registerAuthRoutes } from './routes/auth.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerRunRoutes } from './routes/runs.js';
import { registerLeaderboardRoutes } from './routes/leaderboards.js';
import { registerSocialRoutes } from './routes/social.js';
import { attachVersusSocket } from './realtime/versusSocket.js';

const PORT = Number(process.env.PORT ?? 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: CORS_ORIGIN === '*' ? true : [CORS_ORIGIN, 'http://localhost:5173'],
  credentials: true,
});

app.get('/api/health', async () => ({
  status: 'ok',
  service: 'tetris-arena-server',
  timestamp: new Date().toISOString(),
}));

await registerAuthRoutes(app);
await registerProfileRoutes(app);
await registerRunRoutes(app);
await registerLeaderboardRoutes(app);
await registerSocialRoutes(app);

try {
  await app.listen({ port: PORT, host: '0.0.0.0' });
  attachVersusSocket(app.server, CORS_ORIGIN);
  console.log(`\n🚀 TetrisArena Server + Socket.IO live at http://localhost:${PORT}\n`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}