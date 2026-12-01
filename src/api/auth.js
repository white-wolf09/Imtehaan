import { getDb, logAudit } from './mockDb.js';

// Demo passwords by role. The real system stores bcrypt hashes on the server (NFR-3).
export const DEMO_PASSWORDS = {
  student: 'student123',
  examiner: 'examiner123',
  admin: 'admin123',
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function login(email, password) {
  await wait(350);
  const normalized = email.trim().toLowerCase();
  const user = getDb().users.find((u) => u.email.toLowerCase() === normalized);
  if (!user || DEMO_PASSWORDS[user.role] !== password) {
    throw new Error('The email or password is not correct. Check both and try again.');
  }
  if (user.active === false) {
    throw new Error('This account is disabled. Contact the exam administrator.');
  }
  logAudit(user.id, 'login');
  return { user, token: `mock-token-${user.id}` };
}

export function logout(userId) {
  if (userId) logAudit(userId, 'logout');
}
