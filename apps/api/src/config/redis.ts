/**
 * @fileoverview Redis Client configuration with retry strategy
 * @description Singleton pattern for Redis client with automatic reconnection
 */

import Redis from 'ioredis';
import config from './environment';

declare global {
  var redis: Redis | undefined;
}

/**
 * Redis Client Singleton
 * @pattern Singleton Pattern
 * @security Connection retry with exponential backoff
 *
 * Configured with:
 * - Automatic retry on failure
 * - Connection pooling
 * - Event logging for monitoring
 */
export const redis =
  global.redis ||
  new Redis(config.redis.url, {
    maxRetriesPerRequest: 3,
    retryStrategy(times: number) {
      const delay = Math.min(times * 50, 2000);
      return delay;
    },
    lazyConnect: false,
    enableReadyCheck: true,
  });

if (process.env.NODE_ENV !== 'production') {
  global.redis = redis;
}

// Event handlers for monitoring
redis.on('connect', () => {
  console.log('📡 Redis client connecting...');
});

redis.on('ready', () => {
  console.log('✅ Redis client connected');
});

redis.on('error', (err: Error) => {
  console.error('❌ Redis client error:', err);
});

redis.on('close', () => {
  console.log('🔌 Redis client connection closed');
});

redis.on('reconnecting', () => {
  console.log('🔄 Redis client reconnecting...');
});

/**
 * Gracefully disconnect Redis
 * Called during application shutdown
 */
export async function disconnectRedis(): Promise<void> {
  try {
    await redis.quit();
    console.log('✅ Redis disconnected gracefully');
  } catch (error) {
    console.error('❌ Error disconnecting Redis:', error);
    redis.disconnect();
    throw error;
  }
}

export default redis;
