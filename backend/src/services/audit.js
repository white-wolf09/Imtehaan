import { AuditLog } from '../models/AuditLog.js';

// Records one action. Called for important events only (not every autosave) to keep the log small and fast.
export function audit(userId, action, details = '', session) {
  return AuditLog.create([{ userId, action, details: String(details).slice(0, 500) }], session ? { session } : undefined);
}
