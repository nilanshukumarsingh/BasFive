require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const { pool } = require('./config/db');
const { redisConnection } = require('./config/redis');
const { startNoShowWorker } = require('./queues/noShowQueue');
const { initSocket } = require('./services/socket');

const authRoutes = require('./routes/auth');
const shopRoutes = require('./routes/shops');
const tokenRoutes = require('./routes/tokens');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: '4mb' }));

// Health check for Docker & load balancers
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    const redisStatus = redisConnection.status;
    return res.json({
      status: 'ok',
      service: 'basfive-backend',
      postgres: 'connected',
      redis: redisStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(503).json({ status: 'error', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/shops', shopRoutes);
app.use('/api/tokens', tokenRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

const httpServer = http.createServer(app);
initSocket(httpServer);

const server = httpServer.listen(PORT, () => {
  console.log(`[BasFive API] Running on http://localhost:${PORT}`);
  startNoShowWorker();
});

async function shutdown() {
  console.log('[BasFive API] Shutting down gracefully...');
  server.close(async () => {
    await pool.end().catch(() => {});
    await redisConnection.quit().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
