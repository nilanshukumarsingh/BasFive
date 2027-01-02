import React, { useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

const API_URL =
  import.meta.env?.VITE_API_URL?.replace(/\/+$/, '') ||
  'https://basfive-api.onrender.com';
const APK_URL =
  'https://expo.dev/accounts/nilanshu/projects/basfive/builds/2674fcc0-d385-41bb-b5d6-74faf8509062';

const FAQS = [
  {
    q: 'Is the ₹20 token deposit really refunded?',
    a: 'Yes — 100% of your deposit returns straight to your BasFive wallet the instant the shop scans your QR pass or checks you in (or if you cancel while still WAITING).',
  },
  {
    q: 'What happens if I am late after my token is called?',
    a: 'A 5-minute grace countdown starts automatically in the background. You can tap "+3 min (Running late)" once per token. If you still miss it, the system auto-skips you so the rest of the line keeps moving.',
  },
  {
    q: 'How do shops join BasFive?',
    a: 'Any barber shop, clinic, canteen, or repair desk can sign up as a vendor in under a minute, set their custom deposit & menu items, and start calling tokens from the web dashboard or mobile Vendor Console.',
  },
  {
    q: 'Is BasFive free to try right now?',
    a: 'Yes! Use the pre-seeded demo wallet (₹500 mock balance) with zero real-money charges on both the live web app and the downloadable Android APK.',
  },
];

const SHOPS = {
  salon: {
    name: 'Fade & Blade Studio',
    tag: 'BARBER & SALON',
    avg: '12 mins',
    queue: [
      { id: 14, name: 'Aarav Sharma', detail: 'Haircut + Beard', status: 'CALLED', secs: 258 },
      { id: 15, name: 'Priya Verma', detail: 'Express Styling', status: 'WAITING', secs: 0 },
      { id: 16, name: 'Rohan Mehta', detail: 'Classic Haircut', status: 'WAITING', secs: 0 },
      { id: 17, name: 'Kabir Nair', detail: 'Head Massage', status: 'WAITING', secs: 0 },
    ],
  },
  clinic: {
    name: 'CityCare Dental & Clinic',
    tag: 'CLINIC & LAB',
    avg: '10 mins',
    queue: [
      { id: 21, name: 'Ananya Iyer', detail: 'Dental Checkup', status: 'CALLED', secs: 214 },
      { id: 22, name: 'Vikram Rao', detail: 'General Consult', status: 'WAITING', secs: 0 },
      { id: 23, name: 'Sneha Patel', detail: 'Rx Renewal', status: 'WAITING', secs: 0 },
      { id: 24, name: 'Dev Malhotra', detail: 'Follow-up', status: 'WAITING', secs: 0 },
    ],
  },
  canteen: {
    name: 'Hostel Block C Canteen',
    tag: 'CAMPUS CANTEEN',
    avg: '5 mins',
    queue: [
      { id: 48, name: 'Siddharth K.', detail: 'Paneer Roll + Chai', status: 'CALLED', secs: 185 },
      { id: 49, name: 'Neha Joshi', detail: 'Cheese Maggi', status: 'WAITING', secs: 0 },
      { id: 50, name: 'Arjun Gupta', detail: 'Cold Coffee ×2', status: 'WAITING', secs: 0 },
      { id: 51, name: 'Meera Das', detail: 'Mini Thali', status: 'WAITING', secs: 0 },
    ],
  },
  repair: {
    name: 'QuickFix Phone & Laptop',
    tag: 'REPAIR DESK',
    avg: '15 mins',
    queue: [
      { id: 9, name: 'Karan Singh', detail: 'Battery Swap', status: 'CALLED', secs: 276 },
      { id: 10, name: 'Tanvi Shah', detail: 'SSD Upgrade', status: 'WAITING', secs: 0 },
      { id: 11, name: 'Rahul Yadav', detail: 'Charging Port', status: 'WAITING', secs: 0 },
      { id: 12, name: 'Aditi Bose', detail: 'Screen Check', status: 'WAITING', secs: 0 },
    ],
  },
};

const RAG_QA = [
  {
    q: 'What if I am late?',
    a: 'Once your token is CALLED, a 5-minute BullMQ grace timer starts. If you do not check in within 5 minutes, you are auto-skipped and the ₹20 deposit is forfeited.',
  },
  {
    q: 'Is the ₹20 refundable?',
    a: 'Yes. The ₹20 deposit is held in PostgreSQL during booking and refunded atomically back to your wallet the moment the vendor checks you in.',
  },
  {
    q: 'What is the wait right now?',
    a: 'There are currently 3 customers waiting ahead. At ~12 mins per slot, leave your room when you reach position #2 (~12 mins out).',
  },
];

export default function LandingPage({ onLogin, onSignup }) {
  const [shopKey, setShopKey] = useState('salon');
  const [queue, setQueue] = useState(SHOPS.salon.queue);
  const [events, setEvents] = useState([
    '09:41 · Token #14 called — 5:00 BullMQ timer armed',
    '09:38 · Token #13 checked in — ₹20 refunded to wallet',
  ]);
  const [perspective, setPerspective] = useState('customer');
  const [ragIndex, setRagIndex] = useState(0);
  const [apiStatus, setApiStatus] = useState('waking'); // 'online' | 'waking' | 'offline'
  const [liveShops, setLiveShops] = useState([]);
  const [liveCategory, setLiveCategory] = useState('All');
  const [openFaq, setOpenFaq] = useState(0);

  // Silent Render wake-up + live shops fetch from Neon PostgreSQL
  useEffect(() => {
    let active = true;
    fetch(`${API_URL}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('bad'))))
      .then(() => {
        if (active) setApiStatus('online');
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });

    fetch(`${API_URL}/api/shops`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('bad'))))
      .then((data) => {
        if (active && Array.isArray(data?.shops)) {
          setLiveShops(data.shops);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const activeShop = SHOPS[shopKey];

  const switchShop = (key) => {
    setShopKey(key);
    setQueue(SHOPS[key].queue);
    const first = SHOPS[key].queue[0];
    setEvents([
      `Switched board to ${SHOPS[key].name} — Token #${first.id} active`,
      `Avg service time: ${SHOPS[key].avg} · Refundable deposit: ₹20`,
    ]);
  };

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

  const formatTimer = (secs) => {
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const pushEvent = (msg) => {
    const stamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setEvents((prev) => [`${stamp} · ${msg}`, ...prev.slice(0, 2)]);
  };

  const advance = (mode) => {
    setQueue((prev) => {
      const current = prev.find((q) => q.status === 'CALLED');
      const rest = prev.filter((q) => q.status !== 'CALLED');
      const actionMsg =
        mode === 'checkin'
          ? `Token #${current?.id} checked in — ₹20 refunded`
          : `Token #${current?.id} auto-skipped (5m no-show)`;

      if (rest.length === 0) {
        pushEvent(`${actionMsg}. Queue reset for replay.`);
        return SHOPS[shopKey].queue;
      }
      const [next, ...tail] = rest;
      pushEvent(`${actionMsg} → #${next.id} called`);
      return [{ ...next, status: 'CALLED', secs: 300 }, ...tail];
    });
  };

  return (
    <div className="lp-root" id="top">
      <Navbar onLogin={onLogin} onSignup={onSignup} />

      {/* 1. BIG FULL-BLEED EDITORIAL HERO */}
      <section className="lp-hero">
        <div className="page-container">
          <div className="lp-hero-topmeta">
            <span className="lp-chip">
              <span className="status-dot" /> LIVE VIRTUAL QUEUE · INDIA
            </span>
          </div>

          <h1 className="lp-display">
            &ldquo;Five minutes&rdquo;
            <br />
            shouldn&rsquo;t take <em>an hour.</em>
          </h1>

          <div className="lp-hero-subrow">
            <p className="lp-hero-copy">
              Every clinic, barber shop, and college canteen says it. BasFive replaces the
              physical waiting line with a live token board, a refundable <strong>₹20</strong>{' '}
              deposit, and a 5-minute auto-skip timer that keeps the line moving.
            </p>
            <div className="lp-hero-ctas">
              <button type="button" className="btn btn-vermilion btn-lg" onClick={onSignup}>
                Launch your shop queue
              </button>
              <a
                href={APK_URL}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-lg"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 9, textDecoration: 'none' }}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.137 8.95a11.31 11.31 0 0 0-10.274 0L4.84 5.446a.416.416 0 0 0-.567-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.761h24c-.343-4.103-2.688-7.575-6.118-9.44Z" />
                </svg>
                <span>Get the App</span>
              </a>
            </div>
          </div>

          {/* Live API Status Pill */}
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '5px 12px',
                borderRadius: 999,
                border: `1px solid ${apiStatus === 'online' ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.35)'}`,
                background: apiStatus === 'online' ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)',
                color: apiStatus === 'online' ? '#10b981' : '#f59e0b',
                fontWeight: 700,
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: apiStatus === 'online' ? '#10b981' : '#f59e0b',
                }}
              />
              {apiStatus === 'online'
                ? 'Live · Postgres & Redis online'
                : apiStatus === 'waking'
                ? 'Waking cloud server…'
                : 'Demo mode ready'}
            </span>
          </div>

          {/* Interactive Shop Switcher */}
          <div className="lp-shop-tabs" id="live-board">
            {Object.entries(SHOPS).map(([key, s]) => (
              <button
                key={key}
                type="button"
                className={`lp-shop-tab ${shopKey === key ? 'active' : ''}`}
                onClick={() => switchShop(key)}
              >
                <span className="lp-shop-tab-tag">{s.tag}</span>
                <span className="lp-shop-tab-name">{s.name}</span>
              </button>
            ))}
          </div>

          {/* Giant Interactive Split-Board + Perforated Token Slip */}
          <div className="lp-stage">
            {/* Left: Perforated Physical-Style Token Slip */}
            {called && (
              <div className="lp-ticket">
                <div className="lp-ticket-head">
                  <span>{activeShop.tag}</span>
                  <span>HOLD · ₹20</span>
                </div>

                <div className="lp-ticket-shop">{activeShop.name}</div>
                <div className="lp-ticket-big">#{called.id}</div>
                <div className="lp-ticket-name">{called.name}</div>
                <div className="lp-ticket-detail">{called.detail}</div>

                <div className="lp-perf" />

                <div className="lp-ticket-timer-row">
                  <div>
                    <div className="lp-micro">GRACE TIMER</div>
                    <div className="lp-timer-digits">{formatTimer(called.secs)}</div>
                  </div>
                  <span className="lp-status-pill">CALLED</span>
                </div>

                <div className="lp-progress">
                  <div
                    className="lp-progress-fill"
                    style={{ width: `${Math.max(0, Math.min(100, (called.secs / 300) * 100))}%` }}
                  />
                </div>

                <div className="lp-ticket-btns">
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    onClick={() => advance('checkin')}
                  >
                    Check in &amp; refund ₹20
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => advance('skip')}
                  >
                    Auto-skip no-show
                  </button>
                </div>
              </div>
            )}

            {/* Right: Live Counter Display Board */}
            <div className="lp-board">
              <div className="lp-board-bar">
                <span>LIVE QUEUE BOARD · FIFO</span>
                <span className="mono">{waiting.length} WAITING</span>
              </div>

              <div className="lp-board-rows">
                {waiting.map((row, idx) => (
                  <div className="lp-board-row" key={row.id}>
                    <span className="lp-row-num">#{row.id}</span>
                    <div className="lp-row-info">
                      <strong>{row.name}</strong>
                      <span>{row.detail}</span>
                    </div>
                    <span className={`lp-row-state ${idx === 0 ? 'next' : ''}`}>
                      {idx === 0 ? 'NEXT UP' : `POS #${idx + 2}`}
                    </span>
                  </div>
                ))}
              </div>

              <div className="lp-event-feed">
                <div className="lp-micro" style={{ marginBottom: 6 }}>
                  BULLMQ &amp; LEDGER EVENT LOG
                </div>
                {events.map((ev, i) => (
                  <div className="lp-event-line" key={`${ev}-${i}`}>
                    {ev}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. BOLD VERMILION CONTINUOUS MARQUEE RAIL */}
      <div className="lp-rail" aria-hidden="true">
        <div className="lp-marquee-track">
          <div className="lp-marquee-group">
            <span>NO DOUBLE BOOKINGS</span>
            <span>•</span>
            <span>₹20 REFUNDABLE HOLD</span>
            <span>•</span>
            <span>5-MIN BULLMQ AUTO-SKIP</span>
            <span>•</span>
            <span>GROUNDED RAG ASSISTANT</span>
            <span>•</span>
            <span>POSTGRESQL ACID + INDEXES</span>
            <span>•</span>
          </div>
          <div className="lp-marquee-group">
            <span>NO DOUBLE BOOKINGS</span>
            <span>•</span>
            <span>₹20 REFUNDABLE HOLD</span>
            <span>•</span>
            <span>5-MIN BULLMQ AUTO-SKIP</span>
            <span>•</span>
            <span>GROUNDED RAG ASSISTANT</span>
            <span>•</span>
            <span>POSTGRESQL ACID + INDEXES</span>
            <span>•</span>
          </div>
        </div>
      </div>

      {/* 2B. MOBILE APP SHOWCASE (Custom Floating Phone Render + Live Preview Guide) */}
      <section className="lp-section alt" id="mobile-app">
        <div className="page-container">
          <div className="lp-showcase-grid">
            <div className="lp-showcase-media">
              <img
                src="/phone-showcase.jpg"
                alt="BasFive customer mobile app showing Token #15 live countdown and Ask Shop AI"
                className="lp-showcase-img"
              />
            </div>

            <div className="lp-showcase-copy">
              <span className="lp-micro">BASFIVE MOBILE APP</span>
              <h2>Your live queue, right in your pocket.</h2>
              <p>
                Search nearby salons, clinics, or canteens, hold a token with a ₹20 refundable
                deposit, watch your exact countdown tick down from home, and ask the shop&rsquo;s
                AI assistant about pricing or late rules before you step out.
              </p>

              <div
                style={{
                  marginTop: 24,
                  padding: '20px 22px',
                  borderRadius: 18,
                  border: '1px solid var(--border-strong, rgba(255,255,255,0.14))',
                  background: 'var(--surface, rgba(255,255,255,0.03))',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 13,
                        background: 'rgba(242,101,43,0.14)',
                        border: '1px solid rgba(242,101,43,0.35)',
                        color: '#f2652b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm11.405-6.02 1.997-3.46a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.137 8.95a11.31 11.31 0 0 0-10.274 0L4.84 5.446a.416.416 0 0 0-.567-.152.416.416 0 0 0-.152.567l1.997 3.46C2.688 11.186.343 14.658 0 18.761h24c-.343-4.103-2.688-7.575-6.118-9.44Z" />
                      </svg>
                    </div>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.02em' }}>
                        Get BasFive for Android
                      </div>
                      <div style={{ fontSize: 13, opacity: 0.72, marginTop: 2 }}>
                        Direct install APK · Free · Live cloud sync
                      </div>
                    </div>
                  </div>

                  <a
                    href="https://expo.dev/accounts/nilanshu/projects/basfive/builds/2674fcc0-d385-41bb-b5d6-74faf8509062"
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-vermilion"
                    style={{ whiteSpace: 'nowrap', textDecoration: 'none' }}
                  >
                    Download APK ↓
                  </a>
                </div>

                <div
                  style={{
                    borderTop: '1px solid var(--border, rgba(255,255,255,0.08))',
                    paddingTop: 14,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        background: '#fff',
                        padding: 6,
                        borderRadius: 10,
                        lineHeight: 0,
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(APK_URL)}`}
                        alt="QR code to download BasFive Android APK"
                        width={68}
                        height={68}
                        style={{ display: 'block', borderRadius: 4 }}
                      />
                    </div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.55, opacity: 0.85 }}>
                      <strong style={{ display: 'block', fontSize: 13 }}>Scan on phone to install</strong>
                      Demo login: <code>customer@basfive.app</code> · <code>demo1234</code>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, opacity: 0.72 }}>No laptop needed · Works on 5G &amp; Wi-Fi</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. BEFORE vs AFTER STORY (Editorial Vertical Timelines) */}
      <section className="lp-section" id="before-after">
        <div className="page-container">
          <div className="lp-sec-head">
            <span className="lp-micro">THE EVERYDAY PROBLEM</span>
            <h2>Two ways to spend your evening.</h2>
          </div>

          <div className="ba-grid">
            {/* WITHOUT BASFIVE */}
            <div className="ba-col is-bad">
              <div className="ba-top-accent" />
              <div className="ba-head">
                <span className="ba-badge is-bad">WITHOUT BASFIVE</span>
                <h3>The 60-minute &ldquo;5 minute&rdquo; wait</h3>
              </div>

              <div className="ba-list">
                {[
                  ['6:00 PM', 'Walk to the barber', 'Shop is already packed, no idea how long.'],
                  ['6:02 PM', '“Sir, bas 5 minute aur.”', 'Everyone hears the same promise.'],
                  ['6:28 PM', 'Line stalls completely', 'Someone ahead stepped out for chai.'],
                  ['6:55 PM', 'Finally seated', 'Almost an hour of your evening gone.'],
                ].map(([time, title, sub]) => (
                  <div className="ba-item" key={`bad-${time}`}>
                    <div className="ba-rail">
                      <span className="ba-dot is-bad" />
                      <span className="ba-line" />
                    </div>
                    <div className="ba-content">
                      <div className="ba-time">{time}</div>
                      <div className="ba-title">{title}</div>
                      <div className="ba-sub">{sub}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="ba-footer is-bad">
                <span className="ba-stat">55 mins wasted</span>
                <span className="ba-stat-note">Standing outside</span>
              </div>
            </div>

            {/* WITH BASFIVE */}
            <div className="ba-col is-good">
              <div className="ba-top-accent is-good" />
              <div className="ba-head">
                <span className="ba-badge is-good">WITH BASFIVE</span>
                <h3>Show up right when it&rsquo;s your turn</h3>
              </div>

              <div className="ba-list">
                {[
                  ['6:00 PM', 'Book Token #14 from home', '₹20 refundable hold secures your spot.'],
                  ['6:15 PM', 'Live alert: Position #2', 'Leave your room comfortably — no guessing.'],
                  ['6:24 PM', 'No-show auto-skipped', '5-min grace timer keeps the line moving.'],
                  ['6:25 PM', 'Check in & ₹20 refunded', 'Walk straight to your chair. Zero wait.'],
                ].map(([time, title, sub]) => (
                  <div className="ba-item" key={`good-${time}`}>
                    <div className="ba-rail">
                      <span className="ba-dot is-good" />
                      <span className="ba-line is-good" />
                    </div>
                    <div className="ba-content">
                      <div className="ba-time is-good">{time}</div>
                      <div className="ba-title">{title}</div>
                      <div className="ba-sub">{sub}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="ba-footer is-good">
                <span className="ba-stat">0 mins wasted</span>
                <span className="ba-stat-note">₹20 refunded instantly</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. TWO SIDES OF THE COUNTER (Interactive Perspective Switcher) */}
      <section className="lp-section alt" id="how-it-works">
        <div className="page-container">
          <div className="lp-sec-head split">
            <div>
              <span className="lp-micro">PRODUCT WALKTHROUGH</span>
              <h2>Two apps. One synced queue.</h2>
            </div>
            <div className="lp-seg">
              <button
                type="button"
                className={perspective === 'customer' ? 'active' : ''}
                onClick={() => setPerspective('customer')}
              >
                Customer App
              </button>
              <button
                type="button"
                className={perspective === 'vendor' ? 'active' : ''}
              onClick={() => setPerspective('vendor')}
              >
                Vendor Console
              </button>
            </div>
          </div>

          {perspective === 'customer' ? (
            <div className="lp-perspective">
              <div className="lp-persp-copy">
                <h3>Customer Mobile App + Shop AI</h3>
                <p>
                  Customers filter nearby shops using memoized lists (<code>useMemo</code> /{' '}
                  <code>useCallback</code> / <code>React.memo</code>), book with a generated{' '}
                  <code>Idempotency-Key</code>, and ask the shop&rsquo;s RAG assistant about
                  pricing or late rules before heading out.
                </p>
                <div className="lp-rag-prompts">
                  <span className="lp-micro">TRY A GROUNDED RAG QUERY</span>
                  {RAG_QA.map((item, i) => (
                    <button
                      key={item.q}
                      type="button"
                      className={`lp-rag-btn ${ragIndex === i ? 'active' : ''}`}
                      onClick={() => setRagIndex(i)}
                    >
                      &ldquo;{item.q}&rdquo;
                    </button>
                  ))}
                </div>
              </div>

              <div className="lp-phone">
                <div className="lp-phone-notch" />
                <div className="lp-phone-top">
                  <strong>{activeShop.name}</strong>
                  <span>Token #15</span>
                </div>
                <div className="lp-phone-card">
                  <div className="lp-micro">ESTIMATED WAIT</div>
                  <div className="lp-phone-wait">~12 mins</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Position #2 · ₹20 refunded on check-in
                  </div>
                </div>
                <div className="lp-phone-rag">
                  <div className="lp-micro">ASK SHOP AI (POSTGRES CONTEXT)</div>
                  <div className="lp-rag-bubble q">{RAG_QA[ragIndex].q}</div>
                  <div className="lp-rag-bubble a">{RAG_QA[ragIndex].a}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="lp-perspective">
              <div className="lp-persp-copy">
                <h3>Vendor Command Center</h3>
                <p>
                  One screen, zero clutter. See every waiting customer, call the next token
                  with one tap, monitor the 5-minute BullMQ countdown bar, and inspect hourly
                  wait-time analytics pulled straight from PostgreSQL.
                </p>
                <button type="button" className="btn btn-vermilion" onClick={onLogin}>
                  Try live vendor dashboard →
                </button>
              </div>
              <div className="lp-vendor-preview">
                <div className="lp-vp-kpis">
                  <div>
                    <span className="lp-micro">WAITING</span>
                    <strong>12</strong>
                  </div>
                  <div>
                    <span className="lp-micro">CALLED</span>
                    <strong style={{ color: 'var(--vermilion)' }}>1</strong>
                  </div>
                  <div>
                    <span className="lp-micro">AVG WAIT</span>
                    <strong>11.4m</strong>
                  </div>
                </div>
                <div className="lp-vp-bars">
                  {[35, 58, 92, 74, 48, 66].map((h, i) => (
                    <div key={i} className="lp-vp-bar" style={{ height: `${h}%` }} />
                  ))}
                </div>
                <div className="lp-micro" style={{ marginTop: 8 }}>
                  HOURLY WAIT ANALYTICS · SQL DATE_TRUNC VIEW
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 5. BENTO ENGINEERING NUMBERS + REAL CODE */}
      <section className="lp-section" id="engineering">
        <div className="page-container">
          <div className="lp-sec-head">
            <span className="lp-micro">REAL ENGINEERING</span>
            <h2>Built to hold up in an interview and in production.</h2>
          </div>

          <div className="lp-bento">
            <div className="lp-bento-stat big">
              <span className="lp-bento-num">409</span>
              <span className="lp-bento-title">Duplicate bookings blocked at DB level</span>
              <p>
                A PostgreSQL partial unique index enforces one active token per user per
                shop, even if two requests hit the server on the exact same millisecond.
              </p>
            </div>
            <div className="lp-bento-stat">
              <span className="lp-bento-num">300s</span>
              <span className="lp-bento-title">BullMQ grace timer</span>
              <p>Delayed Redis jobs survive API restarts and cancel cleanly on check-in.</p>
            </div>
            <div className="lp-bento-stat">
              <span className="lp-bento-num">3</span>
              <span className="lp-bento-title">SQL index types</span>
              <p>Composite B-Tree, Partial Unique, and GIN Full-Text search on shops.</p>
            </div>
            <div className="lp-bento-code">
              <div className="lp-code-head">backend/src/routes/tokens.js</div>
              <pre>{`await client.query('BEGIN');
await client.query(
  'SELECT wallet_balance FROM users WHERE id = $1 FOR UPDATE',
  [req.user.userId]
);
await client.query(
  'SELECT pg_advisory_xact_lock(hashtext($1))',
  [shopId]
);
// Insert token + DEPOSIT_HOLD with UNIQUE idempotency_key
await client.query('COMMIT');`}</pre>
            </div>
          </div>
        </div>
      </section>

      {/* 5B. LIVE SHOPS DIRECTORY */}
      {liveShops.length > 0 ? (
        <section className="lp-section alt" id="live-shops">
          <div className="page-container">
            <div className="lp-sec-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
              <div>
                <span className="lp-micro">LIVE SHOPS</span>
                <h2>{liveShops.length} shops active right now.</h2>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {['All', 'Salon', 'Clinic', 'Canteen', 'Repair'].map((cat) => {
                  const active = liveCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLiveCategory(cat)}
                      style={{
                        padding: '6px 13px',
                        borderRadius: 999,
                        border: `1px solid ${active ? '#f2652b' : 'var(--border-strong, rgba(255,255,255,0.14))'}`,
                        background: active ? 'rgba(242,101,43,0.14)' : 'transparent',
                        color: active ? '#f2652b' : 'inherit',
                        fontSize: 12.5,
                        fontWeight: active ? 700 : 600,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
                <button type="button" className="btn btn-secondary btn-sm" onClick={onLogin}>
                  Manage queues →
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                borderTop: '1px solid var(--border, rgba(255,255,255,0.1))',
              }}
              className="lp-live-grid"
            >
              {liveShops
                .filter((s) => liveCategory === 'All' || String(s.category || '').toLowerCase() === liveCategory.toLowerCase())
                .map((s) => {
                  const catColor =
                    s.category === 'Salon'
                      ? '#f2652b'
                      : s.category === 'Clinic'
                      ? '#10b981'
                      : s.category === 'Canteen'
                      ? '#f59e0b'
                      : '#6366f1';
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={onLogin}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 16,
                        padding: '18px 20px',
                        background: 'transparent',
                        border: 'none',
                        borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))',
                        color: 'inherit',
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                      className="lp-live-row"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: catColor,
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 15.5, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {s.name}
                            </span>
                            {s.avgRating ? (
                              <span style={{ color: '#f59e0b', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                                ★ {s.avgRating}
                              </span>
                            ) : null}
                          </div>
                          <div style={{ fontSize: 12.5, opacity: 0.65, marginTop: 2 }}>
                            {s.category} · {s.waitingCount || 0} in line · ~{s.estimatedWaitMins || 0}m wait
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                        <span style={{ color: '#10b981', fontSize: 13, fontWeight: 700 }}>
                          ₹{s.depositAmount}
                        </span>
                        <span style={{ opacity: 0.45, fontSize: 15 }}>→</span>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </section>
      ) : null}

      {/* 5C. INTERACTIVE FAQ ACCORDION */}
      <section className="lp-section" id="faq">
        <div className="page-container" style={{ maxWidth: 820 }}>
          <div className="lp-sec-head">
            <span className="lp-micro">FREQUENT QUESTIONS</span>
            <h2>Everything you want to know.</h2>
          </div>
          <div style={{ borderTop: '1px solid var(--border, rgba(255,255,255,0.1))' }}>
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  style={{ borderBottom: '1px solid var(--border, rgba(255,255,255,0.1))' }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 16,
                      padding: '18px 0',
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      textAlign: 'left',
                      fontSize: 16,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{item.q}</span>
                    <span style={{ color: '#f2652b', fontSize: 22, fontWeight: 600, flexShrink: 0 }}>
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  {isOpen ? (
                    <p style={{ margin: '0 0 18px', fontSize: 14.5, lineHeight: 1.65, opacity: 0.78 }}>
                      {item.a}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. BIG CLOSING CTA */}
      <section className="lp-closing">
        <div className="page-container lp-closing-inner">
          <div>
            <span className="lp-micro" style={{ color: 'rgba(255,255,255,0.75)' }}>
              READY TO TRY IT LIVE?
            </span>
            <h2>Stop making customers wait outside.</h2>
            <p>
              Spin up your shop account or jump straight into the pre-seeded vendor console.
            </p>
          </div>
          <div className="lp-hero-ctas">
            <button type="button" className="btn lp-btn-invert btn-lg" onClick={onSignup}>
              Create account
            </button>
            <button type="button" className="btn lp-btn-outline-light btn-lg" onClick={onLogin}>
              Sign in to demo
            </button>
          </div>
        </div>
      </section>

      <Footer onLogin={onLogin} onSignup={onSignup} />
    </div>
  );
}
