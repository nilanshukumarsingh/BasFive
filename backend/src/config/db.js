const { Pool } = require('pg');

const connectionString =
  process.env.DATABASE_URL || 'postgres://basfive:basfive_secret@localhost:5432/basfive';

// Enable SSL automatically for hosted Postgres (Neon, Render, Supabase, etc.)
// while keeping local Docker Postgres working without TLS.
const needsSsl =
  connectionString.includes('neon.tech') ||
  connectionString.includes('sslmode=require') ||
  process.env.PGSSLMODE === 'require';

const pool = new Pool({
  connectionString,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[PostgreSQL] Unexpected idle client error:', err.message);
});

async function query(text, params) {
  return pool.query(text, params);
}

async function getClient() {
  return pool.connect();
}

module.exports = { pool, query, getClient };
