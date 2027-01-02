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
    phone: user.phone || '',
    avatarUrl: user.avatar_url || null,
    avatarVerified: Boolean(user.avatar_verified),
    emailAlertsEnabled:
      typeof user.email_alerts_enabled === 'boolean' ? user.email_alerts_enabled : true,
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
       RETURNING id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at`,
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
      `SELECT id, name, email, password_hash, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at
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
      `SELECT id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, refresh_token_hash, created_at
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

// GET /api/auth/me (Convenience endpoint to fetch live wallet balance & profile)
router.get('/me', authenticate, async (req, res) => {
  try {
    const userRes = await query(
      `SELECT id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at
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

// PATCH /api/auth/me (Rename, update optional phone & email alert preference)
router.patch('/me', authenticate, async (req, res) => {
  try {
    const { name, phone, emailAlertsEnabled } = req.body || {};
    const updates = [];
    const params = [];

    if (name !== undefined) {
      const cleaned = String(name).trim();
      if (cleaned.length < 2 || cleaned.length > 100) {
        return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
      }
      params.push(cleaned);
      updates.push(`name = $${params.length}`);
    }

    if (phone !== undefined) {
      const cleanedPhone = String(phone).trim();
      if (cleanedPhone.length > 20) {
        return res.status(400).json({ error: 'Phone number is too long' });
      }
      params.push(cleanedPhone || null);
      updates.push(`phone = $${params.length}`);
    }

    if (typeof emailAlertsEnabled === 'boolean') {
      params.push(emailAlertsEnabled);
      updates.push(`email_alerts_enabled = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields provided to update' });
    }

    params.push(req.user.userId);
    const updateRes = await query(
      `UPDATE users
       SET ${updates.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at`,
      params
    );

    if (updateRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({
      message: 'Profile updated successfully',
      user: sanitizeUser(updateRes.rows[0]),
    });
  } catch (err) {
    console.error('[Auth] update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Helper: Optional Gemini Vision human verification (never persists user's X-Gemini-Key)
async function verifyHumanPhotoWithGemini(dataUrl, apiKey) {
  const match = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) {
    return { checked: false, isHuman: false, note: 'Unsupported image format' };
  }
  const [, mimeType, base64Data] = match;
  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: 'Analyze this profile photo. Reply ONLY with compact JSON: {"isHuman": true/false, "smiling": true/false, "note": "short reason under 12 words"}. Reject blank images, cartoons, memes, or objects.',
              },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
      }),
    }
  );
  if (!geminiRes.ok) {
    return { checked: false, isHuman: false, note: 'Gemini check failed (check API key)' };
  }
  const data = await geminiRes.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return { checked: false, isHuman: false, note: 'Could not parse verification reply' };
  }
  const parsed = JSON.parse(jsonMatch[0]);
  return {
    checked: true,
    isHuman: Boolean(parsed.isHuman),
    smiling: Boolean(parsed.smiling),
    note: String(parsed.note || '').slice(0, 120),
  };
}

// POST /api/auth/avatar (Save optional selfie/photo + optional Gemini Vision check)
router.post('/avatar', authenticate, async (req, res) => {
  try {
    const { imageDataUrl } = req.body || {};

    // Allow clearing/removing avatar
    if (imageDataUrl === null || imageDataUrl === '') {
      const cleared = await query(
        `UPDATE users
         SET avatar_url = NULL, avatar_verified = FALSE
         WHERE id = $1
         RETURNING id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at`,
        [req.user.userId]
      );
      return res.json({
        message: 'Photo removed',
        verification: { checked: false, isHuman: false, note: 'Removed' },
        user: sanitizeUser(cleared.rows[0]),
      });
    }

    if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'imageDataUrl must be a base64 image data URI' });
    }
    if (imageDataUrl.length > 3_500_000) {
      return res.status(400).json({ error: 'Image is too large. Please pick a smaller photo.' });
    }

    // Use user's temporary BYO key from header first (never stored/logged), else server env key
    const headerKey = (req.headers['x-gemini-key'] || '').toString().trim();
    const apiKey = headerKey || process.env.GEMINI_API_KEY || '';

    let verification = {
      checked: false,
      isHuman: false,
      smiling: false,
      note: 'Saved without AI check. Add a Gemini key in Settings to verify.',
    };

    if (apiKey) {
      try {
        verification = await verifyHumanPhotoWithGemini(imageDataUrl, apiKey);
      } catch {
        verification = {
          checked: false,
          isHuman: false,
          note: 'Photo saved, but AI verification was unavailable.',
        };
      }
    }

    const updated = await query(
      `UPDATE users
       SET avatar_url = $1, avatar_verified = $2
       WHERE id = $3
       RETURNING id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at`,
      [imageDataUrl, Boolean(verification.checked && verification.isHuman), req.user.userId]
    );

    return res.json({
      message: verification.checked
        ? verification.isHuman
          ? verification.smiling
            ? 'Verified human smile photo saved!'
            : 'Verified human photo saved!'
          : 'Photo saved, but could not verify a real human face.'
        : 'Profile photo saved.',
      verification,
      user: sanitizeUser(updated.rows[0]),
    });
  } catch (err) {
    console.error('[Auth] avatar error:', err);
    return res.status(500).json({ error: 'Failed to save profile photo' });
  }
});

// POST /api/auth/google (Verifies Google ID token when GOOGLE_CLIENT_ID is configured)
router.post('/google', async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return res.status(501).json({
      error: 'Google Sign-In is not configured yet. Set GOOGLE_CLIENT_ID in your backend .env.',
    });
  }

  const { idToken } = req.body || {};
  if (!idToken) {
    return res.status(400).json({ error: 'idToken is required' });
  }

  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Invalid Google ID token' });
    }
    const payload = await verifyRes.json();
    if (payload.aud !== clientId) {
      return res.status(401).json({ error: 'Google token audience mismatch' });
    }

    const email = String(payload.email || '').trim().toLowerCase();
    const name = String(payload.name || email.split('@')[0]).trim();
    if (!email) {
      return res.status(400).json({ error: 'Google account has no verified email' });
    }

    let userRes = await query(
      `SELECT id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at
       FROM users WHERE email = $1`,
      [email]
    );
    if (userRes.rows.length === 0) {
      const dummyHash = await bcrypt.hash(require('crypto').randomBytes(24).toString('hex'), 10);
      userRes = await query(
        `INSERT INTO users (name, email, password_hash, role, wallet_balance)
         VALUES ($1, $2, $3, 'CUSTOMER', 500.00)
         RETURNING id, name, email, role, wallet_balance, phone, avatar_url, avatar_verified, email_alerts_enabled, created_at`,
        [name, email, dummyHash]
      );
    }

    const user = userRes.rows[0];
    const { accessToken, refreshToken } = issueTokens(user);
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [
      refreshTokenHash,
      user.id,
    ]);

    return res.json({ accessToken, refreshToken, user: sanitizeUser(user) });
  } catch (err) {
    console.error('[Auth] google error:', err);
    return res.status(500).json({ error: 'Google authentication failed' });
  }
});

// POST /api/auth/logout - Revokes refresh token hash so stolen refresh tokens cannot be reused
router.post('/logout', authenticate, async (req, res) => {
  try {
    await query('UPDATE users SET refresh_token_hash = NULL WHERE id = $1', [req.user.userId]);
    return res.json({ message: 'Signed out and refresh token revoked.' });
  } catch (err) {
    console.error('[Auth] logout error:', err);
    return res.status(500).json({ error: 'Logout failed' });
  }
});

// DELETE /api/auth/me - Account deletion (Play Store / App Store requirement)
router.delete('/me', authenticate, async (req, res) => {
  try {
    await query('DELETE FROM users WHERE id = $1', [req.user.userId]);
    return res.json({ message: 'Account and associated records deleted permanently.' });
  } catch (err) {
    console.error('[Auth] delete account error:', err);
    return res.status(500).json({ error: 'Could not delete account' });
  }
});

module.exports = router;
