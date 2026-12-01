import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { login, logout } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginSchema } from '../validators.js';

const router = Router();

// Brute-force protection on sign-in: 10 attempts per account every 15 minutes
// Keyed by the account being tried, not the IP address: a whole class on one campus network shares an IP.
// Per-account lockout in the controller protects each account separately.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.body?.identifier ?? '').trim().toLowerCase() || req.ip,
  message: { error: 'Too many sign-in attempts for this account. Try again later.' },
});

router.post('/login', loginLimiter, validate(loginSchema), login);
router.post('/logout', requireAuth, logout);

export default router;
