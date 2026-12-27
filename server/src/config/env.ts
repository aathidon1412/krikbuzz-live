import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().optional().default(''),
  JWT_SECRET: z.string().min(8, 'JWT_SECRET must be at least 8 chars'),
  GEMINI_API_KEY: z.string().optional().default(''),
  ADMIN_SEED_EMAIL: z.string().email().default('admin@krikbuzz.local'),
  ADMIN_SEED_PASSWORD: z.string().min(6).default('ChangeMeAdmin123!'),
  FAN_SEED_EMAIL: z.string().email().default('fan@krikbuzz.local'),
  FAN_SEED_PASSWORD: z.string().min(6).default('ChangeMeFan123!'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
