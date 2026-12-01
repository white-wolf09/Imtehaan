import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { asyncHandler, unauthorized, forbidden } from '../lib/errors.js';

// Reads the bearer token, then loads the user once so a disabled account stops working immediately
export const requireAuth = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Sign in again.');
  }

  const user = await User.findById(payload.sub).select('role name email studentId programme title dept active').lean();
  if (!user || user.active === false) throw unauthorized('This account is not available');

  req.user = user;
  next();
});

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
    next();
  };
