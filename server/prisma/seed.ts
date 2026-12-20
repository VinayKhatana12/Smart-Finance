import 'dotenv/config';
/* eslint-disable no-console */
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { SYSTEM_CATEGORIES, ensureSystemCategories } from '../src/db/systemCategories.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' }) });

/**
 * Idempotent seed:
 *  1. system categories (shared by every user — userId null)
 *  2. one clearly-marked demo user with a random password, printed once
 *
 * The demo user is real infrastructure for trying the app locally; it is never
 * referenced by the product UI as sample content. Run with `npm run db:seed`.
 */
async function main(): Promise<void> {
  const created = await ensureSystemCategories(prisma);
  console.info(`seeded ${created} new system categories (${SYSTEM_CATEGORIES.length} total)`);

  const email = 'demo@smartfinance.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.info(`demo user already exists: ${email}`);
    return;
  }
  const password = `demo-${randomBytes(6).toString('hex')}`;
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: { name: 'Demo User', email, passwordHash, currency: 'INR', timezone: 'Asia/Kolkata' },
  });
  console.info('demo user created — sign in locally with:');
  console.info(`  email:    ${email}`);
  console.info(`  password: ${password}`);
  void user;
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
