import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { seedDatabase } from './db/seed.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { matchesRouter } from './routes/matches.js';
import { predictionsRouter } from './routes/predictions.js';
import { chatRouter } from './routes/chat.js';
import { askRouter } from './routes/ask.js';
import { attachWebSocketHub } from './ws/hub.js';
import { startDemoSimulator } from './simulator/loop.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use(healthRouter);
app.use(authRouter);
app.use(matchesRouter);
app.use(predictionsRouter);
app.use(chatRouter);
app.use(askRouter);

// Serve built React PWA client in production/single-service mode
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const server = http.createServer(app);
attachWebSocketHub(server);

async function bootstrap() {
  try {
    await seedDatabase();
    console.log('[db] schema & seed ready');
  } catch (err) {
    console.error('[db] bootstrap error:', err);
  }

  server.listen(env.PORT, () => {
    console.log(`[server] listening on http://localhost:${env.PORT}`);
    if (env.NODE_ENV !== 'test') {
      startDemoSimulator('demo', 3000);
    }
  });
}

bootstrap();
