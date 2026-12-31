const { redisConnection } = require('../config/redis');

const SHOPS_CACHE_KEY = 'basfive:shops:all';

async function cacheGet(key) {
  try {
    if (redisConnection.status !== 'ready') return null;
    const raw = await redisConnection.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function cacheSet(key, value, ttlSeconds = 20) {
  try {
    if (redisConnection.status !== 'ready') return;
    await redisConnection.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    // Fail open — never block API responses on cache errors
  }
}

async function invalidateShopsCache() {
  try {
    if (redisConnection.status !== 'ready') return;
    await redisConnection.del(SHOPS_CACHE_KEY);
  } catch {
    // Ignore transient Redis issues
  }
}

module.exports = {
  SHOPS_CACHE_KEY,
  cacheGet,
  cacheSet,
  invalidateShopsCache,
};
