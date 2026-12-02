import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { routes } from './routes/index.js';
import { HttpError } from './lib/errors.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '4mb' })); // handwriting strokes can be large

  // General limit: 600 requests a minute per signed-in user (autosave is frequent), or per IP when signed out
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      limit: 600,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => req.headers.authorization ?? req.ip,
    })
  );

  app.get('/', (req, res) => res.json({ ok: true, service: 'inkora-api' }));
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api', routes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);
  return app;
}

// One place that turns every error into { error: "message" } for the client
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    const body = { error: err.message };
    if (err.errors) body.errors = err.errors;
    return res.status(err.status).json(body);
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request is not valid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large' });
  if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
  if (err.name === 'ValidationError') return res.status(400).json({ error: Object.values(err.errors)[0]?.message ?? 'Invalid data' });
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? {})[0] ?? 'value';
    const label = field === 'email' ? 'email address' : field === 'studentId' ? 'roll number' : field;
    return res.status(409).json({ error: `That ${label} is already in use` });
  }
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
