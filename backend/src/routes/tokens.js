const express = require('express');
const { getClient, query } = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  scheduleNoShowJob,
  cancelNoShowJob,
  DEFAULT_GRACE_MS,
} = require('../queues/noShowQueue');
const { sendQueueEmail } = require('../services/email');
const { emitShopEvent } = require('../services/socket');
const { signQrPayload, verifyQrPayload } = require('../utils/qr');
const { invalidateShopsCache } = require('../utils/cache');

const router = express.Router();

/**
 * Helper to fetch full booking details for an existing idempotent request.
 */
async function getBookingByIdempotencyKey(key) {
  const res = await query(
    `SELECT t.id, t.shop_id, t.user_id, t.token_number, t.status, t.called_at, t.created_at,
            s.name AS shop_name, s.avg_service_mins, s.deposit_amount,
            u.wallet_balance
     FROM ledger_transactions lt
     JOIN tokens t ON t.id = lt.token_id
     JOIN shops s ON s.id = t.shop_id
     JOIN users u ON u.id = t.user_id
     WHERE lt.idempotency_key = $1`,
    [key]
  );
  return res.rows[0] || null;
}

// POST /api/tokens/book (CUSTOMER)
// ACID PostgreSQL Transaction + Row Lock (FOR UPDATE) + Idempotency-Key
router.post('/book', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  const idempotencyKey = (req.headers['idempotency-key'] || '').toString().trim();
  const { shopId, items = [], scheduledSlot = null } = req.body || {};

  if (!idempotencyKey) {
    return res.status(400).json({ error: 'Idempotency-Key header is required' });
  }
  if (!shopId) {
    return res.status(400).json({ error: 'shopId is required' });
  }

  try {
    // 1. Fast-path idempotency check (handles network retries & double taps)
    const existing = await getBookingByIdempotencyKey(idempotencyKey);
    if (existing) {
      return res.status(200).json({
        idempotentReplay: true,
        message: 'Existing booking returned safely for this Idempotency-Key',
        token: {
          id: existing.id,
          shopId: existing.shop_id,
          shopName: existing.shop_name,
          tokenNumber: existing.token_number,
          status: existing.status,
          depositAmount: Number(existing.deposit_amount),
          avgServiceMins: existing.avg_service_mins,
          createdAt: existing.created_at,
        },
        walletBalance: Number(existing.wallet_balance),
      });
    }

    const client = await getClient();
    try {
      await client.query('BEGIN');

      // 2. Verify shop exists and is open
      const shopRes = await client.query(
        `SELECT id, name, avg_service_mins, deposit_amount, is_open
         FROM shops
         WHERE id = $1`,
        [shopId]
      );
      if (shopRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Shop not found' });
      }
      const shop = shopRes.rows[0];
      if (!shop.is_open) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'This shop is currently closed' });
      }

      // 3. Row-level lock on user wallet so concurrent requests serialize cleanly
      const userRes = await client.query(
        `SELECT id, wallet_balance
         FROM users
         WHERE id = $1
         FOR UPDATE`,
        [req.user.userId]
      );
      if (userRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'User not found' });
      }

      const depositAmount = Number(shop.deposit_amount);
      const currentBalance = Number(userRes.rows[0].wallet_balance);
      if (currentBalance < depositAmount) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Insufficient wallet balance. Need Rs ${depositAmount}, have Rs ${currentBalance.toFixed(2)}.`,
        });
      }

      // 4. Serialize daily token number assignment per shop using an advisory transaction lock
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [shopId]);

      const nextNumRes = await client.query(
        `SELECT COALESCE(MAX(token_number), 0) + 1 AS next_token
         FROM tokens
         WHERE shop_id = $1
           AND created_at::date = CURRENT_DATE`,
        [shopId]
      );
      const tokenNumber = Number(nextNumRes.rows[0].next_token);

      // 5. Insert token (protected by partial unique index idx_tokens_one_active_per_user_shop)
      const safeSlot = scheduledSlot ? String(scheduledSlot).trim().slice(0, 40) : null;
      const tokenRes = await client.query(
        `INSERT INTO tokens (shop_id, user_id, token_number, status, scheduled_slot)
         VALUES ($1, $2, $3, 'WAITING', $4)
         RETURNING id, shop_id, user_id, token_number, status, scheduled_slot, created_at`,
        [shopId, req.user.userId, tokenNumber, safeSlot]
      );
      const token = tokenRes.rows[0];
      invalidateShopsCache().catch(() => {});

      // 6. Deduct refundable deposit from wallet
      const walletRes = await client.query(
        `UPDATE users
         SET wallet_balance = wallet_balance - $1
         WHERE id = $2
         RETURNING wallet_balance`,
        [depositAmount, req.user.userId]
      );

      // 7. Insert DEPOSIT_HOLD ledger entry with UNIQUE idempotency_key
      await client.query(
        `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
         VALUES ($1, $2, $3, 'DEPOSIT_HOLD', $4)`,
        [req.user.userId, token.id, depositAmount, idempotencyKey]
      );

      // 7b. Save selected menu/prep items (optional)
      const normalizedItems = Array.isArray(items)
        ? items
            .map((it) => ({
              name: String(it?.name || '').trim().slice(0, 140),
              price: Number.isFinite(Number(it?.price)) ? Number(it.price) : null,
              mins: Number.isFinite(Number(it?.mins)) ? Math.round(Number(it.mins)) : null,
              qty: Math.max(1, Math.min(20, Math.round(Number(it?.qty) || 1))),
            }))
            .filter((it) => it.name)
            .slice(0, 25)
        : [];
      for (const it of normalizedItems) {
        await client.query(
          `INSERT INTO token_items (token_id, name, price, mins, qty)
           VALUES ($1, $2, $3, $4, $5)`,
          [token.id, it.name, it.price, it.mins, it.qty]
        );
      }

      // 8. Calculate current queue position ahead of this token
      const aheadRes = await client.query(
        `SELECT COUNT(*)::int AS ahead
         FROM tokens
         WHERE shop_id = $1
           AND status IN ('WAITING', 'CALLED')
           AND created_at < $2`,
        [shopId, token.created_at]
      );
      const position = aheadRes.rows[0].ahead + 1;

      await client.query('COMMIT');
      emitShopEvent(shopId, 'queue:updated', { type: 'TOKEN_BOOKED', tokenNumber });

      return res.status(201).json({
        idempotentReplay: false,
        message: `Token #${token.token_number} booked successfully`,
        token: {
          id: token.id,
          shopId: token.shop_id,
          shopName: shop.name,
          tokenNumber: token.token_number,
          status: token.status,
          position,
          estimatedWaitMins: aheadRes.rows[0].ahead * shop.avg_service_mins,
          depositAmount,
          avgServiceMins: shop.avg_service_mins,
          items: normalizedItems,
          qrPayload: signQrPayload(token.id, token.shop_id),
          createdAt: token.created_at,
        },
        walletBalance: Number(walletRes.rows[0].wallet_balance),
      });
    } catch (err) {
      await client.query('ROLLBACK');

      // PostgreSQL unique violation (23505)
      if (err.code === '23505') {
        if (String(err.constraint || '').includes('idempotency_key')) {
          const replay = await getBookingByIdempotencyKey(idempotencyKey);
          if (replay) {
            return res.status(200).json({
              idempotentReplay: true,
              message: 'Existing booking returned safely for this Idempotency-Key',
              token: {
                id: replay.id,
                shopId: replay.shop_id,
                shopName: replay.shop_name,
                tokenNumber: replay.token_number,
                status: replay.status,
                depositAmount: Number(replay.deposit_amount),
                avgServiceMins: replay.avg_service_mins,
                createdAt: replay.created_at,
              },
              walletBalance: Number(replay.wallet_balance),
            });
          }
        }
        return res.status(409).json({
          error: 'You already have an active token in this shop queue.',
          code: 'DUPLICATE_ACTIVE_TOKEN',
        });
      }
      if (err.code === '22P02') {
        return res.status(400).json({ error: 'Invalid shopId format (expected UUID)' });
      }
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('[Tokens] book error:', err);
    return res.status(500).json({ error: 'Failed to book token' });
  }
});

// GET /api/tokens/mine (CUSTOMER) - Fetch caller's active & recent tokens with live queue position
router.get('/mine', authenticate, async (req, res) => {
  try {
    const shopId = req.query.shopId;
    const params = [req.user.userId];
    let filterSql = '';
    if (shopId) {
      params.push(shopId);
      filterSql = 'AND t.shop_id = $2';
    }

    const resTokens = await query(
      `SELECT t.id, t.shop_id, t.token_number, t.status, t.called_at, t.completed_at, t.created_at,
              t.grace_extended, t.grace_until, t.counter_label,
              s.name AS shop_name, s.avg_service_mins, s.deposit_amount,
              (
                SELECT COUNT(*)::int
                FROM tokens t2
                WHERE t2.shop_id = t.shop_id
                  AND t2.status IN ('WAITING', 'CALLED')
                  AND t2.created_at < t.created_at
              ) AS ahead_count,
              COALESCE((
                SELECT json_agg(json_build_object('name', ti.name, 'price', ti.price, 'mins', ti.mins, 'qty', ti.qty))
                FROM token_items ti
                WHERE ti.token_id = t.id
              ), '[]'::json) AS items
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       WHERE t.user_id = $1 ${filterSql}
       ORDER BY t.created_at DESC
       LIMIT 10`,
      params
    );

    const tokens = resTokens.rows.map((row) => ({
      id: row.id,
      shopId: row.shop_id,
      shopName: row.shop_name,
      tokenNumber: row.token_number,
      status: row.status,
      aheadCount: row.ahead_count,
      position: row.ahead_count + 1,
      estimatedWaitMins:
        row.status === 'WAITING' ? row.ahead_count * row.avg_service_mins : 0,
      avgServiceMins: row.avg_service_mins,
      depositAmount: Number(row.deposit_amount),
      items: Array.isArray(row.items) ? row.items : [],
      qrPayload: signQrPayload(row.id, row.shop_id),
      calledAt: row.called_at,
      completedAt: row.completed_at,
      graceExtended: Boolean(row.grace_extended),
      graceUntil: row.grace_until,
      counterLabel: row.counter_label || null,
      createdAt: row.created_at,
      gracePeriodMs: DEFAULT_GRACE_MS,
    }));

    return res.json({ tokens });
  } catch (err) {
    console.error('[Tokens] mine error:', err);
    return res.status(500).json({ error: 'Failed to load your tokens' });
  }
});

// POST /api/tokens/wallet/topup (CUSTOMER) - Add custom mock wallet balance idempotently
router.post('/wallet/topup', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  const amount = Number(req.body?.amount);
  const idempotencyKey =
    (req.headers['idempotency-key'] || '').toString().trim() ||
    `topup-${req.user.userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (!Number.isFinite(amount) || amount < 10 || amount > 5000) {
    return res.status(400).json({ error: 'Enter a valid amount between ₹10 and ₹5,000' });
  }

  const rounded = Math.round(amount * 100) / 100;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
       VALUES ($1, NULL, $2, 'TOP_UP', $3)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [req.user.userId, rounded, idempotencyKey]
    );

    if (inserted.rowCount > 0) {
      await client.query(
        `UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2`,
        [rounded, req.user.userId]
      );
    }

    const balRes = await client.query('SELECT wallet_balance FROM users WHERE id = $1', [
      req.user.userId,
    ]);
    await client.query('COMMIT');

    return res.json({
      message:
        inserted.rowCount > 0
          ? `Added ₹${rounded.toFixed(2)} to your BasFive wallet!`
          : 'Top-up already applied for this Idempotency-Key.',
      walletBalance: Number(balRes.rows[0].wallet_balance),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Tokens] topup error:', err);
    return res.status(500).json({ error: 'Failed to top up wallet' });
  } finally {
    client.release();
  }
});

// GET /api/tokens/ledger (CUSTOMER) - Double-entry wallet transaction history
router.get('/ledger', authenticate, async (req, res) => {
  try {
    const ledgerRes = await query(
      `SELECT lt.id, lt.token_id, lt.amount, lt.type, lt.idempotency_key, lt.created_at,
              t.token_number, s.name AS shop_name
       FROM ledger_transactions lt
       LEFT JOIN tokens t ON t.id = lt.token_id
       LEFT JOIN shops s ON s.id = t.shop_id
       WHERE lt.user_id = $1
       ORDER BY lt.created_at DESC
       LIMIT 30`,
      [req.user.userId]
    );
    return res.json({
      transactions: ledgerRes.rows.map((r) => ({
        id: r.id,
        tokenId: r.token_id,
        tokenNumber: r.token_number,
        shopName: r.shop_name || 'BasFive Wallet',
        amount: Number(r.amount),
        type: r.type,
        idempotencyKey: r.idempotency_key,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.error('[Tokens] ledger error:', err);
    return res.status(500).json({ error: 'Failed to load wallet ledger' });
  }
});

// POST /api/tokens/checkin-qr (VENDOR)
// Verifies HMAC-signed QR payload before checking in & refunding atomically
router.post('/checkin-qr', authenticate, requireRole('VENDOR'), async (req, res) => {
  const { qrPayload } = req.body || {};
  const verified = verifyQrPayload(qrPayload);
  if (!verified.valid) {
    return res.status(400).json({ error: verified.error });
  }

  const client = await getClient();
  try {
    const cancelledJob = await cancelNoShowJob(verified.tokenId).catch(() => false);
    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT t.id, t.user_id, t.shop_id, t.token_number, t.status, s.deposit_amount, s.owner_id
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       WHERE t.id = $1 AND t.shop_id = $2
       FOR UPDATE OF t`,
      [verified.tokenId, verified.shopId]
    );
    if (tokenRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token not found for this shop' });
    }
    const token = tokenRes.rows[0];
    if (token.owner_id !== req.user.userId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Access denied: this QR pass belongs to another shop' });
    }
    if (!['WAITING', 'CALLED'].includes(token.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Token is already ${token.status}` });
    }

    await client.query(
      `UPDATE tokens
       SET status = 'COMPLETED', called_at = COALESCE(called_at, NOW()), completed_at = NOW()
       WHERE id = $1`,
      [token.id]
    );
    const depositAmount = Number(token.deposit_amount);
    const ledgerRes = await client.query(
      `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
       VALUES ($1, $2, $3, 'REFUND', $4)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [token.user_id, token.id, depositAmount, `refund-${token.id}`]
    );
    if (ledgerRes.rowCount > 0) {
      await client.query(
        `UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2`,
        [depositAmount, token.user_id]
      );
    }
    await client.query('COMMIT');
    emitShopEvent(token.shop_id, 'queue:updated', { type: 'TOKEN_COMPLETED', tokenId: token.id });

    return res.json({
      verifiedQr: true,
      message: `QR verified! Token #${token.token_number} checked in & ₹${depositAmount} refunded.`,
      cancelledNoShowTimer: cancelledJob,
      tokenId: token.id,
      status: 'COMPLETED',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Tokens] checkin-qr error:', err);
    return res.status(500).json({ error: 'QR check-in failed' });
  } finally {
    client.release();
  }
});

// POST /api/tokens/:id/call (VENDOR)
// Sets status='CALLED', called_at=NOW(), and schedules a 5-min delayed BullMQ no-show job
router.post('/:id/call', authenticate, requireRole('VENDOR'), async (req, res) => {
  const tokenId = req.params.id;
  const counterLabel = String(req.body?.counterLabel || 'Counter 1').trim().slice(0, 40);
  try {
    const updateRes = await query(
      `UPDATE tokens t
       SET status = 'CALLED',
           called_at = NOW(),
           grace_until = NOW() + ($2::text || ' milliseconds')::interval,
           counter_label = $3
       FROM shops s
       WHERE t.id = $1 AND t.shop_id = s.id AND s.owner_id = $4 AND t.status = 'WAITING'
       RETURNING t.id, t.shop_id, t.user_id, t.token_number, t.status, t.called_at, t.grace_until, t.counter_label`,
      [tokenId, DEFAULT_GRACE_MS, counterLabel, req.user.userId]
    );

    if (updateRes.rows.length === 0) {
      return res.status(403).json({
        error: 'Token not found, not WAITING, or belongs to another vendor shop',
      });
    }

    const token = updateRes.rows[0];
    await scheduleNoShowJob(token.id, DEFAULT_GRACE_MS);
    emitShopEvent(token.shop_id, 'queue:updated', {
      type: 'TOKEN_CALLED',
      tokenId: token.id,
      tokenNumber: token.token_number,
    });

    // Fire-and-forget email alert if customer enabled emailAlertsEnabled
    query(
      `SELECT u.email, u.name, u.email_alerts_enabled, s.name AS shop_name
       FROM users u JOIN shops s ON s.id = $2 WHERE u.id = $1`,
      [token.user_id, token.shop_id]
    )
      .then((info) => {
        const row = info.rows[0];
        if (row?.email_alerts_enabled) {
          sendQueueEmail({
            to: row.email,
            subject: `BasFive: Token #${token.token_number} Called!`,
            text: `Hi ${row.name}, your token #${token.token_number} at ${row.shop_name} has been called. You have ${Math.round(
              DEFAULT_GRACE_MS / 60000
            )} minutes to check in.`,
          }).catch(() => {});
        }
      })
      .catch(() => {});

    return res.json({
      message: `Token #${token.token_number} called. ${Math.round(
        DEFAULT_GRACE_MS / 1000
      )}s grace timer started.`,
      gracePeriodMs: DEFAULT_GRACE_MS,
      token,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid token ID format (expected UUID)' });
    }
    console.error('[Tokens] call error:', err);
    return res.status(500).json({ error: 'Failed to call token' });
  }
});

// POST /api/tokens/:id/extend (CUSTOMER)
// One-tap +3 min grace extension — reschedules the delayed BullMQ no-show job
const EXTEND_MS = 3 * 60 * 1000;
router.post('/:id/extend', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  const tokenId = req.params.id;
  try {
    const tokenRes = await query(
      `SELECT id, shop_id, user_id, token_number, status, called_at, grace_extended, grace_until
       FROM tokens
       WHERE id = $1 AND user_id = $2`,
      [tokenId, req.user.userId]
    );
    if (tokenRes.rows.length === 0) {
      return res.status(404).json({ error: 'Token not found' });
    }
    const token = tokenRes.rows[0];
    if (token.status !== 'CALLED') {
      return res.status(400).json({ error: 'You can only extend a token that is currently CALLED' });
    }
    if (token.grace_extended) {
      return res.status(409).json({ error: 'Grace extension already used once for this token' });
    }

    const baseTime = token.grace_until
      ? Math.max(Date.now(), new Date(token.grace_until).getTime())
      : Math.max(Date.now(), new Date(token.called_at).getTime() + DEFAULT_GRACE_MS);
    const newGraceUntil = new Date(baseTime + EXTEND_MS);
    const delayMs = Math.max(5000, newGraceUntil.getTime() - Date.now());

    await query(
      `UPDATE tokens
       SET grace_extended = TRUE, grace_until = $1
       WHERE id = $2`,
      [newGraceUntil.toISOString(), token.id]
    );

    // Reschedule persistent BullMQ delayed job with the extended remaining time
    await scheduleNoShowJob(token.id, delayMs);
    emitShopEvent(token.shop_id, 'queue:updated', {
      type: 'TOKEN_EXTENDED',
      tokenId: token.id,
      graceUntil: newGraceUntil.toISOString(),
    });

    return res.json({
      message: `Added +3 mins to Token #${token.token_number}!`,
      graceUntil: newGraceUntil.toISOString(),
      graceExtended: true,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid token ID format (expected UUID)' });
    }
    console.error('[Tokens] extend error:', err);
    return res.status(500).json({ error: 'Failed to extend grace timer' });
  }
});

// POST /api/tokens/:id/checkin (VENDOR)
// Cancels the BullMQ no-show job, marks COMPLETED, and refunds the deposit atomically
router.post('/:id/checkin', authenticate, requireRole('VENDOR'), async (req, res) => {
  const tokenId = req.params.id;
  const client = await getClient();

  try {
    // Cancel pending delayed job first (best effort)
    const cancelledJob = await cancelNoShowJob(tokenId).catch((err) => {
      console.warn('[Tokens] Could not cancel BullMQ job:', err.message);
      return false;
    });

    await client.query('BEGIN');

    const tokenRes = await client.query(
      `SELECT t.id, t.user_id, t.shop_id, t.token_number, t.status, s.deposit_amount, s.owner_id
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       WHERE t.id = $1
       FOR UPDATE OF t`,
      [tokenId]
    );

    if (tokenRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token not found' });
    }

    const token = tokenRes.rows[0];
    if (token.owner_id !== req.user.userId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Access denied: you do not own this shop' });
    }
    if (!['WAITING', 'CALLED'].includes(token.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Cannot check in token with status ${token.status}`,
      });
    }

    await client.query(
      `UPDATE tokens
       SET status = 'COMPLETED',
           called_at = COALESCE(called_at, NOW()),
           completed_at = NOW()
       WHERE id = $1`,
      [token.id]
    );

    const depositAmount = Number(token.deposit_amount);
    const refundKey = `refund-${token.id}`;

    // Idempotent refund insert + conditional wallet credit
    const ledgerRes = await client.query(
      `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
       VALUES ($1, $2, $3, 'REFUND', $4)
       ON CONFLICT (idempotency_key) DO NOTHING
       RETURNING id`,
      [token.user_id, token.id, depositAmount, refundKey]
    );

    if (ledgerRes.rowCount > 0) {
      await client.query(
        `UPDATE users
         SET wallet_balance = wallet_balance + $1
         WHERE id = $2`,
        [depositAmount, token.user_id]
      );
    }

    await client.query('COMMIT');
    emitShopEvent(token.shop_id, 'queue:updated', { type: 'TOKEN_COMPLETED', tokenId: token.id });

    // Fire-and-forget refund receipt email
    query(
      `SELECT u.email, u.name, u.email_alerts_enabled, s.name AS shop_name
       FROM users u JOIN shops s ON s.id = $2 WHERE u.id = $1`,
      [token.user_id, token.shop_id]
    )
      .then((info) => {
        const row = info.rows[0];
        if (row?.email_alerts_enabled) {
          sendQueueEmail({
            to: row.email,
            subject: `BasFive: ₹${depositAmount} Refunded (Token #${token.token_number})`,
            text: `Hi ${row.name}, thanks for checking in at ${row.shop_name}. Your ₹${depositAmount} token deposit has been refunded to your BasFive wallet.`,
          }).catch(() => {});
        }
      })
      .catch(() => {});

    await invalidateShopsCache();
    return res.json({
      message: `Token #${token.token_number} checked in. Rs ${depositAmount} deposit refunded.`,
      cancelledNoShowTimer: cancelledJob,
      tokenId: token.id,
      status: 'COMPLETED',
      refundedAmount: depositAmount,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid token ID format (expected UUID)' });
    }
    console.error('[Tokens] checkin error:', err);
    return res.status(500).json({ error: 'Failed to check in token' });
  } finally {
    client.release();
  }
});

// POST /api/tokens/:id/cancel (CUSTOMER)
// Allows a customer to voluntarily cancel a WAITING token before being called and receive a full CANCEL_REFUND.
router.post('/:id/cancel', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  const tokenId = req.params.id;
  const client = await getClient();

  try {
    await client.query('BEGIN');

    const tRes = await client.query(
      `SELECT t.id, t.shop_id, t.user_id, t.token_number, t.status, s.deposit_amount, s.name AS shop_name
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       WHERE t.id = $1
       FOR UPDATE OF t`,
      [tokenId]
    );
    if (tRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token not found' });
    }
    const token = tRes.rows[0];
    if (token.user_id !== req.user.userId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You can only cancel your own token' });
    }
    if (token.status !== 'WAITING') {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Only WAITING tokens can be cancelled (current status: ${token.status})`,
      });
    }

    const depositAmount = Number(token.deposit_amount);

    await client.query(
      `UPDATE tokens
       SET status = 'CANCELLED', completed_at = NOW()
       WHERE id = $1`,
      [token.id]
    );

    const walletRes = await client.query(
      `UPDATE users
       SET wallet_balance = wallet_balance + $1
       WHERE id = $2
       RETURNING wallet_balance`,
      [depositAmount, token.user_id]
    );

    await client.query(
      `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
       VALUES ($1, $2, $3, 'CANCEL_REFUND', $4)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [token.user_id, token.id, depositAmount, `cancel-${token.id}`]
    );

    await client.query('COMMIT');
    await cancelNoShowJob(token.id).catch(() => {});
    await invalidateShopsCache();
    emitShopEvent(token.shop_id, 'queue:updated', {
      shopId: token.shop_id,
      tokenId: token.id,
      status: 'CANCELLED',
    });

    return res.json({
      message: `Token #${token.token_number} cancelled. Rs ${depositAmount} refunded to your wallet.`,
      tokenId: token.id,
      status: 'CANCELLED',
      refundedAmount: depositAmount,
      walletBalance: Number(walletRes.rows[0].wallet_balance),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid token ID format (expected UUID)' });
    }
    console.error('[Tokens] cancel error:', err);
    return res.status(500).json({ error: 'Failed to cancel token' });
  } finally {
    client.release();
  }
});

// POST /api/tokens/walkin (VENDOR) - Add a walk-in customer (no phone app required)
router.post('/walkin', authenticate, requireRole('VENDOR'), async (req, res) => {
  const { shopId, name = 'Walk-in Guest', note = '' } = req.body || {};
  if (!shopId) {
    return res.status(400).json({ error: 'shopId is required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const ownerRes = await client.query('SELECT owner_id FROM shops WHERE id = $1', [shopId]);
    if (ownerRes.rows.length === 0 || ownerRes.rows[0].owner_id !== req.user.userId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You can only add walk-ins to your own shop' });
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [shopId]);

    const nextNumRes = await client.query(
      `SELECT COALESCE(MAX(token_number), 0) + 1 AS next_token
       FROM tokens
       WHERE shop_id = $1 AND created_at::date = CURRENT_DATE`,
      [shopId]
    );
    const tokenNumber = Number(nextNumRes.rows[0].next_token);

    // Note: walk-ins use a dedicated guest row if available, or fall back to creating a token owned by vendor
    // (temporarily relaxing duplicate check via separate walk-in guest user per timestamp isn't needed if vendor can add walk-ins)
    const guestEmail = `walkin-${Date.now()}-${Math.floor(Math.random() * 1000)}@walkin.basfive.local`;
    const guestUser = await client.query(
      `INSERT INTO users (name, email, password_hash, role, wallet_balance)
       VALUES ($1, $2, 'walkin-disabled', 'CUSTOMER', 0)
       RETURNING id`,
      [String(name || 'Walk-in Guest').trim().slice(0, 100), guestEmail]
    );

    const tRes = await client.query(
      `INSERT INTO tokens (shop_id, user_id, token_number, status, scheduled_slot)
       VALUES ($1, $2, $3, 'WAITING', $4)
       RETURNING id, token_number, status, created_at`,
      [shopId, guestUser.rows[0].id, tokenNumber, note ? String(note).slice(0, 40) : 'Walk-in']
    );

    await client.query('COMMIT');
    await invalidateShopsCache();
    emitShopEvent(shopId, 'queue:updated', {
      shopId,
      tokenId: tRes.rows[0].id,
      status: 'WAITING',
    });

    return res.status(201).json({
      message: `Walk-in token #${tokenNumber} added for ${name || 'Walk-in Guest'}.`,
      token: tRes.rows[0],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Tokens] walkin error:', err);
    return res.status(500).json({ error: 'Failed to add walk-in token' });
  } finally {
    client.release();
  }
});

// POST /api/tokens/:id/skip (VENDOR) - Manually mark a WAITING or CALLED token as SKIPPED
router.post('/:id/skip', authenticate, requireRole('VENDOR'), async (req, res) => {
  const tokenId = req.params.id;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const tRes = await client.query(
      `SELECT t.id, t.shop_id, t.user_id, t.token_number, t.status, s.deposit_amount, s.owner_id
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       WHERE t.id = $1 FOR UPDATE OF t`,
      [tokenId]
    );
    if (tRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Token not found' });
    }
    const token = tRes.rows[0];
    if (token.owner_id !== req.user.userId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Access denied: you do not own this shop' });
    }
    if (!['WAITING', 'CALLED'].includes(token.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Cannot skip token in status ${token.status}` });
    }

    await client.query(
      `UPDATE tokens SET status = 'SKIPPED', completed_at = NOW() WHERE id = $1`,
      [token.id]
    );

    if (token.status === 'CALLED') {
      await client.query(
        `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
         VALUES ($1, $2, $3, 'NO_SHOW_PENALTY', $4)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [token.user_id, token.id, Number(token.deposit_amount), `noshow-${token.id}`]
      );
    }

    await client.query('COMMIT');
    await cancelNoShowJob(token.id).catch(() => {});
    await invalidateShopsCache();
    emitShopEvent(token.shop_id, 'queue:updated', {
      shopId: token.shop_id,
      tokenId: token.id,
      status: 'SKIPPED',
    });

    return res.json({
      message: `Token #${token.token_number} marked as skipped.`,
      tokenId: token.id,
      status: 'SKIPPED',
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Tokens] skip error:', err);
    return res.status(500).json({ error: 'Failed to skip token' });
  } finally {
    client.release();
  }
});

// POST /api/tokens/:id/recall (VENDOR) - Recall a SKIPPED token back to WAITING
router.post('/:id/recall', authenticate, requireRole('VENDOR'), async (req, res) => {
  const tokenId = req.params.id;
  try {
    const tRes = await query(
      `UPDATE tokens t
       SET status = 'WAITING', called_at = NULL, completed_at = NULL
       FROM shops s
       WHERE t.id = $1 AND t.shop_id = s.id AND s.owner_id = $2 AND t.status = 'SKIPPED'
       RETURNING t.id, t.shop_id, t.token_number, t.status`,
      [tokenId, req.user.userId]
    );
    if (tRes.rows.length === 0) {
      return res.status(404).json({ error: 'Only SKIPPED tokens can be recalled' });
    }
    const token = tRes.rows[0];
    await invalidateShopsCache();
    emitShopEvent(token.shop_id, 'queue:updated', {
      shopId: token.shop_id,
      tokenId: token.id,
      status: 'WAITING',
    });
    return res.json({
      message: `Token #${token.token_number} recalled back to the queue!`,
      token,
    });
  } catch (err) {
    console.error('[Tokens] recall error:', err);
    return res.status(500).json({ error: 'Failed to recall token' });
  }
});

module.exports = router;
