import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from '../services/api';
import ThemeToggle from '../components/ThemeToggle';
import CustomSelect from '../components/CustomSelect';

const SOCKET_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

function getCountdown(calledAt, gracePeriodMs, nowMs) {
  if (!calledAt) return { label: '00:00', pct: 0 };
  const elapsed = Math.max(0, nowMs - new Date(calledAt).getTime());
  const remainingMs = Math.max(0, gracePeriodMs - elapsed);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const secs = String(remainingSec % 60).padStart(2, '0');
  const pct = gracePeriodMs > 0 ? Math.max(0, Math.min(100, (remainingMs / gracePeriodMs) * 100)) : 0;
  return { label: `${mins}:${secs}`, pct };
}

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
}

export default function VendorDashboard({ user, onLogout }) {
  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState('');
  const [queue, setQueue] = useState([]);
  const [analytics, setAnalytics] = useState([]);
  const [gracePeriodMs, setGracePeriodMs] = useState(300000);
  const [busyId, setBusyId] = useState(null);
  const [qrInput, setQrInput] = useState('');
  const [counterLabel, setCounterLabel] = useState('Counter 1');
  const [pausedUntil, setPausedUntil] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editDeposit, setEditDeposit] = useState('20');
  const [editMins, setEditMins] = useState('10');
  const [editMenu, setEditMenu] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [lastSynced, setLastSynced] = useState('');

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/api/shops')
      .then(({ data }) => {
        if (!active) return;
        const list = data.shops || [];
        setShops(list);
        if (list.length > 0 && !selectedShopId) {
          setSelectedShopId(list[0].id);
        }
      })
      .catch((err) => notify('err', err.response?.data?.error || 'Failed to load shops'));
    return () => {
      active = false;
    };
  }, [notify, selectedShopId]);

  const fetchDashboardData = useCallback(async () => {
    if (!selectedShopId) return;
    try {
      const [queueRes, analyticsRes] = await Promise.all([
        api.get(`/api/shops/${selectedShopId}/queue`),
        api.get(`/api/shops/${selectedShopId}/analytics`),
      ]);
      setQueue(queueRes.data.queue || []);
      setGracePeriodMs(queueRes.data.gracePeriodMs || 300000);
      setPausedUntil(queueRes.data.shop?.pausedUntil || null);
      setAnalytics(analyticsRes.data.analytics || []);
      setLastSynced(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      notify('err', err.response?.data?.error || 'Failed to sync queue data');
    }
  }, [selectedShopId, notify]);

  useEffect(() => {
    fetchDashboardData();
    const poll = setInterval(fetchDashboardData, 10000);
    if (!selectedShopId) return () => clearInterval(poll);

    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
    socket.emit('shop:join', selectedShopId);
    socket.on('queue:updated', () => {
      fetchDashboardData();
    });

    return () => {
      clearInterval(poll);
      socket.emit('shop:leave', selectedShopId);
      socket.disconnect();
    };
  }, [fetchDashboardData, selectedShopId]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const openShopEditor = () => {
    if (!currentShop) return;
    setEditDeposit(String(currentShop.depositAmount));
    setEditMins(String(currentShop.avgServiceMins));
    setEditMenu(currentShop.servicesAndPolicy || '');
    setEditOpen(true);
  };

  const handleSaveShop = async (e) => {
    e.preventDefault();
    if (!currentShop) return;
    setBusyId('save-shop');
    try {
      const { data } = await api.patch(`/api/shops/${currentShop.id}`, {
        depositAmount: Number(editDeposit),
        avgServiceMins: Number(editMins),
        servicesAndPolicy: editMenu,
      });
      setShops((prev) =>
        prev.map((s) => (s.id === currentShop.id ? { ...s, ...data.shop } : s))
      );
      setEditOpen(false);
      notify('ok', data.message);
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not update shop');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePause = useCallback(async () => {
    if (!selectedShopId) return;
    const isPaused = pausedUntil && new Date(pausedUntil).getTime() > Date.now();
    setBusyId('pause');
    try {
      const { data } = await api.post(`/api/shops/${selectedShopId}/pause`, {
        minutes: isPaused ? 0 : 15,
        reason: 'Short break',
      });
      setPausedUntil(data.pausedUntil);
      notify('ok', data.message);
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not update pause state');
    } finally {
      setBusyId(null);
    }
  }, [selectedShopId, pausedUntil, fetchDashboardData, notify]);

  const handleCallToken = useCallback(
    async (tokenId) => {
      setBusyId(tokenId);
      try {
        const { data } = await api.post(`/api/tokens/${tokenId}/call`, { counterLabel });
        notify('ok', data.message);
        await fetchDashboardData();
      } catch (err) {
        notify('err', err.response?.data?.error || 'Could not call token');
      } finally {
        setBusyId(null);
      }
    },
    [counterLabel, fetchDashboardData, notify]
  );

  const handleQrCheckIn = useCallback(
    async (e) => {
      e.preventDefault();
      const payload = qrInput.trim();
      if (!payload) return;
      setBusyId('qr');
      try {
        const { data } = await api.post('/api/tokens/checkin-qr', { qrPayload: payload });
        notify('ok', data.message);
        setQrInput('');
        await fetchDashboardData();
      } catch (err) {
        notify('err', err.response?.data?.error || 'Invalid QR payload');
      } finally {
        setBusyId(null);
      }
    },
    [qrInput, fetchDashboardData, notify]
  );

  const handleCheckIn = useCallback(
    async (tokenId) => {
      setBusyId(tokenId);
      try {
        const { data } = await api.post(`/api/tokens/${tokenId}/checkin`);
        notify('ok', data.message);
        await fetchDashboardData();
      } catch (err) {
        notify('err', err.response?.data?.error || 'Could not check in customer');
      } finally {
        setBusyId(null);
      }
    },
    [fetchDashboardData, notify]
  );

  const currentShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || null,
    [shops, selectedShopId]
  );

  const calledTokens = useMemo(() => queue.filter((q) => q.status === 'CALLED'), [queue]);
  const waitingTokens = useMemo(() => queue.filter((q) => q.status === 'WAITING'), [queue]);
  const nextWaiting = waitingTokens[0] || null;
  const totalServed = useMemo(
    () => analytics.reduce((sum, r) => sum + r.totalServed, 0),
    [analytics]
  );
  const avgWaitOverall = useMemo(() => {
    if (analytics.length === 0) return currentShop?.avgServiceMins || 0;
    const total = analytics.reduce((sum, r) => sum + r.avgWaitMinutes, 0);
    return (total / analytics.length).toFixed(1);
  }, [analytics, currentShop]);

  const chartData = useMemo(() => {
    const slice = [...analytics].slice(0, 6).reverse();
    const maxVal = Math.max(1, ...slice.map((r) => r.avgWaitMinutes));
    return slice.map((r) => ({
      ...r,
      heightPct: Math.max(12, Math.round((r.avgWaitMinutes / maxVal) * 100)),
      label: new Date(r.hourBucket).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }));
  }, [analytics]);

  return (
    <div className="dash-root">
      <header className="site-nav">
        <div className="site-nav-inner">
          <div className="brand-link">
            <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
            <span className="brand-wordmark">BasFive</span>
            <span className="brand-tag">Vendor</span>
          </div>

          <div className="site-nav-actions">
            <span className="live-chip">
              <span className="status-dot" />
              {lastSynced ? `Synced ${lastSynced}` : 'Live'}
            </span>
            <CustomSelect
              value={selectedShopId}
              onChange={setSelectedShopId}
              minWidth={240}
              align="right"
              compact
              ariaLabel="Select shop"
              placeholder="Choose a shop"
              options={shops.map((s) => ({
                value: s.id,
                label: s.name,
                meta: s.category,
                badge: s.waitingCount > 0 ? `${s.waitingCount}` : null,
              }))}
            />
            <ThemeToggle />
            <button type="button" className="btn btn-secondary btn-sm" onClick={fetchDashboardData}>
              Refresh
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="page-container dash-body">
        <div className="dash-head">
          <div>
            <h1>{currentShop ? currentShop.name : 'Queue console'}</h1>
            <p className="dash-sub">
              {currentShop
                ? `${currentShop.category} · Avg ${currentShop.avgServiceMins} mins/slot · ₹${currentShop.depositAmount} refundable deposit`
                : 'Select a shop to manage its live queue.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <CustomSelect
              value={counterLabel}
              onChange={setCounterLabel}
              minWidth={142}
              align="right"
              compact
              ariaLabel="Select counter or chair"
              options={[
                { value: 'Counter 1', label: 'Counter 1', meta: 'Desk' },
                { value: 'Counter 2', label: 'Counter 2', meta: 'Desk' },
                { value: 'Chair 1', label: 'Chair 1', meta: 'Station' },
                { value: 'Chair 2', label: 'Chair 2', meta: 'Station' },
              ]}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={openShopEditor}
            >
              Edit Menu &amp; Deposit
            </button>
            <button
              type="button"
              className="btn btn-amber btn-sm"
              disabled={busyId === 'pause'}
              onClick={handleTogglePause}
            >
              {pausedUntil && new Date(pausedUntil).getTime() > nowMs
                ? 'Resume Queue'
                : 'Pause 15m'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!nextWaiting || busyId !== null}
              onClick={() => nextWaiting && handleCallToken(nextWaiting.id)}
            >
              {nextWaiting ? `Call next (#${nextWaiting.tokenNumber})` : 'No waiting tokens'}
            </button>
          </div>
        </div>

        {feedback && (
          <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
            {feedback.text}
          </div>
        )}

        {editOpen && (
          <section className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-head">
              <div>
                <h2>Edit Menu &amp; Custom Deposit</h2>
                <p>Changes sync instantly to the BasFive customer app.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditOpen(false)}
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveShop} style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="field">
                  <span>Custom Deposit (₹)</span>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="2000"
                    value={editDeposit}
                    onChange={(e) => setEditDeposit(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span>Avg Service Time (mins)</span>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max="180"
                    value={editMins}
                    onChange={(e) => setEditMins(e.target.value)}
                    required
                  />
                </label>
              </div>
              <label className="field">
                <span>Services Menu &amp; Late Policy</span>
                <textarea
                  className="input"
                  rows={4}
                  value={editMenu}
                  onChange={(e) => setEditMenu(e.target.value)}
                  placeholder="Services: Haircut Rs 150 (15 mins), Beard Styling Rs 100 (10 mins). Policy: ..."
                  required
                />
              </label>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={busyId === 'save-shop'}
                >
                  {busyId === 'save-shop' ? 'Saving...' : 'Save Shop Settings'}
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="vd-metrics">
          <div className="vd-metric">
            <div className="kpi-lbl">Waiting</div>
            <div className="kpi-num">{waitingTokens.length}</div>
            <div className="kpi-note">Active FIFO queue</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Called now</div>
            <div className="kpi-num amber">{calledTokens.length}</div>
            <div className="kpi-note">{Math.round(gracePeriodMs / 60000)}-min grace timer</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Avg wait</div>
            <div className="kpi-num">{avgWaitOverall}m</div>
            <div className="kpi-note">Hourly trend view</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Served</div>
            <div className="kpi-num emerald">{totalServed}</div>
            <div className="kpi-note">Completed &amp; refunded</div>
          </div>
        </section>

        <div className="dash-grid">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Live queue board</h2>
                <p>Calling a token starts a persistent Redis/BullMQ delayed auto-skip job.</p>
              </div>
              <span className="pill pill-wait">{queue.length} active</span>
            </div>

            <form
              onSubmit={handleQrCheckIn}
              style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
            >
              <input
                className="input"
                style={{ flex: 1, minWidth: 200 }}
                placeholder="Paste / scan customer QR code (B5....)"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-emerald btn-sm"
                disabled={busyId === 'qr' || !qrInput.trim()}
              >
                Verify QR &amp; Check-in
              </button>
            </form>

            {calledTokens.map((item) => {
              const cd = getCountdown(item.calledAt, gracePeriodMs, nowMs);
              return (
                <div className="board-now" style={{ marginBottom: 14 }} key={item.id}>
                  <div className="board-now-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <div className="board-now-token">#{item.tokenNumber}</div>
                      <div>
                        <div className="board-now-name">{item.customerName}</div>
                        <div className="board-timer">
                          {cd.label} <span>until auto-skip</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm"
                      disabled={busyId === item.id}
                      onClick={() => handleCheckIn(item.id)}
                    >
                      Check-in &amp; refund
                    </button>
                  </div>
                  <div className="meter-track">
                    <div className="meter-fill" style={{ width: `${cd.pct}%` }} />
                  </div>
                </div>
              );
            })}

            {queue.length === 0 ? (
              <div className="empty-box">
                <strong>Queue is clear</strong>
                <p>Book a token from the BasFive mobile app and it will appear here automatically.</p>
              </div>
            ) : (
              <div className="queue-rows">
                {waitingTokens.map((item, idx) => (
                  <div className="q-row" key={item.id}>
                    <div className="q-row-left">
                      <span className="q-token">#{item.tokenNumber}</span>
                      <span className="q-avatar">{initials(item.customerName)}</span>
                      <div>
                        <div className="q-name">{item.customerName}</div>
                        <div className="q-meta">
                          <span className={`pill ${idx === 0 ? 'pill-next' : 'pill-wait'}`}>
                            {idx === 0 ? 'Next' : `Pos #${idx + 1}`}
                          </span>
                          <span>
                            Joined{' '}
                            {new Date(item.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        {item.items?.length > 0 && (
                          <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 4 }}>
                            Prep: {item.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="q-actions">
                      <button
                        type="button"
                        className="btn btn-amber btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => handleCallToken(item.id)}
                      >
                        Call
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === item.id}
                        onClick={() => handleCheckIn(item.id)}
                      >
                        Complete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Hourly wait analytics</h2>
                <p>
                  PostgreSQL <code>shop_hourly_wait_analytics</code> view
                </p>
              </div>
            </div>

            {chartData.length > 0 && (
              <div className="bar-chart">
                {chartData.map((bar) => (
                  <div className="bar-col" key={bar.hourBucket}>
                    <span className="bar-val">{bar.avgWaitMinutes}m</span>
                    <div className="bar-rect" style={{ height: `${bar.heightPct}%` }} />
                    <span className="bar-lbl">{bar.label}</span>
                  </div>
                ))}
              </div>
            )}

            {analytics.length === 0 ? (
              <p className="dash-sub" style={{ textAlign: 'center', padding: '18px 0' }}>
                No completed tokens recorded yet.
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Hour</th>
                    <th>Served</th>
                    <th>Avg wait</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.map((row) => (
                    <tr key={row.hourBucket}>
                      <td>
                        {new Date(row.hourBucket).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td>{row.totalServed}</td>
                      <td>{row.avgWaitMinutes} mins</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
