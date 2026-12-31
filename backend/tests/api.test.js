const test = require('node:test');
const assert = require('node:assert/strict');

const BASE = process.env.TEST_API_URL || 'http://localhost:5000';
const SHOP_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

async function json(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('health endpoint reports postgres connected', async () => {
  const { status, data } = await json(`${BASE}/health`);
  assert.equal(status, 200);
  assert.equal(data.status, 'ok');
  assert.equal(data.postgres, 'connected');
});

test('OpenAPI spec is served at /api/docs.json', async () => {
  const { status, data } = await json(`${BASE}/api/docs.json`);
  assert.equal(status, 200);
  assert.equal(data.openapi, '3.0.3');
  assert.ok(data.paths['/api/tokens/book']);
  assert.ok(data.paths['/api/tokens/{id}/cancel']);
});

test('idempotency replay, double-booking guard, and cancel refund flow', async () => {
  const login = await json(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@basfive.app', password: 'demo1234' }),
  });
  assert.equal(login.status, 200);
  const token = login.data.accessToken;
  const startBalance = Number(login.data.user.walletBalance);

  // Clean up any pre-existing active token for test shop
  const mine = await json(`${BASE}/api/tokens/mine`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  for (const t of mine.data.tokens || []) {
    if (t.shopId === SHOP_ID && t.status === 'WAITING') {
      await json(`${BASE}/api/tokens/${t.id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  }

  const freshMe = await json(`${BASE}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const baseBalance = Number(freshMe.data.user.walletBalance);

  // 1. First booking
  const key = `test-idemp-${Date.now()}`;
  const book1 = await json(`${BASE}/api/tokens/book`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': key,
    },
    body: JSON.stringify({ shopId: SHOP_ID, scheduledSlot: '6:00 PM – 6:30 PM' }),
  });
  assert.equal(book1.status, 201);
  const tokenId = book1.data.token.id;

  // 2. Idempotent replay (must return 200 + idempotentReplay: true, NO double charge)
  const bookReplay = await json(`${BASE}/api/tokens/book`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': key,
    },
    body: JSON.stringify({ shopId: SHOP_ID }),
  });
  assert.equal(bookReplay.status, 200);
  assert.equal(bookReplay.data.idempotentReplay, true);
  assert.equal(bookReplay.data.token.id, tokenId);

  // 3. Second distinct key on same shop MUST be rejected by partial unique index
  const dup = await json(`${BASE}/api/tokens/book`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': `test-dup-${Date.now()}`,
    },
    body: JSON.stringify({ shopId: SHOP_ID }),
  });
  assert.equal(dup.status, 409);

  // 4. Cancel & verify full CANCEL_REFUND restores balance
  const cancelled = await json(`${BASE}/api/tokens/${tokenId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.data.status, 'CANCELLED');
  assert.equal(Number(cancelled.data.walletBalance), baseBalance);
  assert.ok(startBalance >= 0);
});

test('GET /api/shops returns ratings and caches second call in Redis', async () => {
  const first = await json(`${BASE}/api/shops`);
  assert.equal(first.status, 200);
  assert.ok(first.data.shops.length >= 4);
  const second = await json(`${BASE}/api/shops`);
  assert.equal(second.status, 200);
  assert.equal(second.data.cached, true);
});
