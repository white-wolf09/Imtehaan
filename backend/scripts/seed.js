// Creates the demo accounts for the supervisor demo.
// Safe to run again: it sets the demo passwords every time, so a wrong password in .env is corrected by re-running it.
// Refuses to run in production, because these accounts have well-known passwords.
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { User } from '../src/models/User.js';
import { hashPassword } from '../src/services/passwords.js';

if (config.env === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to seed demo accounts in production. Set ALLOW_DEMO_SEED=true only for a demo server.');
  process.exit(1);
}

const accounts = [
  { role: 'admin', name: 'Muhammad Shawal', email: 'admin@inkora.test', password: config.defaultPasswords.admin, dept: 'RSCI' },
  { role: 'examiner', name: 'Dr Waqar Mehmood', email: 'examiner@inkora.test', password: config.defaultPasswords.examiner, title: 'Professor', dept: 'RSCI' },
  { role: 'student', name: 'Faheem Ud Din Zia', email: 'student@inkora.test', studentId: '58063', programme: 'BS Software Engineering', password: config.defaultPasswords.student },
  { role: 'student', name: 'Hira Fatima', email: 'hira.fatima@inkora.test', studentId: '60112', programme: 'BS Software Engineering', password: config.defaultPasswords.student },
  { role: 'student', name: 'Ali Raza', email: 'ali.raza@inkora.test', studentId: '60245', programme: 'BS Software Engineering', password: config.defaultPasswords.student },
  { role: 'student', name: 'Sana Iqbal', email: 'sana.iqbal@inkora.test', studentId: '60301', programme: 'BS Software Engineering', password: config.defaultPasswords.student },
];

await mongoose.connect(config.mongoUri);
for (const a of accounts) {
  const { password, ...fields } = a;
  await User.updateOne(
    { email: a.email },
    {
      $set: { ...fields, passwordHash: await hashPassword(password), active: true, mustChangePassword: false },
      $unset: { failedLogins: 1, lockedUntil: 1 },
    },
    { upsert: true }
  );
}
console.log(`Seeded ${accounts.length} demo accounts. Passwords are now the values from .env.`);
await mongoose.disconnect();
