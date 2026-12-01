import mongoose from 'mongoose';
import { config } from '../config.js';

// Runs fn inside a transaction when the database supports it (replica set).
// Without transactions the writes are idempotent (upserts), so a re-run repairs a partial import.
export async function atomically(fn) {
  if (!config.useTransactions) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
