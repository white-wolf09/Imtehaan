import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function need(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 5000),
  mongoUri: need('MONGODB_URI', isProd ? undefined : 'mongodb://127.0.0.1:27017/inkora'),
  jwtSecret: need('JWT_SECRET', isProd ? undefined : 'dev-only-secret-change-me'),
  jwtExpires: process.env.JWT_EXPIRES ?? '8h',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  useTransactions: process.env.USE_TRANSACTIONS === 'true',
  bcryptRounds: 12,
  defaultPasswords: {
    student: process.env.DEFAULT_PASSWORD_STUDENT ?? 'student123',
    examiner: process.env.DEFAULT_PASSWORD_EXAMINER ?? 'examiner123',
    admin: process.env.DEFAULT_PASSWORD_ADMIN ?? 'admin123',
  },
  groqApiKey: process.env.GROQ_API_KEY ?? '',
  groqModel: process.env.GROQ_MODEL ?? 'llama-3.1-8b-instant',
};
