import React, { useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const SEED_QUEUE = [
  { id: 14, name: 'Aarav Sharma', service: 'Haircut + Beard', shop: 'Fade & Blade', status: 'CALLED', secs: 258 },
  { id: 15, name: 'Priya Verma', service: 'Express Styling', shop: 'Fade & Blade', status: 'WAITING', secs: 0 },
  { id: 16, name: 'Rohan Mehta', service: 'Classic Haircut', shop: 'Fade & Blade', status: 'WAITING', secs: 0 },
  { id: 17, name: 'Kabir Nair', service: 'Head Massage', shop: 'Fade & Blade', status: 'WAITING', secs: 0 },
];

export default function LandingPage({ onLogin, onSignup }) {
  const [queue, setQueue] = useState(SEED_QUEUE);
  const [log, setLog] = useState('Try clicking Check-in or Simulate No-Show to see BullMQ promotion in action.');

  useEffect(() => {
    const id = setInterval(() => {
      setQueue((prev) =>
        prev.map((row) =>
          row.status === 'CALLED' && row.secs > 0 ? { ...row, secs: row.secs - 1 } : row
        )
      );
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const called = queue.find((q) => q.status === 'CALLED');
  const waiting = queue.filter((q) => q.status === 'WAITING');

  const formatTime = (secs) => {
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const advance = (eventText) => {
    setQueue((prev) => {
      const rest = prev.filter((q) => q.status !== 'CALLED');
      if (rest.length === 0) {
        setLog(`${eventText} Demo queue refreshed.`);
        return SEED_QUEUE;
      }
      const [next, ...tail] = rest;
      setLog(`${eventText} Token #${next.id} (${next.name}) called with a 05:00 grace window.`);
      return [{ ...next, status: 'CALLED', secs: 300 }, ...tail];
    });
  };

  return (
    <div className="page-root" id="top">
      <Navbar onLogin={onLogin} onSignup={onSignup} />

      {/* Editorial Hero */}
      <section className="hero-band">
        <div className="page-container">
          <div className="hero-kicker">
            <span className="status-dot" />
            <span>Built for Indian barbers, clinics &amp; campus canteens</span>
          </div>

          <div className="hero-layout">
            <div>
              <h1 className="hero-heading">
                No more &ldquo;Sir, bas 5 minute aur.&rdquo;
              </h1>
              <p className="hero-lead">
                BasFive gives every local shop a live virtual queue. Customers hold a slot
                with a refundable ₹20 deposit from home, vendors tap once to call the next
                token, and a 5-minute BullMQ timer automatically skips no-shows.
              </p>

              <div className="hero-actions">
                <button type="button" className="btn btn-primary" onClick={onSignup}>
                  Open vendor console
                </button>
                <button type="button" className="btn btn-secondary" onClick={onLogin}>
                  Sign in with demo account
                </button>
              </div>

              <div className="hero-facts">
                <div className="fact">
                  <span className="fact-num">₹20</span>
                  <span className="fact-label">Refundable deposit hold</span>
                </div>
                <div className="fact">
                  <span className="fact-num">5 min</span>
                  <span className="fact-label">Auto-skip grace timer</span>
                </div>
                <div className="fact">
                  <span className="fact-num">ACID</span>
                  <span className="fact-label">Idempotent SQL booking</span>
                </div>
              </div>
            </div>

            {/* Clean Counter Display Board (Real-world airport/clinic ticket board feel) */}
            <div className="board-shell" id="live-board">
              <div className="board-header">
                <div>
                  <div className="board-eyebrow">LIVE COUNTER BOARD</div>
                  <div className="board-shop">Fade &amp; Blade Barber Studio</div>
                </div>
                <span className="board-pill">Interactive</span>
              </div>

              {called && (
                <div className="board-now">
                  <div className="board-now-top">
                    <div>
                      <div className="board-now-label">NOW SERVING</div>
                      <div className="board-now-token">#{called.id}</div>
                    </div>
                    <div className="board-now-meta">
                      <div className="board-now-name">{called.name}</div>
                      <div className="board-now-service">{called.service}</div>
                      <div className="board-timer">
                        {formatTime(called.secs)} <span>remaining</span>
                      </div>
                    </div>
                  </div>

                  <div className="meter-track">
                    <div
                      className="meter-fill"
                      style={{ width: `${Math.max(0, Math.min(100, (called.secs / 300) * 100))}%` }}
                    />
                  </div>

                  <div className="board-controls">
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      onClick={() => advance(`#${called.id} checked in — ₹20 refunded.`)}
                    >
                      Check-in &amp; refund ₹20
                    </button>
                    <button
                      type="button"
                      className="btn btn-amber btn-sm"
                      onClick={() => advance(`#${called.id} auto-skipped (no-show).`)}
                    >
                      Simulate no-show
                    </button>
                  </div>
                </div>
              )}

              <div className="board-list">
                <div className="board-list-head">
                  <span>Token</span>
                  <span>Customer</span>
                  <span>Status</span>
                </div>
                {waiting.map((row, i) => (
                  <div className="board-list-row" key={row.id}>
                    <span className="mono bold">#{row.id}</span>
                    <span>
                      <strong>{row.name}</strong>
                      <small className="row-sub">{row.service}</small>
                    </span>
                    <span className={`pill ${i === 0 ? 'pill-next' : 'pill-wait'}`}>
                      {i === 0 ? 'Next' : `Pos #${i + 2}`}
                    </span>
                  </div>
                ))}
              </div>

              <div className="board-log">{log}</div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="section-band" id="how-it-works">
        <div className="page-container">
          <div className="section-intro">
            <span className="section-label">How it works</span>
            <h2>Three steps from doorstep to counter.</h2>
          </div>

          <div className="three-col">
            <article className="step-item">
              <div className="step-index">01</div>
              <h3>Hold a token with ₹20</h3>
              <p>
                Customers search shops on the React Native app, check estimated wait time,
                and reserve a slot using an idempotent PostgreSQL transaction.
              </p>
            </article>
            <article className="step-item">
              <div className="step-index">02</div>
              <h3>Call the next customer</h3>
              <p>
                Vendors tap once on the web console. Calling a token updates its state to
                <code>CALLED</code> and schedules a 5-minute delayed job in BullMQ.
              </p>
            </article>
            <article className="step-item">
              <div className="step-index">03</div>
              <h3>Check in or auto-skip</h3>
              <p>
                Arriving on time cancels the Redis job and refunds the ₹20 deposit. Missing
                the window automatically marks the token skipped and frees the line.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Before vs After */}
      <section className="section-band subtle" id="before-after">
        <div className="page-container">
          <div className="section-intro">
            <span className="section-label">Why BasFive</span>
            <h2>What changes on day one.</h2>
          </div>

          <div className="compare-grid">
            <div className="compare-card">
              <div className="compare-title muted">Traditional waiting line</div>
              <ul className="compare-list">
                <li>Customers hear &ldquo;bas 5 minute aur&rdquo; and lose an hour.</li>
                <li>No-shows hold up the counter while others wait outside.</li>
                <li>Staff repeat prices, timings, and rules 40 times a day.</li>
                <li>Zero visibility into peak hours or average wait time.</li>
              </ul>
            </div>
            <div className="compare-card featured">
              <div className="compare-title">With BasFive</div>
              <ul className="compare-list">
                <li>Live position &amp; countdown synced from PostgreSQL every 5s.</li>
                <li>Persistent 5-minute BullMQ timer auto-skips absent tokens.</li>
                <li>Grounded RAG assistant answers menu &amp; policy from shop DB.</li>
                <li>Hourly wait analytics powered by SQL date/time views.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Engineering Details */}
      <section className="section-band" id="engineering">
        <div className="page-container">
          <div className="section-intro">
            <span className="section-label">Under the hood</span>
            <h2>Engineered for concurrency, not just demos.</h2>
          </div>

          <div className="eng-grid">
            <div className="eng-card">
              <div className="eng-meta">POSTGRESQL</div>
              <h3>ACID booking + idempotency</h3>
              <p>
                <code>FOR UPDATE</code> row lock, advisory per-shop lock, partial unique
                index on active tokens, and <code>UNIQUE idempotency_key</code> prevent
                double bookings during 4G retries.
              </p>
            </div>
            <div className="eng-card">
              <div className="eng-meta">REDIS + BULLMQ</div>
              <h3>Persistent grace timers</h3>
              <p>
                Delayed auto-skip jobs sit in Redis with deterministic <code>jobId</code>
                keys so check-in cancels them cleanly and restarts never lose timers.
              </p>
            </div>
            <div className="eng-card">
              <div className="eng-meta">RETRIEVAL AI</div>
              <h3>Zero-hallucination RAG</h3>
              <p>
                <code>POST /api/shops/:id/ask</code> retrieves the shop&rsquo;s exact
                menu, policy, and live waiting count before querying Gemini/OpenAI (with
                an offline fallback).
              </p>
            </div>
            <div className="eng-card">
              <div className="eng-meta">INDEXING &amp; SQL</div>
              <h3>B-Tree, GIN &amp; analytics view</h3>
              <p>
                Composite <code>(shop_id, status, created_at)</code> index for FIFO queues,
                GIN full-text shop search, and <code>DATE_TRUNC</code> wait metrics.
              </p>
            </div>
            <div className="eng-card">
              <div className="eng-meta">AUTH &amp; SECURITY</div>
              <h3>JWT rotation + RBAC</h3>
              <p>
                15-minute access tokens paired with bcrypt-hashed 7-day refresh token
                rotation and strict <code>VENDOR</code> vs <code>CUSTOMER</code> middleware.
              </p>
            </div>
            <div className="eng-card">
              <div className="eng-meta">DEVOPS</div>
              <h3>Docker &amp; GitHub Actions</h3>
              <p>
                Compose setup with named volumes for PostgreSQL and Redis persistence,
                healthchecks, and CI workflows with manual <code>workflow_dispatch</code>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Band */}
      <section className="section-band subtle">
        <div className="page-container">
          <div className="cta-box">
            <div>
              <h2>Try the live vendor console.</h2>
              <p>
                Create a shop account in seconds, or sign in with the pre-seeded demo
                credentials to explore the queue board and analytics.
              </p>
            </div>
            <div className="hero-actions" style={{ margin: 0 }}>
              <button type="button" className="btn btn-primary" onClick={onSignup}>
                Create account
              </button>
              <button type="button" className="btn btn-secondary" onClick={onLogin}>
                Sign in
              </button>
            </div>
          </div>
        </div>
      </section>

      <Footer onLogin={onLogin} onSignup={onSignup} />
    </div>
  );
}
