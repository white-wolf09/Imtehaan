import bcrypt from 'bcryptjs';
import { config } from '../config.js';

export const hashPassword = (plain) => bcrypt.hash(plain, config.bcryptRounds);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Accounts created by import or by the admin share one default hash per role.
// It is computed once per process, not once per row, because bcrypt is deliberately slow.
const defaults = new Map();
export function defaultHashFor(role) {
  if (!defaults.has(role)) defaults.set(role, hashPassword(config.defaultPasswords[role]));
  return defaults.get(role);
}
