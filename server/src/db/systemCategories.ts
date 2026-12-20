import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma as defaultPrisma } from '../db/prisma.js';

export const SYSTEM_CATEGORIES: Array<{ name: string; type: 'INCOME' | 'EXPENSE'; icon: string; color: string }> = [
  { name: 'Salary', type: 'INCOME', icon: 'briefcase', color: '#2f7a45' },
  { name: 'Freelance', type: 'INCOME', icon: 'pen', color: '#2a8798' },
  { name: 'Investment', type: 'INCOME', icon: 'trending-up', color: '#1d5fd6' },
  { name: 'Other income', type: 'INCOME', icon: 'plus', color: '#5c6064' },
  { name: 'Groceries', type: 'EXPENSE', icon: 'basket', color: '#1d5fd6' },
  { name: 'Eating out', type: 'EXPENSE', icon: 'cup', color: '#b45309' },
  { name: 'Transport', type: 'EXPENSE', icon: 'bus', color: '#2a8798' },
  { name: 'Housing', type: 'EXPENSE', icon: 'home', color: '#7c4a03' },
  { name: 'Utilities', type: 'EXPENSE', icon: 'bolt', color: '#0a3a80' },
  { name: 'Health', type: 'EXPENSE', icon: 'heart', color: '#c41c29' },
  { name: 'Entertainment', type: 'EXPENSE', icon: 'film', color: '#6d28d9' },
  { name: 'Shopping', type: 'EXPENSE', icon: 'bag', color: '#be185d' },
  { name: 'Education', type: 'EXPENSE', icon: 'book', color: '#1d4ed8' },
  { name: 'Other', type: 'EXPENSE', icon: 'tag', color: '#5c6064' },
];

/**
 * Ensures the shared system categories (userId null) exist in the database.
 * Idempotent: safe to run on every server boot and in db:seed.
 */
export async function ensureSystemCategories(client: PrismaClient = defaultPrisma): Promise<number> {
  const existing = await client.category.findMany({
    where: { userId: null },
    select: { id: true, name: true, type: true, icon: true, color: true },
  });

  const byKey = new Map(existing.map((c) => [`${c.type}:${c.name}`, c]));
  let created = 0;

  for (const category of SYSTEM_CATEGORIES) {
    const found = byKey.get(`${category.type}:${category.name}`);
    if (!found) {
      await client.category.create({ data: { userId: null, ...category } });
      created++;
    } else if (found.icon !== category.icon || found.color !== category.color) {
      await client.category.update({
        where: { id: found.id },
        data: { icon: category.icon, color: category.color },
      });
    }
  }

  return created;
}
