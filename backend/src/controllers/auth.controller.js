import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';
import { checkPassword, hashPassword } from '../services/passwords.js';
import { audit } from '../services/audit.js';
import { asyncHandler, HttpError, forbidden } from '../lib/errors.js';
import { presentUser } from '../lib/presenters.js';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

// A dummy hash so a wrong email takes as long as a wrong password (no account guessing by timing)
const DUMMY_HASH = await hashPassword('not-a-real-password');

// Email or roll number, plus password. Locks the account after repeated failures.
export const login = asyncHandler(async (req, res) => {
  const { identifier, password } = req.body;
  const key = identifier.trim();
  const user = await User.findOne({
    $or: [{ email: key.toLowerCase() }, { studentId: key.toUpperCase(), role: 'student' }],
  }).select('+passwordHash +failedLogins +lockedUntil');

  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil - Date.now()) / 60000);
    throw new HttpError(423, `Too many failed attempts. Try again in ${minutes} minute(s).`);
  }

  const ok = await checkPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    if (user) {
      const failed = (user.failedLogins ?? 0) + 1;
      const update = failed >= MAX_FAILED
        ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000) }
        : { failedLogins: failed };
      await User.updateOne({ _id: user._id }, { $set: update });
    }
    throw new HttpError(401, 'Email or roll number, or password, is not correct. Check them and try again.');
  }
  if (user.active === false) throw forbidden('This account is disabled. Contact the exam administrator.');

  await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  await audit(user._id, 'login');

  const token = jwt.sign({ sub: String(user._id), role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpires });
  res.json({ user: presentUser(user), token, mustChangePassword: user.mustChangePassword === true });
});

export const logout = asyncHandler(async (req, res) => {
  await audit(req.user._id ?? req.userId, 'logout');
  res.json({ ok: true });
});
