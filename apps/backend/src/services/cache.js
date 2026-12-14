import { createClient } from 'redis';

const redisUrl = process.env.REDIS_URL || `redis://${process.env.REDIS_HOST || 'cache'}:${process.env.REDIS_PORT || 6379}`;

const cache = createClient({
  url: redisUrl,
  disableOfflineQueue: true,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 100, 3000)
  }
});

cache.on('error', (error) => {
  console.error('Redis client error', error);
});

export async function connectCache() {
  if (!cache.isOpen) {
    await cache.connect();
  }
}

export default cache;

