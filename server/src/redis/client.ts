import { Redis } from 'ioredis';
import { env } from '../config/env.js';

let redisClient: Redis | null = null;
let redisReady = false;

export function getRedis(): Redis | null {
  if (!env.REDIS_URL) return null;
  if (redisClient) return redisReady ? redisClient : null;

  try {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 500, 2000)),
    });

    redisClient.on('ready', () => {
      redisReady = true;
      console.log('[redis] connected');
    });
    redisClient.on('error', (err: Error) => {
      redisReady = false;
      console.warn('[redis] unavailable, using fallback:', err.message);
    });
    redisClient.on('close', () => {
      redisReady = false;
    });

    redisClient.connect().catch(() => {
      redisReady = false;
    });
  } catch {
    redisClient = null;
    redisReady = false;
  }

  return redisReady ? redisClient : null;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

export async function checkRateLimit(
  key: string,
  maxCount: number,
  windowSeconds: number
): Promise<{ allowed: boolean; count: number; retryAfterSec: number }> {
  const redis = getRedis();
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }
      const ttl = await redis.ttl(key);
      return {
        allowed: count <= maxCount,
        count,
        retryAfterSec: ttl > 0 ? ttl : windowSeconds,
      };
    } catch {
      // fall through to in-memory limiter
    }
  }

  const now = Date.now();
  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, count: 1, retryAfterSec: windowSeconds };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= maxCount,
    count: existing.count,
    retryAfterSec,
  };
}

export const MATCH_EVENTS_CHANNEL = 'krikbuzz:match-events';

let subClient: Redis | null = null;

export function publishMatchEvent(message: Record<string, unknown>): void {
  const redis = getRedis();
  if (!redis) return;
  redis.publish(MATCH_EVENTS_CHANNEL, JSON.stringify(message)).catch((err: Error) => {
    console.warn('[redis] publish failed:', err.message);
  });
}

export function subscribeMatchEvents(onMessage: (message: Record<string, unknown>) => void): void {
  if (!env.REDIS_URL || subClient) return;
  try {
    subClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      lazyConnect: true,
      retryStrategy: (times: number) => (times > 3 ? null : Math.min(times * 500, 2000)),
    });

    subClient.on('error', (err: Error) => {
      console.warn('[redis-sub] unavailable:', err.message);
    });

    subClient.on('message', (channel: string, raw: string) => {
      if (channel !== MATCH_EVENTS_CHANNEL) return;
      try {
        onMessage(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        // ignore malformed payload
      }
    });

    subClient
      .connect()
      .then(() => subClient?.subscribe(MATCH_EVENTS_CHANNEL))
      .then(() => console.log(`[redis-sub] subscribed to ${MATCH_EVENTS_CHANNEL}`))
      .catch((err: Error) => {
        console.warn('[redis-sub] failed to subscribe:', err.message);
      });
  } catch (err) {
    console.warn('[redis-sub] init error:', err);
  }
}
