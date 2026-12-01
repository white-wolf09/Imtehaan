import { createApp } from './app.js';
import { connectDb } from './db.js';
import { config } from './config.js';
import mongoose from 'mongoose';

await connectDb();
const server = createApp().listen(config.port, () => console.log(`INKORA API listening on port ${config.port}`));

// Finish current requests, then close the database connection
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  });
}
