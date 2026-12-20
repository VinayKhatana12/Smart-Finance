import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { logger } from '../utils/logger.js';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().default(''),
  JWT_SECRET: z.string().default(''),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  CLIENT_URL: z.string().default(''),
  COOKIE_SAMESITE: z.enum(['lax', 'none']).default('lax'),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  SERVE_CLIENT: z.enum(['auto', 'true', 'false']).default('auto'),
  JWT_ACCESS_SECRET: z.string().default(''),
  JWT_REFRESH_SECRET: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  logger.error('Invalid environment variables:');
  for (const issue of parsed.error.issues) logger.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

const env = { ...parsed.data };
export const isProd = env.NODE_ENV === 'production';

// Back-compat: JWT_SECRET seeds both token secrets when the split names are absent.
if (env.JWT_ACCESS_SECRET === '' && env.JWT_SECRET !== '') env.JWT_ACCESS_SECRET = env.JWT_SECRET;
if (env.JWT_REFRESH_SECRET === '' && env.JWT_SECRET !== '') env.JWT_REFRESH_SECRET = env.JWT_SECRET;

if (isProd) {
  if (env.JWT_ACCESS_SECRET.length < 32 || env.JWT_REFRESH_SECRET.length < 32) {
    logger.error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must each be at least 32 characters in production.');
    process.exit(1);
  }
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    logger.error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different in production.');
    process.exit(1);
  }
}
if (!isProd && env.JWT_ACCESS_SECRET === '') {
  // Dev convenience only: ephemeral secrets so sessions do not outlive the process.
  env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
  env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
  logger.warn('JWT secrets are not set — using ephemeral development secrets. Set them in server/.env.');
}
if (isProd && env.DATABASE_URL === '') {
  logger.error('DATABASE_URL is required in production.');
  process.exit(1);
}

export const corsOrigins = env.CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const primaryClientUrl = (
  env.CLIENT_URL ||
  corsOrigins.find((origin) => !origin.includes('*')) ||
  'http://localhost:5173'
)
  .trim()
  .replace(/\/+$/, '');

export { env };
