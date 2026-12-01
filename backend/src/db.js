import mongoose from 'mongoose';
import { config } from './config.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 5000,
    // Indexes are built automatically in development. In production run `npm run seed` or sync indexes once during deployment.
    autoIndex: config.env !== 'production',
  });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
}
