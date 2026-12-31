const { Queue, Worker } = require('bullmq');
const { redisConnection } = require('../config/redis');
const { getClient } = require('../config/db');
const { emitShopEvent } = require('../services/socket');

const QUEUE_NAME = 'no-show-queue';
const DEFAULT_GRACE_MS = Number(process.env.NO_SHOW_GRACE_MS) || 5 * 60 * 1000; // 5 minutes

const noShowQueue = new Queue(QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: 100,
    removeOnFail: 200,
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
  },
});

/**
 * Schedules a delayed auto-skip job when a vendor calls a token.
 * Uses jobId = tokenId so we can reliably cancel it upon check-in.
 */
async function scheduleNoShowJob(tokenId, delayMs = DEFAULT_GRACE_MS) {
  const existing = await noShowQueue.getJob(String(tokenId));
  if (existing) {
    await existing.remove().catch(() => {});
  }

  return noShowQueue.add(
    'check-no-show',
    { tokenId: String(tokenId) },
    {
      jobId: String(tokenId),
      delay: delayMs,
    }
  );
}

/**
 * Cancels the pending no-show job when a customer checks in on time.
 */
async function cancelNoShowJob(tokenId) {
  const job = await noShowQueue.getJob(String(tokenId));
  if (job) {
    await job.remove();
    return true;
  }
  return false;
}

let workerInstance = null;

/**
 * Starts the BullMQ Worker that processes expired grace timers.
 * Runs transactionally and idempotently so duplicate retries never double-penalize.
 */
function startNoShowWorker() {
  if (workerInstance) return workerInstance;

  workerInstance = new Worker(
    QUEUE_NAME,
    async (job) => {
      const { tokenId } = job.data;
      const client = await getClient();

      try {
        await client.query('BEGIN');

        // Lock token row to avoid race condition with a simultaneous vendor check-in
        const tokenRes = await client.query(
          `SELECT t.id, t.user_id, t.shop_id, t.token_number, t.status, s.deposit_amount
           FROM tokens t
           JOIN shops s ON s.id = t.shop_id
           WHERE t.id = $1
           FOR UPDATE OF t`,
          [tokenId]
        );

        if (tokenRes.rows.length === 0) {
          await client.query('COMMIT');
          return { skipped: false, reason: 'TOKEN_NOT_FOUND' };
        }

        const token = tokenRes.rows[0];
        if (token.status !== 'CALLED') {
          // Customer already checked in or token was already processed
          await client.query('COMMIT');
          return { skipped: false, reason: `STATUS_IS_${token.status}` };
        }

        await client.query(
          `UPDATE tokens
           SET status = 'SKIPPED', completed_at = NOW()
           WHERE id = $1`,
          [token.id]
        );

        // Idempotent ledger penalty entry (deposit stays deducted as no-show fee)
        await client.query(
          `INSERT INTO ledger_transactions (user_id, token_id, amount, type, idempotency_key)
           VALUES ($1, $2, $3, 'NO_SHOW_PENALTY', $4)
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [token.user_id, token.id, token.deposit_amount, `noshow-${token.id}`]
        );

        await client.query('COMMIT');
        emitShopEvent(token.shop_id, 'queue:updated', {
          type: 'TOKEN_SKIPPED',
          tokenId: token.id,
          tokenNumber: token.token_number,
        });
        console.log(
          `[BullMQ] Auto-skipped Token #${token.token_number} (${token.id}) due to 5-min no-show`
        );
        return { skipped: true, tokenId: token.id, tokenNumber: token.token_number };
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`[BullMQ] Failed processing no-show for token ${tokenId}:`, err.message);
        throw err;
      } finally {
        client.release();
      }
    },
    {
      connection: redisConnection,
      concurrency: 5,
    }
  );

  workerInstance.on('failed', (job, err) => {
    console.error(`[BullMQ] Job ${job?.id} failed:`, err.message);
  });

  console.log(`[BullMQ] Worker listening on queue "${QUEUE_NAME}" (grace=${DEFAULT_GRACE_MS}ms)`);
  return workerInstance;
}

module.exports = {
  noShowQueue,
  scheduleNoShowJob,
  cancelNoShowJob,
  startNoShowWorker,
  DEFAULT_GRACE_MS,
};
