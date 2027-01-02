const express = require('express');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { query } = require('../config/db');
const { authenticate, requireRole, ACCESS_SECRET } = require('../middleware/auth');
const { emitShopEvent } = require('../services/socket');
const { DEFAULT_GRACE_MS } = require('../queues/noShowQueue');
const {
  SHOPS_CACHE_KEY,
  cacheGet,
  cacheSet,
  invalidateShopsCache,
} = require('../utils/cache');

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(280).optional(),
  tokenId: z.string().uuid().optional(),
});

const router = express.Router();

// GET /api/shops?q=
// Uses Redis cache (20s TTL) + PostgreSQL GIN Full-Text Search with ILIKE fallback + ratings
router.get('/', async (req, res) => {
  try {
    const q = (req.query.q || '').toString().trim();

    if (!q) {
      const cached = await cacheGet(SHOPS_CACHE_KEY);
      if (cached) {
        return res.json({ shops: cached, cached: true });
      }
    }

    let result;
    if (q) {
      result = await query(
        `SELECT s.id, s.name, s.category, s.avg_service_mins, s.deposit_amount,
                s.services_and_policy, s.is_open, s.lat, s.lng, s.created_at,
                COUNT(DISTINCT t.id) FILTER (WHERE t.status IN ('WAITING', 'CALLED'))::int AS waiting_count,
                ROUND(AVG(r.rating)::numeric, 1) AS avg_rating,
                COUNT(DISTINCT r.id)::int AS review_count
         FROM shops s
         LEFT JOIN tokens t ON t.shop_id = s.id
         LEFT JOIN reviews r ON r.shop_id = s.id
         WHERE s.verification_status = 'APPROVED'
           AND (to_tsvector('english', s.name || ' ' || s.category || ' ' || s.services_and_policy)
               @@ plainto_tsquery('english', $1)
            OR s.name ILIKE $2
            OR s.category ILIKE $2)
         GROUP BY s.id
         ORDER BY waiting_count ASC, s.name ASC`,
        [q, `%${q}%`]
      );
    } else {
      result = await query(
        `SELECT s.id, s.name, s.category, s.avg_service_mins, s.deposit_amount,
                s.services_and_policy, s.is_open, s.lat, s.lng, s.created_at,
                COUNT(DISTINCT t.id) FILTER (WHERE t.status IN ('WAITING', 'CALLED'))::int AS waiting_count,
                ROUND(AVG(r.rating)::numeric, 1) AS avg_rating,
                COUNT(DISTINCT r.id)::int AS review_count
         FROM shops s
         LEFT JOIN tokens t ON t.shop_id = s.id
         LEFT JOIN reviews r ON r.shop_id = s.id
         WHERE s.verification_status = 'APPROVED'
         GROUP BY s.id
         ORDER BY s.name ASC`
      );
    }

    const shops = result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      avgServiceMins: row.avg_service_mins,
      depositAmount: Number(row.deposit_amount),
      servicesAndPolicy: row.services_and_policy,
      isOpen: row.is_open,
      lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
      lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
      waitingCount: row.waiting_count,
      estimatedWaitMins: row.waiting_count * row.avg_service_mins,
      avgRating: row.avg_rating !== null && row.avg_rating !== undefined ? Number(row.avg_rating) : null,
      reviewCount: row.review_count || 0,
    }));

    if (!q) {
      await cacheSet(SHOPS_CACHE_KEY, shops, 20);
    }

    return res.json({ shops, cached: false });
  } catch (err) {
    console.error('[Shops] list error:', err);
    return res.status(500).json({ error: 'Failed to fetch shops' });
  }
});

// GET /api/shops/mine (VENDOR) - Strict multi-tenant isolation: ONLY return shops owned by the logged-in vendor
router.get('/mine', authenticate, requireRole('VENDOR'), async (req, res) => {
  try {
    const result = await query(
      `SELECT s.id, s.name, s.category, s.avg_service_mins, s.deposit_amount,
              s.services_and_policy, s.is_open, s.lat, s.lng, s.created_at,
              COUNT(DISTINCT t.id) FILTER (WHERE t.status IN ('WAITING', 'CALLED'))::int AS waiting_count,
              ROUND(AVG(r.rating)::numeric, 1) AS avg_rating,
              COUNT(DISTINCT r.id)::int AS review_count
       FROM shops s
       LEFT JOIN tokens t ON t.shop_id = s.id
       LEFT JOIN reviews r ON r.shop_id = s.id
       WHERE s.owner_id = $1
       GROUP BY s.id
       ORDER BY waiting_count DESC, s.name ASC`,
      [req.user.userId]
    );
    return res.json({
      shops: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        category: row.category,
        avgServiceMins: row.avg_service_mins,
        depositAmount: Number(row.deposit_amount),
        servicesAndPolicy: row.services_and_policy,
        isOpen: row.is_open,
        lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
        lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
        waitingCount: row.waiting_count,
        estimatedWaitMins: row.waiting_count * row.avg_service_mins,
        avgRating: row.avg_rating !== null && row.avg_rating !== undefined ? Number(row.avg_rating) : null,
        reviewCount: row.review_count || 0,
      })),
    });
  } catch (err) {
    console.error('[Shops] mine error:', err);
    return res.status(500).json({ error: 'Failed to load your shops' });
  }
});

// GET /api/shops/:id/queue
// Returns active (WAITING, CALLED) tokens for a shop ordered FIFO
router.get('/:id/queue', async (req, res) => {
  try {
    const shopId = req.params.id;
    const shopRes = await query(
      `SELECT id, owner_id, name, category, avg_service_mins, deposit_amount, is_open, paused_until, pause_reason
       FROM shops WHERE id = $1`,
      [shopId]
    );
    if (shopRes.rows.length === 0) {
      return res.status(404).json({ error: 'Shop not found' });
    }

    // Only expose customer PII (phone, avatar, full name) to the owning VENDOR or ADMIN
    let canViewPii = false;
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      try {
        const caller = jwt.verify(authHeader.slice(7).trim(), ACCESS_SECRET);
        if (
          caller.role === 'ADMIN' ||
          (caller.role === 'VENDOR' && caller.userId === shopRes.rows[0].owner_id)
        ) {
          canViewPii = true;
        }
      } catch {
        canViewPii = false;
      }
    }

    const queueRes = await query(
      `SELECT t.id, t.token_number, t.status, t.called_at, t.created_at, t.counter_label,
              u.name AS customer_name, u.id AS user_id,
              u.phone AS customer_phone, u.avatar_url, u.avatar_verified,
              COALESCE((
                SELECT json_agg(json_build_object('name', ti.name, 'price', ti.price, 'mins', ti.mins, 'qty', ti.qty))
                FROM token_items ti
                WHERE ti.token_id = t.id
              ), '[]'::json) AS items
       FROM tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.shop_id = $1
         AND t.status IN ('WAITING', 'CALLED')
       ORDER BY
         CASE WHEN t.status = 'CALLED' THEN 0 ELSE 1 END,
         t.created_at ASC`,
      [shopId]
    );

    return res.json({
      shop: {
        id: shopRes.rows[0].id,
        name: shopRes.rows[0].name,
        category: shopRes.rows[0].category,
        avgServiceMins: shopRes.rows[0].avg_service_mins,
        depositAmount: Number(shopRes.rows[0].deposit_amount),
        isOpen: shopRes.rows[0].is_open,
        pausedUntil: shopRes.rows[0].paused_until,
        pauseReason: shopRes.rows[0].pause_reason,
      },
      gracePeriodMs: DEFAULT_GRACE_MS,
      queue: queueRes.rows.map((row) =>
        canViewPii
          ? {
              id: row.id,
              tokenNumber: row.token_number,
              status: row.status,
              counterLabel: row.counter_label || null,
              customerName: row.customer_name,
              customerPhone: row.customer_phone || null,
              avatarUrl: row.avatar_url || null,
              avatarVerified: Boolean(row.avatar_verified),
              items: Array.isArray(row.items) ? row.items : [],
              userId: row.user_id,
              calledAt: row.called_at,
              createdAt: row.created_at,
            }
          : {
              id: row.id,
              tokenNumber: row.token_number,
              status: row.status,
              counterLabel: row.counter_label || null,
              customerName: `Guest #${row.token_number}`,
              calledAt: row.called_at,
              createdAt: row.created_at,
            }
      ),
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID format (expected UUID)' });
    }
    console.error('[Shops] queue error:', err);
    return res.status(500).json({ error: 'Failed to fetch queue' });
  }
});

// PATCH /api/shops/:id (VENDOR) - Edit custom deposit, avg service time, and menu/policy text
router.patch('/:id', authenticate, requireRole('VENDOR'), async (req, res) => {
  try {
    const shopId = req.params.id;
    const { name, depositAmount, avgServiceMins, servicesAndPolicy, isOpen } = req.body || {};
    const updates = [];
    const params = [];

    if (name !== undefined && String(name).trim().length >= 2) {
      params.push(String(name).trim().slice(0, 160));
      updates.push(`name = $${params.length}`);
    }
    if (depositAmount !== undefined) {
      const dep = Number(depositAmount);
      if (!Number.isFinite(dep) || dep < 0 || dep > 2000) {
        return res.status(400).json({ error: 'Deposit must be between ₹0 and ₹2,000' });
      }
      params.push(Math.round(dep * 100) / 100);
      updates.push(`deposit_amount = $${params.length}`);
    }
    if (avgServiceMins !== undefined) {
      const mins = Math.round(Number(avgServiceMins));
      if (!Number.isFinite(mins) || mins < 1 || mins > 180) {
        return res.status(400).json({ error: 'Avg service time must be between 1 and 180 mins' });
      }
      params.push(mins);
      updates.push(`avg_service_mins = $${params.length}`);
    }
    if (servicesAndPolicy !== undefined) {
      params.push(String(servicesAndPolicy).trim());
      updates.push(`services_and_policy = $${params.length}`);
    }
    if (typeof isOpen === 'boolean') {
      params.push(isOpen);
      updates.push(`is_open = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid shop fields provided' });
    }

    params.push(shopId, req.user.userId);
    const updated = await query(
      `UPDATE shops
       SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND owner_id = $${params.length}
       RETURNING id, name, category, avg_service_mins, deposit_amount, services_and_policy, is_open`,
      params
    );

    if (updated.rows.length === 0) {
      return res.status(403).json({ error: 'Shop not found or you do not own this shop' });
    }

    await invalidateShopsCache();

    const r = updated.rows[0];
    emitShopEvent(shopId, 'queue:updated', { type: 'SHOP_UPDATED' });
    return res.json({
      message: 'Shop menu & deposit updated!',
      shop: {
        id: r.id,
        name: r.name,
        category: r.category,
        avgServiceMins: r.avg_service_mins,
        depositAmount: Number(r.deposit_amount),
        servicesAndPolicy: r.services_and_policy,
        isOpen: r.is_open,
      },
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID format' });
    }
    console.error('[Shops] update error:', err);
    return res.status(500).json({ error: 'Failed to update shop' });
  }
});

// POST /api/shops/:id/pause (VENDOR) - Break mode (minutes: 0 resumes immediately)
router.post('/:id/pause', authenticate, requireRole('VENDOR'), async (req, res) => {
  try {
    const shopId = req.params.id;
    const minutes = Math.max(0, Math.min(180, Number(req.body?.minutes) || 0));
    const reason = String(req.body?.reason || 'Short break').trim().slice(0, 120);

    const updateRes =
      minutes > 0
        ? await query(
            `UPDATE shops
             SET paused_until = NOW() + ($2::text || ' minutes')::interval,
                 pause_reason = $3
             WHERE id = $1 AND owner_id = $4
             RETURNING id, paused_until, pause_reason`,
            [shopId, minutes, reason, req.user.userId]
          )
        : await query(
            `UPDATE shops
             SET paused_until = NULL, pause_reason = NULL
             WHERE id = $1 AND owner_id = $2
             RETURNING id, paused_until, pause_reason`,
            [shopId, req.user.userId]
          );

    if (updateRes.rows.length === 0) {
      return res.status(403).json({ error: 'Shop not found or you do not own this shop' });
    }

    const row = updateRes.rows[0];
    emitShopEvent(shopId, 'queue:updated', {
      type: minutes > 0 ? 'SHOP_PAUSED' : 'SHOP_RESUMED',
      pausedUntil: row.paused_until,
      pauseReason: row.pause_reason,
    });

    return res.json({
      message: minutes > 0 ? `Queue paused for ${minutes} mins.` : 'Queue resumed!',
      pausedUntil: row.paused_until,
      pauseReason: row.pause_reason,
    });
  } catch (err) {
    console.error('[Shops] pause error:', err);
    return res.status(500).json({ error: 'Failed to toggle pause mode' });
  }
});

// GET /api/shops/:id/analytics
// Reads from the PostgreSQL shop_hourly_wait_analytics view
router.get('/:id/analytics', async (req, res) => {
  try {
    const shopId = req.params.id;
    const analyticsRes = await query(
      `SELECT shop_id, hour_bucket, total_served, avg_wait_minutes
       FROM shop_hourly_wait_analytics
       WHERE shop_id = $1
       ORDER BY hour_bucket DESC
       LIMIT 24`,
      [shopId]
    );

    return res.json({
      analytics: analyticsRes.rows.map((row) => ({
        hourBucket: row.hour_bucket,
        totalServed: Number(row.total_served),
        avgWaitMinutes: row.avg_wait_minutes !== null ? Number(row.avg_wait_minutes) : 0,
      })),
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID format (expected UUID)' });
    }
    console.error('[Shops] analytics error:', err);
    return res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

/**
 * Generates a grounded offline fallback answer strictly from retrieved DB context
 * so demos work cleanly even without an external LLM API key.
 */
function buildOfflineRagAnswer(shop, waitingCount, question) {
  const q = question.toLowerCase();
  const estWait = waitingCount * shop.avg_service_mins;
  const sentences = shop.services_and_policy
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (q.includes('wait') || q.includes('long') || q.includes('queue') || q.includes('time')) {
    return `${shop.name} currently has ${waitingCount} active token(s) in line. With an average service time of ${shop.avg_service_mins} mins, your estimated wait is about ${estWait} mins. ${sentences.find((s) => s.toLowerCase().includes('timing')) || ''}`.trim();
  }

  if (q.includes('late') || q.includes('skip') || q.includes('miss') || q.includes('policy') || q.includes('deposit') || q.includes('refund')) {
    const policyMatches = sentences.filter((s) =>
      /policy|grace|deposit|refund|skip|5-minute|5 minute|forfeit/i.test(s)
    );
    return (
      policyMatches.join(' ') ||
      `Deposit is Rs ${Number(shop.deposit_amount)} (refundable on check-in). Grace window after being called is 5 minutes.`
    );
  }

  // Keyword overlap scoring across sentences in services_and_policy
  const terms = q
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = sentences
    .map((sentence) => {
      const lower = sentence.toLowerCase();
      const score = terms.reduce((acc, term) => acc + (lower.includes(term) ? 1 : 0), 0);
      return { sentence, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    return `${scored.slice(0, 2).map((s) => s.sentence).join(' ')} (Live queue: ${waitingCount} waiting, ~${estWait} mins est.)`;
  }

  return `Based on ${shop.name}'s official info: ${shop.services_and_policy} (Live queue: ${waitingCount} waiting, ~${estWait} mins est.)`;
}

// POST /api/shops/:id/ask (RAG Endpoint)
// Retrieves live shop context + waiting count from PostgreSQL, then queries Gemini/OpenAI or offline fallback
router.post('/:id/ask', async (req, res) => {
  try {
    const shopId = req.params.id;
    const question = (req.body?.question || '').toString().trim();

    if (!question) {
      return res.status(400).json({ error: 'question is required' });
    }

    const shopRes = await query(
      `SELECT s.id, s.name, s.category, s.avg_service_mins, s.deposit_amount, s.services_and_policy,
              COUNT(t.id) FILTER (WHERE t.status IN ('WAITING', 'CALLED'))::int AS waiting_count
       FROM shops s
       LEFT JOIN tokens t ON t.shop_id = s.id
       WHERE s.id = $1
       GROUP BY s.id`,
      [shopId]
    );

    if (shopRes.rows.length === 0) {
      return res.status(404).json({ error: 'Shop not found' });
    }

    const shop = shopRes.rows[0];
    const waitingCount = shop.waiting_count;
    const context = [
      `Shop Name: ${shop.name} (${shop.category})`,
      `Current Active Queue: ${waitingCount} customer(s) (~${waitingCount * shop.avg_service_mins} mins estimated wait)`,
      `Average Service Time: ${shop.avg_service_mins} mins`,
      `Token Deposit: Rs ${Number(shop.deposit_amount)}`,
      `Official Services & Policy: ${shop.services_and_policy}`,
    ].join('\n');

    const systemPrompt =
      'You are the BasFive AI shop assistant. Answer the customer question concisely and ONLY using the retrieved shop context below. Do not invent prices or policies.';

    let answer = null;
    let source = 'offline-rag-fallback';

    // Support temporary user-provided Gemini key via X-Gemini-Key header (never saved/logged)
    const userGeminiKey = (req.headers['x-gemini-key'] || '').toString().trim();
    const activeGeminiKey = userGeminiKey || process.env.GEMINI_API_KEY;

    // Optional Gemini API call
    if (!answer && activeGeminiKey) {
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
            activeGeminiKey
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: `${systemPrompt}\n\nCONTEXT:\n${context}\n\nQUESTION: ${question}` },
                  ],
                },
              ],
            }),
          }
        );
        if (geminiRes.ok) {
          const data = await geminiRes.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            answer = text.trim();
            source = 'gemini-2.0-flash';
          }
        }
      } catch (err) {
        console.warn('[RAG] Gemini request failed, falling back:', err.message);
      }
    }

    // Optional OpenAI API call
    if (!answer && process.env.OPENAI_API_KEY) {
      try {
        const oaRes = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: `${systemPrompt}\n\nCONTEXT:\n${context}` },
              { role: 'user', content: question },
            ],
            max_tokens: 200,
          }),
        });
        if (oaRes.ok) {
          const data = await oaRes.json();
          const text = data?.choices?.[0]?.message?.content;
          if (text) {
            answer = text.trim();
            source = 'openai-gpt-4o-mini';
          }
        }
      } catch (err) {
        console.warn('[RAG] OpenAI request failed, falling back:', err.message);
      }
    }

    if (!answer) {
      answer = buildOfflineRagAnswer(shop, waitingCount, question);
    }

    return res.json({
      answer,
      source,
      contextUsed: {
        shopName: shop.name,
        waitingCount,
        avgServiceMins: shop.avg_service_mins,
      },
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID format (expected UUID)' });
    }
    console.error('[Shops] ask error:', err);
    return res.status(500).json({ error: 'Failed to answer question' });
  }
});

// POST /api/shops (VENDOR) - Create a new shop
router.post('/', authenticate, requireRole('VENDOR'), async (req, res) => {
  try {
    const {
      name,
      category = 'Salon',
      avgServiceMins = 10,
      depositAmount = 20,
      servicesAndPolicy = 'Services: General Service Rs 100 (10 mins). Policy: 5-minute grace window after token is called.',
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Shop name is required (at least 2 characters).' });
    }

    const ins = await query(
      `INSERT INTO shops (owner_id, name, category, avg_service_mins, deposit_amount, services_and_policy, is_open)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE)
       RETURNING id, name, category, avg_service_mins, deposit_amount, services_and_policy, is_open, created_at`,
      [
        req.user.userId,
        cleanName.slice(0, 160),
        String(category || 'Salon').trim().slice(0, 80),
        Math.max(1, Math.min(180, Math.round(Number(avgServiceMins) || 10))),
        Math.max(0, Math.min(5000, Number(depositAmount) || 20)),
        String(servicesAndPolicy || '').trim(),
      ]
    );
    await invalidateShopsCache();
    const row = ins.rows[0];
    return res.status(201).json({
      message: `${row.name} created successfully`,
      shop: {
        id: row.id,
        name: row.name,
        category: row.category,
        avgServiceMins: row.avg_service_mins,
        depositAmount: Number(row.deposit_amount),
        servicesAndPolicy: row.services_and_policy,
        isOpen: row.is_open,
        waitingCount: 0,
        estimatedWaitMins: 0,
        avgRating: null,
        reviewCount: 0,
      },
    });
  } catch (err) {
    console.error('[Shops] create error:', err);
    return res.status(500).json({ error: 'Failed to create shop' });
  }
});

// GET /api/shops/:id/history (VENDOR) - Today's completed / skipped / cancelled log + revenue totals
router.get('/:id/history', authenticate, requireRole('VENDOR'), async (req, res) => {
  try {
    const shopId = req.params.id;
    const ownerCheck = await query('SELECT owner_id FROM shops WHERE id = $1', [shopId]);
    if (ownerCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Shop not found' });
    }
    if (ownerCheck.rows[0].owner_id !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied: you do not own this shop' });
    }
    const rows = await query(
      `SELECT t.id, t.token_number, t.status, t.called_at, t.completed_at, t.created_at,
              t.counter_label, s.deposit_amount,
              u.name AS customer_name, u.phone AS customer_phone
       FROM tokens t
       JOIN shops s ON s.id = t.shop_id
       JOIN users u ON u.id = t.user_id
       WHERE t.shop_id = $1
         AND t.status IN ('COMPLETED', 'SKIPPED', 'CANCELLED')
       ORDER BY COALESCE(t.completed_at, t.called_at, t.created_at) DESC
       LIMIT 60`,
      [shopId]
    );

    let refunded = 0;
    let forfeited = 0;
    let completedCount = 0;
    let skippedCount = 0;
    let cancelledCount = 0;

    const history = rows.rows.map((r) => {
      const dep = Number(r.deposit_amount || 0);
      if (r.status === 'COMPLETED') {
        refunded += dep;
        completedCount += 1;
      } else if (r.status === 'SKIPPED') {
        forfeited += dep;
        skippedCount += 1;
      } else if (r.status === 'CANCELLED') {
        refunded += dep;
        cancelledCount += 1;
      }
      return {
        id: r.id,
        tokenNumber: r.token_number,
        status: r.status,
        counterLabel: r.counter_label || null,
        customerName: r.customer_name,
        customerPhone: r.customer_phone || null,
        depositAmount: dep,
        createdAt: r.created_at,
        calledAt: r.called_at,
        completedAt: r.completed_at,
      };
    });

    return res.json({
      summary: { refunded, forfeited, completedCount, skippedCount, cancelledCount },
      history,
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID' });
    }
    return res.status(500).json({ error: 'Failed to load shop history' });
  }
});

// GET /api/shops/:id/reviews
router.get('/:id/reviews', async (req, res) => {
  try {
    const shopId = req.params.id;
    const rows = await query(
      `SELECT r.id, r.rating, r.comment, r.created_at, u.name AS user_name
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.shop_id = $1
       ORDER BY r.created_at DESC
       LIMIT 30`,
      [shopId]
    );
    const stats = await query(
      `SELECT ROUND(AVG(rating)::numeric, 1) AS avg_rating, COUNT(*)::int AS review_count
       FROM reviews WHERE shop_id = $1`,
      [shopId]
    );
    return res.json({
      avgRating: stats.rows[0]?.avg_rating ? Number(stats.rows[0].avg_rating) : null,
      reviewCount: stats.rows[0]?.review_count || 0,
      reviews: rows.rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        userName: r.user_name,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop ID' });
    }
    return res.status(500).json({ error: 'Failed to load reviews' });
  }
});

// POST /api/shops/:id/reviews (CUSTOMER)
router.post('/:id/reviews', authenticate, requireRole('CUSTOMER'), async (req, res) => {
  const parsed = reviewSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
  }
  try {
    const shopId = req.params.id;
    const { rating, comment = '', tokenId = null } = parsed.data;
    const ins = await query(
      `INSERT INTO reviews (shop_id, user_id, token_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, rating, comment, created_at`,
      [shopId, req.user.userId, tokenId, rating, comment || null]
    );
    await invalidateShopsCache();
    return res.status(201).json({
      review: {
        id: ins.rows[0].id,
        rating: ins.rows[0].rating,
        comment: ins.rows[0].comment,
        userName: req.user.name,
        createdAt: ins.rows[0].created_at,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'You already rated this visit.' });
    }
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid shop or token ID' });
    }
    return res.status(500).json({ error: 'Failed to submit review' });
  }
});

module.exports = router;
