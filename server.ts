/// <reference path="./src/global.d.ts" />
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';

import {
  blockSensitivePaths,
  createRateLimiter,
  securityHeaders,
} from './server/middleware/security.ts';
import { createAiRouter } from './server/routes/ai.ts';
import { createAuthRouter } from './server/routes/auth.ts';
import { createHistoryRouter } from './server/routes/history.ts';
import { createPipelineRouter } from './server/routes/pipeline.ts';

const PORT = 3000;
const app = express();

// Ensure temporary upload directory exists
const uploadDir = process.env.VERCEL
  ? '/tmp/uploads'
  : path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const upload = multer({ dest: uploadDir });

// Global middleware
app.use(cors({ origin: true }));
app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());
app.use(securityHeaders);
app.use(blockSensitivePaths);
app.use('/api/', createRateLimiter(30, 60_000));

// API routes
app.use('/api', createAiRouter(upload));
app.use('/api', createAuthRouter());
app.use('/api/pipeline', createPipelineRouter(upload));
app.use('/api/history', createHistoryRouter());

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
