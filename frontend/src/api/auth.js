import { request } from './http.js';

// Shown on the login page only for the supervisor demo. The server checks the real password.
export const DEMO_PASSWORDS = {
  student: 'student123',
  examiner: 'examiner123',
  admin: 'admin123',
};

export async function login(identifier, password) {
  return request('POST', '/auth/login', { identifier, password });
}

export async function logout() {
  try {
    await request('POST', '/auth/logout');
  } catch {
    // The token may already be gone; the local session is cleared either way
  }
}
