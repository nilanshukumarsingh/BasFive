const express = require('express');
const { query } = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { invalidateShopsCache } = require('../utils/cache');
const { emitShopEvent } = require('../services/socket');
const { sendQueueEmail } = require('../services/email');

const router = express.Router();

// Every route under /api/admin requires a valid ADMIN JWT
router.use(authenticate, requireRole('ADMIN'));

async function logAdminAction(adminId, action, targetType, targetId, reason = '') {
  await query(
    `INSERT INTO admin_audit_logs (admin_id, action, target_type, target_id, reason)
     VALUES ($1, $2, $3, $4, $5)`,
    [adminId, action, targetType, String(targetId), String(reason || '').slice(0, 280)]
  ).catch(() => {});
}

// GET /api/admin/overview - Platform-wide KPIs
router.get('/overview', async (_req, res) => {
  try {
    const [usersRes, shopsRes, tokensRes, ledgerRes] = await Promise.all([
      query(`SELECT
               COUNT(*)::int AS total_users,
               COUNT(*) FILTER (WHERE role = 'VENDOR')::int AS total_vendors,
               COUNT(*) FILTER (WHERE is_suspended = TRUE)::int AS suspended_users
             FROM users`),
      query(`SELECT
               COUNT(*)::int AS total_shops,
               COUNT(*) FILTER (WHERE verification_status = 'APPROVED')::int AS approved_shops,
               COUNT(*) FILTER (WHERE verification_status = 'PENDING')::int AS pending_shops,
               COUNT(*) FILTER (WHERE verification_status = 'SUSPENDED')::int AS suspended_shops
             FROM shops`),
      query(`SELECT
               COUNT(*) FILTER (WHERE status IN ('WAITING','CALLED'))::int AS active_tokens,
               COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_tokens,
               COUNT(*) FILTER (WHERE status = 'SKIPPED')::int AS skipped_tokens
             FROM tokens`),
      query(`SELECT
               COALESCE(SUM(amount) FILTER (WHERE type IN ('REFUND','CANCEL_REFUND')), 0)::numeric AS total_refunded,
               COALESCE(SUM(amount) FILTER (WHERE type = 'NO_SHOW_PENALTY'), 0)::numeric AS total_forfeited
             FROM ledger_transactions`),
    ]);
    return res.json({
      users: usersRes.rows[0],
      shops: shopsRes.rows[0],
      tokens: tokensRes.rows[0],
      ledger: {
        totalRefunded: Number(ledgerRes.rows[0].total_refunded || 0),
        totalForfeited: Number(ledgerRes.rows[0].total_forfeited || 0),
      },
    });
  } catch (err) {
    console.error('[Admin] overview error:', err);
    return res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

// GET /api/admin/shops?status=PENDING
router.get('/shops', async (req, res) => {
  try {
    const status = String(req.query.status || '').trim().toUpperCase();
    const valid = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];
    const hasFilter = valid.includes(status);

    const result = await query(
      `SELECT s.id, s.name, s.category, s.avg_service_mins, s.deposit_amount,
              s.is_open, s.verification_status, s.rejection_reason, s.verified_at, s.created_at,
              u.name AS owner_name, u.email AS owner_email,
              COUNT(DISTINCT t.id) FILTER (WHERE t.status IN ('WAITING','CALLED'))::int AS active_count
       FROM shops s
       JOIN users u ON u.id = s.owner_id
       LEFT JOIN tokens t ON t.shop_id = s.id
       ${hasFilter ? 'WHERE s.verification_status = $1' : ''}
       GROUP BY s.id, u.name, u.email
       ORDER BY
         CASE s.verification_status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
         s.created_at DESC`,
      hasFilter ? [status] : []
    );

    return res.json({
      shops: result.rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        avgServiceMins: r.avg_service_mins,
        depositAmount: Number(r.deposit_amount),
        isOpen: r.is_open,
        verificationStatus: r.verification_status,
        rejectionReason: r.rejection_reason || null,
        verifiedAt: r.verified_at,
        ownerName: r.owner_name,
        ownerEmail: r.owner_email,
        activeCount: r.active_count,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.error('[Admin] shops error:', err);
    return res.status(500).json({ error: 'Failed to load shops' });
  }
});

// PATCH /api/admin/shops/:id/verify
router.patch('/shops/:id/verify', async (req, res) => {
  const shopId = req.params.id;
  const action = String(req.body?.action || '').trim().toUpperCase();
  const reason = String(req.body?.reason || '').trim().slice(0, 280);

  const STATUS_MAP = {
    APPROVE: 'APPROVED',
    REJECT: 'REJECTED',
    SUSPEND: 'SUSPENDED',
  };
  const nextStatus = STATUS_MAP[action];
  if (!nextStatus) {
    return res.status(400).json({ error: 'action must be APPROVE, REJECT, or SUSPEND' });
  }

  try {
    const upd = await query(
      `UPDATE shops
       SET verification_status = $1,
           verified_at = NOW(),
           verified_by = $2,
           rejection_reason = $3,
           is_open = CASE WHEN $1 = 'APPROVED' THEN TRUE ELSE FALSE END
       WHERE id = $4
       RETURNING id, name, owner_id, verification_status`,
      [nextStatus, req.user.userId, nextStatus === 'APPROVED' ? null : reason || null, shopId]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ error: 'Shop not found' });
    }
    const shop = upd.rows[0];
    await logAdminAction(req.user.userId, `SHOP_${action}`, 'SHOP', shop.id, reason);
    await invalidateShopsCache();
    emitShopEvent(shop.id, 'queue:updated', { type: 'VERIFICATION_UPDATED', status: nextStatus });

    // Notify vendor owner by email (best effort)
    query('SELECT email, name FROM users WHERE id = $1', [shop.owner_id])
      .then((uRes) => {
        const owner = uRes.rows[0];
        if (owner?.email) {
          sendQueueEmail({
            to: owner.email,
            subject: `BasFive: ${shop.name} is now ${nextStatus}`,
            text: `Hi ${owner.name}, your shop "${shop.name}" status was updated to ${nextStatus}.${reason ? ` Reason: ${reason}` : ''}`,
          }).catch(() => {});
        }
      })
      .catch(() => {});

    return res.json({
      message: `${shop.name} marked ${nextStatus}.`,
      shop,
    });
  } catch (err) {
    console.error('[Admin] verify shop error:', err);
    return res.status(500).json({ error: 'Failed to verify shop' });
  }
});

// GET /api/admin/users?q=
router.get('/users', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const result = q
      ? await query(
          `SELECT id, name, email, role, wallet_balance, is_suspended, created_at
           FROM users
           WHERE name ILIKE $1 OR email ILIKE $1
           ORDER BY created_at DESC LIMIT 80`,
          [`%${q}%`]
        )
      : await query(
          `SELECT id, name, email, role, wallet_balance, is_suspended, created_at
           FROM users
           ORDER BY created_at DESC LIMIT 80`
        );

    return res.json({
      users: result.rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        walletBalance: Number(u.wallet_balance || 0),
        isSuspended: Boolean(u.is_suspended),
        createdAt: u.created_at,
      })),
    });
  } catch (err) {
    console.error('[Admin] users error:', err);
    return res.status(500).json({ error: 'Failed to load users' });
  }
});

// PATCH /api/admin/users/:id/suspend
router.patch('/users/:id/suspend', async (req, res) => {
  const targetId = req.params.id;
  const suspend = Boolean(req.body?.suspend);
  const reason = String(req.body?.reason || '').trim().slice(0, 280);

  if (targetId === req.user.userId) {
    return res.status(400).json({ error: 'You cannot suspend your own admin account.' });
  }

  try {
    const upd = await query(
      `UPDATE users
       SET is_suspended = $1,
           refresh_token_hash = CASE WHEN $1 THEN NULL ELSE refresh_token_hash END
       WHERE id = $2
       RETURNING id, name, email, is_suspended`,
      [suspend, targetId]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const u = upd.rows[0];
    await logAdminAction(
      req.user.userId,
      suspend ? 'USER_SUSPEND' : 'USER_RESTORE',
      'USER',
      u.id,
      reason
    );
    return res.json({
      message: `${u.name} ${suspend ? 'suspended' : 'restored'}.`,
      user: u,
    });
  } catch (err) {
    console.error('[Admin] suspend error:', err);
    return res.status(500).json({ error: 'Failed to update user status' });
  }
});

// DELETE /api/admin/reviews/:id
router.delete('/reviews/:id', async (req, res) => {
  try {
    const del = await query('DELETE FROM reviews WHERE id = $1 RETURNING id, shop_id', [req.params.id]);
    if (del.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }
    await logAdminAction(req.user.userId, 'REVIEW_DELETE', 'REVIEW', req.params.id, 'Moderation');
    await invalidateShopsCache();
    return res.json({ message: 'Review removed.' });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to delete review' });
  }
});

// GET /api/admin/audit-logs
router.get('/audit-logs', async (_req, res) => {
  try {
    const rows = await query(
      `SELECT l.id, l.action, l.target_type, l.target_id, l.reason, l.created_at,
              u.name AS admin_name, u.email AS admin_email
       FROM admin_audit_logs l
       JOIN users u ON u.id = l.admin_id
       ORDER BY l.created_at DESC
       LIMIT 100`
    );
    return res.json({ logs: rows.rows });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

module.exports = router;
