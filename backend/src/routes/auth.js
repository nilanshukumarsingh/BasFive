const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { query } = require('../config/db');
const { authenticate, ACCESS_SECRET } = require('../middleware/auth');

const router = express.Router();

const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'basfive_refresh_secret_change_me_in_prod';
const ACCESS_EXPIRES_IN = '15m';
const REFRESH_EXPIRES_IN = '7d';

function issueTokens(user) {
  const payload = {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  const accessToken = jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRES_IN });
  const refreshToken = jwt.sign({ userId: user.id }, REFRESH_SECRET, {
    expiresIn: REFRESH_EXPIRES_IN,
  });
  return { accessToken, refreshToken };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    walletBalance: Number(user.wallet_balance),
    createdAt: user.created_at,
  };
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, role = 'CUSTOMER' } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required' });
    }
    if (!['CUSTOMER', 'VENDOR'].includes(role)) {
      return res.status(400).json({ error: 'role must be CUSTOMER or VENDOR' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'password must be at least 6 characters' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const startingBalance = role === 'CUSTOMER' ? 500.0 : 0.0;

    const insertRes = await query(
      `INSERT INTO users (name, email, password_hash, role, wallet_balance)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, role, wallet_balance, created_at`,
      [String(name).trim(), normalizedEmail, passwordHash, role, startingBalance]
    );

    const user = insertRes.rows[0];
    const { accessToken, refreshToken } = issueTokens(user);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [
      refreshTokenHash,
      user.id,
    ]);

    return res.status(201).json({
      accessToken,
      refreshToken,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('[Auth] register error:', err);
    return res.status(500).json({ error: 'Failed to register user' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const userRes = await query(
      `SELECT id, name, email, password_hash, role, wallet_balance, created_at
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = userRes.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const { accessToken, refreshToken } = issueTokens(user);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);

    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [
      refreshTokenHash,
      user.id,
    ]);

    return res.json({
      accessToken,
      refreshToken,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('[Auth] login error:', err);
    return res.status(500).json({ error: 'Failed to login' });
  }
});

// POST /api/auth/refresh (Refresh Token Rotation)
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body || {};
    if (!refreshToken) {
      return res.status(400).json({ error: 'refreshToken is required' });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, REFRESH_SECRET);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired refresh token' });
    }

    const userRes = await query(
      `SELECT id, name, email, role, wallet_balance, refresh_token_hash, created_at
       FROM users
       WHERE id = $1`,
      [payload.userId]
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].refresh_token_hash) {
      return res.status(401).json({ error: 'Refresh session not found' });
    }

    const user = userRes.rows[0];
    const matches = await bcrypt.compare(refreshToken, user.refresh_token_hash);
    if (!matches) {
      // Potential token reuse — revoke stored refresh token for safety
      await query('UPDATE users SET refresh_token_hash = NULL WHERE id = $1', [user.id]);
      return res.status(401).json({ error: 'Refresh token mismatch — session revoked' });
    }

    // Rotate both access and refresh tokens
    const rotated = issueTokens(user);
    const newRefreshHash = await bcrypt.hash(rotated.refreshToken, 10);
    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [
      newRefreshHash,
      user.id,
    ]);

    return res.json({
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      user: sanitizeUser(user),
    });
  } catch (err) {
    console.error('[Auth] refresh error:', err);
    return res.status(500).json({ error: 'Failed to refresh token' });
  }
});

// GET /api/auth/me (Convenience endpoint to fetch live wallet balance)
router.get('/me', authenticate, async (req, res) => {
  try {
    const userRes = await query(
      `SELECT id, name, email, role, wallet_balance, created_at
       FROM users WHERE id = $1`,
      [req.user.userId]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json({ user: sanitizeUser(userRes.rows[0]) });
  } catch (err) {
    console.error('[Auth] me error:', err);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

module.exports = router;
