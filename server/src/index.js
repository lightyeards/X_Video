import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import './db/database.js';
import router from './routes/videos.js';
import authRouter from './routes/auth.js';
import { ensureDir } from './utils/fs.js';

const mediaRoot = path.resolve(config.downloadRoot || path.join(config.rootDir, 'downloads'));
ensureDir(mediaRoot);

const app = express();

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
  : null;

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      if (allowedOrigins) {
        return callback(null, allowedOrigins.includes('*') || allowedOrigins.includes(origin));
      }
      try {
        const { hostname } = new URL(origin);
        if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') {
          return callback(null, true);
        }
      } catch {
        // ignore invalid origin
      }
      return callback(null, false);
    },
  })
);
app.use(express.json({ limit: '2mb' }));
app.get('/media', (req, res) => {
  const rawPath = String(req.query.path || '').trim();
  if (!rawPath) {
    res.status(400).json({ message: 'Missing media path' });
    return;
  }
  const target = path.resolve(mediaRoot, rawPath);
  const relative = path.relative(mediaRoot, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.status(404).json({ message: 'Media file not found' });
    return;
  }
  res.sendFile(target);
});
app.use('/api', router);
app.use('/api/auth', authRouter);

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use((error, _req, res, _next) => {
  res.status(500).json({
    message: error.message || 'Unknown server error'
  });
});

app.listen(config.port, '0.0.0.0', () => {
  console.log(`server listening on http://0.0.0.0:${config.port}`);
});
