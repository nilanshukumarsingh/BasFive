const IORedis = require('ioredis');

const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: Number(process.env.REDIS_PORT) || 6379,
  // Required by BullMQ so blocking commands never fail on max retries
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

const redisConnection = new IORedis(redisConfig);

redisConnection.on('connect', () => {
  console.log(`[Redis] Connected to ${redisConfig.host}:${redisConfig.port}`);
});

redisConnection.on('error', (err) => {
  console.error('[Redis] Connection error:', err.message);
});

module.exports = { redisConnection, redisConfig };
