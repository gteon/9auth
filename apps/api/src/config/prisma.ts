/**
 * @fileoverview Prisma Client configuration with connection pooling
 * @description Singleton pattern for database client to prevent connection exhaustion
 */

import { PrismaClient } from '@prisma/client';

declare global {
  var prisma: PrismaClient | undefined;
}

/**
 * Prisma Client Singleton
 * @pattern Singleton Pattern
 * @security Connection pooling prevents exhaustion
 *
 * In development, we use global variable to prevent multiple instances
 * during hot reload. In production, we create a new instance every time.
 */
export const prisma =
  global.prisma ||
  new PrismaClient({
    log: ['error'],
    datasources: {
      db: {
        url: process.env.CSBLOCK_DATABASE_URL + '?connection_limit=100&pool_timeout=20',
      },
    },
  });

if (process.env.NODE_ENV !== 'production') {
  global.prisma = prisma;
}

/**
 * Gracefully disconnect Prisma
 * Called during application shutdown
 */
export async function disconnectPrisma(): Promise<void> {
  try {
    await prisma.$disconnect();
    console.log('✅ Prisma disconnected');
  } catch (error) {
    console.error('❌ Error disconnecting Prisma:', error);
    throw error;
  }
}

export default prisma;
