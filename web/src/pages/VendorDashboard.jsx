import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

function parseServicesText(raw = '') {
  const servicesMatch = raw.match(/Services:\s*([^.]+)/i);
  const policyMatch = raw.match(/Policy:\s*(.+)$/i);
  const timingsMatch = raw.match(/Timings:\s*([^.]+)/i);
  const items = servicesMatch
    ? servicesMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((entry) => {
          const priceM = entry.match(/Rs\s*(\d+)/i);
          const minsM = entry.match(/(\d+)\s*mins?/i);
          const name = entry
            .replace(/Rs\s*\d+\+?/i, '')
            .replace(/\(\s*\d+\s*mins?\s*\)/i, '')
            .replace(/\(\s*quote after check\s*\)/i, '')
            .trim();
          return {
            name: name || entry,
            price: priceM ? priceM[1] : '',
            mins: minsM ? minsM[1] : '',
          };
        })
    : [{ name: '', price: '', mins: '' }];

  return {
    items: items.length ? items : [{ name: '', price: '', mins: '' }],
    timings: timingsMatch ? timingsMatch[1].trim() : '10 AM to 9 PM daily',
    policy: policyMatch
      ? policyMatch[1].trim()
      : 'Deposit refunded immediately on check-in. 5-minute grace window after token is called.',
  };
}

function buildServicesText(items, timings, policy) {
  const cleanItems = items
    .filter((it) => it.name.trim())
    .map((it) => {
      const p = it.price ? ` Rs ${it.price}` : '';
      const m = it.mins ? ` (${it.mins} mins)` : '';
      return `${it.name.trim()}${p}${m}`;
    });
  const sPart = cleanItems.length ? `Services: ${cleanItems.join(', ')}.` : '';
  const tPart = timings.trim() ? ` Timings: ${timings.trim().replace(/\.$/, '')}.` : '';
  const pPart = policy.trim() ? ` Policy: ${policy.trim()}` : '';
  return `${sPart}${tPart}${pPart}`.trim();
}

function playPing() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(780, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Browser blocked autoplay audio
  }
}

export default function VendorDashboard({ user, onLogout }) {
  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState('');
  const [queue, setQueue] = useState([]);
  const [analytics, setAnalytics] = useState([]);
  const [history, setHistory] = useState([]);
  const [historySummary, setHistorySummary] = useState({
    refunded: 0,
    forfeited: 0,
    completedCount: 0,
    skippedCount: 0,
    cancelledCount: 0,
  });
  const [reviewsData, setReviewsData] = useState({ avgRating: null, reviewCount: 0, reviews: [] });
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'history' | 'reviews'

  const [gracePeriodMs, setGracePeriodMs] = useState(300000);
  const [busyId, setBusyId] = useState(null);
  const [qrInput, setQrInput] = useState('');
  const [counterLabel, setCounterLabel] = useState('Counter 1');
  const [pausedUntil, setPausedUntil] = useState(null);
  const [isOpen, setIsOpen] = useState(true);

  const [socketConnected, setSocketConnected] = useState(false);
  const [chimeOn, setChimeOn] = useState(true);
  const prevQueueCountRef = useRef(0);

  // Panels: edit menu, walk-in, create shop
  const [panelMode, setPanelMode] = useState(null); // null | 'edit' | 'walkin' | 'newshop'
  const [editDeposit, setEditDeposit] = useState('20');
  const [editMins, setEditMins] = useState('10');
  const [menuRows, setMenuRows] = useState([{ name: '', price: '', mins: '' }]);
  const [editTimings, setEditTimings] = useState('10 AM to 9 PM daily');
  const [editPolicy, setEditPolicy] = useState('');

  const [walkinName, setWalkinName] = useState('');
  const [walkinNote, setWalkinNote] = useState('');

  const [newShopName, setNewShopName] = useState('');
  const [newShopCat, setNewShopCat] = useState('Salon');
  const [newShopDeposit, setNewShopDeposit] = useState('20');
  const [newShopMins, setNewShopMins] = useState('12');

  const [feedback, setFeedback] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [lastSynced, setLastSynced] = useState('');

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadShops = useCallback(async (selectId) => {
    try {
      const { data } = await api.get('/api/shops/mine');
      const list = data.shops || [];
      setShops(list);
      if (selectId) {
        setSelectedShopId(selectId);
      } else if (list.length > 0 && !selectedShopId) {
        const busiest = list.find((s) => (s.waitingCount || 0) > 0) || list[0];
        setSelectedShopId(busiest.id);
      } else if (list.length === 0) {
        setPanelMode('newshop');
      }
    } catch (err) {
      notify('err', err.response?.data?.error || 'Failed to load your shops');
    }
  }, [notify, selectedShopId]);

  useEffect(() => {
    loadShops();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDashboardData = useCallback(async () => {
    if (!selectedShopId) return;
    try {
      const [queueRes, analyticsRes, histRes, revRes] = await Promise.all([
        api.get(`/api/shops/${selectedShopId}/queue`),
        api.get(`/api/shops/${selectedShopId}/analytics`),
        api.get(`/api/shops/${selectedShopId}/history`).catch(() => ({ data: { history: [], summary: {} } })),
        api.get(`/api/shops/${selectedShopId}/reviews`).catch(() => ({ data: { avgRating: null, reviewCount: 0, reviews: [] } })),
      ]);
      const nextQueue = queueRes.data.queue || [];
      if (chimeOn && nextQueue.length > prevQueueCountRef.current && prevQueueCountRef.current >= 0) {
        if (lastSynced) playPing();
      }
      prevQueueCountRef.current = nextQueue.length;

      setQueue(nextQueue);
      setGracePeriodMs(queueRes.data.gracePeriodMs || 300000);
      setPausedUntil(queueRes.data.shop?.pausedUntil || null);
      setIsOpen(queueRes.data.shop?.isOpen !== false);
      setAnalytics(analyticsRes.data.analytics || []);
      setHistory(histRes.data.history || []);
      if (histRes.data.summary) setHistorySummary(histRes.data.summary);
      setReviewsData(revRes.data || { avgRating: null, reviewCount: 0, reviews: [] });
      setLastSynced(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      notify('err', err.response?.data?.error || 'Failed to sync queue data');
    }
  }, [selectedShopId, notify, chimeOn, lastSynced]);

  useEffect(() => {
    prevQueueCountRef.current = 0;
    fetchDashboardData();
    const poll = setInterval(fetchDashboardData, 10000);
    if (!selectedShopId) return () => clearInterval(poll);

    const socket = io(SOCKET_URL, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('shop:join', selectedShopId);
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('queue:updated', () => fetchDashboardData());

    return () => {
      clearInterval(poll);
      socket.emit('shop:leave', selectedShopId);
      socket.disconnect();
    };
  }, [selectedShopId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const currentShop = useMemo(
    () => shops.find((s) => s.id === selectedShopId) || null,
    [shops, selectedShopId]
  );

  const openShopEditor = () => {
    if (!currentShop) return;
    setEditDeposit(String(currentShop.depositAmount));
    setEditMins(String(currentShop.avgServiceMins));
    const parsed = parseServicesText(currentShop.servicesAndPolicy || '');
    setMenuRows(parsed.items);
    setEditTimings(parsed.timings);
    setEditPolicy(parsed.policy);
    setPanelMode(panelMode === 'edit' ? null : 'edit');
  };

  const handleSaveShop = async (e) => {
    e.preventDefault();
    if (!currentShop) return;
    setBusyId('save-shop');
    try {
      const compiled = buildServicesText(menuRows, editTimings, editPolicy);
      const { data } = await api.patch(`/api/shops/${currentShop.id}`, {
        depositAmount: Number(editDeposit),
        avgServiceMins: Number(editMins),
        servicesAndPolicy: compiled,
      });
      setShops((prev) => prev.map((s) => (s.id === currentShop.id ? { ...s, ...data.shop } : s)));
      setPanelMode(null);
      notify('ok', data.message);
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not update shop');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateShop = async (e) => {
    e.preventDefault();
    if (!newShopName.trim()) return;
    setBusyId('new-shop');
    try {
      const { data } = await api.post('/api/shops', {
        name: newShopName.trim(),
        category: newShopCat,
        depositAmount: Number(newShopDeposit),
        avgServiceMins: Number(newShopMins),
      });
      notify('ok', data.message);
      setNewShopName('');
      setPanelMode(null);
      await loadShops(data.shop.id);
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not create shop');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddWalkin = async (e) => {
    e.preventDefault();
    if (!selectedShopId) return;
    setBusyId('walkin');
    try {
      const { data } = await api.post('/api/tokens/walkin', {
        shopId: selectedShopId,
        name: walkinName.trim() || 'Walk-in Guest',
        note: walkinNote.trim(),
      });
      notify('ok', data.message);
      setWalkinName('');
      setWalkinNote('');
      setPanelMode(null);
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not add walk-in');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleOpen = async () => {
    if (!selectedShopId) return;
    setBusyId('open-toggle');
    try {
      const nextOpen = !isOpen;
      await api.patch(`/api/shops/${selectedShopId}`, { isOpen: nextOpen });
      setIsOpen(nextOpen);
      setShops((prev) => prev.map((s) => (s.id === selectedShopId ? { ...s, isOpen: nextOpen } : s)));
      notify('ok', nextOpen ? 'Shop is now OPEN for bookings.' : 'Shop marked CLOSED.');
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not update shop status');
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

  const handleCallToken = async (tokenId) => {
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
  };

  const handleCheckIn = async (tokenId) => {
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
  };

  const handleSkipToken = async (tokenId) => {
    setBusyId(tokenId);
    try {
      const { data } = await api.post(`/api/tokens/${tokenId}/skip`);
      notify('ok', data.message);
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not skip token');
    } finally {
      setBusyId(null);
    }
  };

  const handleRecallToken = async (tokenId) => {
    setBusyId(tokenId);
    try {
      const { data } = await api.post(`/api/tokens/${tokenId}/recall`);
      notify('ok', data.message);
      setActiveTab('queue');
      await fetchDashboardData();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not recall token');
    } finally {
      setBusyId(null);
    }
  };

  const handleQrCheckIn = async (e) => {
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
  };

  const exportHistoryCsv = () => {
    if (!history.length) {
      notify('err', 'No history rows to export yet.');
      return;
    }
    const header = 'Token,Customer,Status,Deposit,Counter,Created,Completed\n';
    const body = history
      .map(
        (r) =>
          `${r.tokenNumber},"${(r.customerName || '').replace(/"/g, '""')}",${r.status},${r.depositAmount},"${r.counterLabel || ''}","${r.createdAt || ''}","${r.completedAt || ''}"`
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `basfive-history-${currentShop?.name?.toLowerCase().replace(/\s+/g, '-') || 'shop'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const calledTokens = useMemo(() => queue.filter((q) => q.status === 'CALLED'), [queue]);
  const waitingTokens = useMemo(() => queue.filter((q) => q.status === 'WAITING'), [queue]);
  const nextWaiting = waitingTokens[0] || null;
  const totalServed = useMemo(() => analytics.reduce((sum, r) => sum + r.totalServed, 0), [analytics]);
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
      <header className="site-nav is-scrolled">
        <div className="site-nav-inner">
          <div className="brand-link">
            <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
            <span className="brand-wordmark">BasFive</span>
            <span className="brand-tag">Vendor</span>
          </div>

          <div className="site-nav-actions">
            <span className="live-chip">
              <span className="status-dot" style={{ background: socketConnected ? '#10b981' : '#f59e0b' }} />
              {socketConnected ? (lastSynced ? `Live · ${lastSynced}` : 'Live') : 'Syncing...'}
            </span>
            <CustomSelect
              value={selectedShopId}
              onChange={setSelectedShopId}
              minWidth={230}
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
            <button
              type="button"
              className={`btn btn-secondary btn-sm vd-chime-btn ${chimeOn ? 'is-on' : ''}`}
              title={chimeOn ? 'Sound chime enabled' : 'Sound chime muted'}
              onClick={() => setChimeOn((c) => !c)}
            >
              {chimeOn ? '🔔' : '🔕'}
            </button>
            <ThemeToggle />
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="page-container dash-body">
        <div className="dash-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1>{currentShop ? currentShop.name : 'Queue console'}</h1>
              <button
                type="button"
                onClick={handleToggleOpen}
                disabled={busyId === 'open-toggle'}
                className={`vd-status-pill ${isOpen ? 'is-live' : 'is-closed'}`}
                style={{ border: 'none', cursor: 'pointer' }}
                title="Click to toggle Open / Closed"
              >
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />
                {isOpen ? 'OPEN' : 'CLOSED'}
              </button>
            </div>
            <p className="dash-sub">
              {currentShop
                ? `${currentShop.category} · Avg ${currentShop.avgServiceMins} mins/slot · ₹${currentShop.depositAmount} refundable hold${reviewsData.avgRating ? ` · ★ ${reviewsData.avgRating} (${reviewsData.reviewCount})` : ''}`
                : 'Select a shop to manage its live queue.'}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <CustomSelect
              value={counterLabel}
              onChange={setCounterLabel}
              minWidth={138}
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
              onClick={() => setPanelMode(panelMode === 'walkin' ? null : 'walkin')}
            >
              + Walk-in
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={openShopEditor}>
              Menu Builder
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPanelMode(panelMode === 'newshop' ? null : 'newshop')}
            >
              + New Shop
            </button>
            <button
              type="button"
              className="btn btn-amber btn-sm"
              disabled={busyId === 'pause'}
              onClick={handleTogglePause}
            >
              {pausedUntil && new Date(pausedUntil).getTime() > nowMs ? 'Resume' : 'Pause 15m'}
            </button>
            <button
              type="button"
              className="btn btn-vermilion"
              disabled={!nextWaiting || busyId !== null}
              onClick={() => nextWaiting && handleCallToken(nextWaiting.id)}
            >
              {nextWaiting ? `Call #${nextWaiting.tokenNumber}` : 'Call Next'}
            </button>
          </div>
        </div>

        {feedback && (
          <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
            {feedback.text}
          </div>
        )}

        {/* Walk-in Modal Panel */}
        {panelMode === 'walkin' && (
          <section className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-head">
              <div>
                <h2>Add Walk-in Customer</h2>
                <p>Insert a physical visitor so the live mobile queue stays accurate.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanelMode(null)}>Close</button>
            </div>
            <form onSubmit={handleAddWalkin} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Customer name (e.g. Rohan)"
                value={walkinName}
                onChange={(e) => setWalkinName(e.target.value)}
              />
              <input
                className="input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="Service note (optional, e.g. Haircut)"
                value={walkinNote}
                onChange={(e) => setWalkinNote(e.target.value)}
              />
              <button type="submit" className="btn btn-vermilion btn-sm" disabled={busyId === 'walkin'}>
                {busyId === 'walkin' ? 'Adding...' : 'Issue Walk-in Token'}
              </button>
            </form>
          </section>
        )}

        {/* Create Shop Panel */}
        {panelMode === 'newshop' && (
          <section className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-head">
              <div>
                <h2>Create a New Shop</h2>
                <p>Appears live inside the Discover tab &amp; website directory immediately.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanelMode(null)}>Close</button>
            </div>
            <form onSubmit={handleCreateShop} style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: 10 }}>
                <input
                  className="input"
                  placeholder="Shop name (e.g. Urban Fade Studio)"
                  value={newShopName}
                  onChange={(e) => setNewShopName(e.target.value)}
                  required
                />
                <CustomSelect
                  value={newShopCat}
                  onChange={setNewShopCat}
                  minWidth={120}
                  options={[
                    { value: 'Salon', label: 'Salon' },
                    { value: 'Clinic', label: 'Clinic' },
                    { value: 'Canteen', label: 'Canteen' },
                    { value: 'Repair', label: 'Repair' },
                  ]}
                />
                <input
                  className="input"
                  type="number"
                  min="0"
                  placeholder="Deposit ₹"
                  value={newShopDeposit}
                  onChange={(e) => setNewShopDeposit(e.target.value)}
                />
                <input
                  className="input"
                  type="number"
                  min="1"
                  placeholder="Avg mins"
                  value={newShopMins}
                  onChange={(e) => setNewShopMins(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPanelMode(null)}>Cancel</button>
                <button type="submit" className="btn btn-vermilion btn-sm" disabled={busyId === 'new-shop'}>
                  {busyId === 'new-shop' ? 'Creating...' : 'Create Shop'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Structured Visual Menu Builder */}
        {panelMode === 'edit' && (
          <section className="panel" style={{ marginBottom: 20 }}>
            <div className="panel-head">
              <div>
                <h2>Visual Menu &amp; Deposit Builder</h2>
                <p>Add, edit, or delete services — syncs instantly to the mobile app.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPanelMode(null)}>Close</button>
            </div>
            <form onSubmit={handleSaveShop} style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr', gap: 10 }}>
                <label className="field">
                  <span>Deposit Hold (₹)</span>
                  <input className="input" type="number" min="0" max="5000" value={editDeposit} onChange={(e) => setEditDeposit(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Avg Mins / Slot</span>
                  <input className="input" type="number" min="1" max="180" value={editMins} onChange={(e) => setEditMins(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Opening Timings</span>
                  <input className="input" value={editTimings} onChange={(e) => setEditTimings(e.target.value)} />
                </label>
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.8 }}>Services ({menuRows.length})</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setMenuRows((r) => [...r, { name: '', price: '', mins: '' }])}
                  >
                    + Add Service
                  </button>
                </div>
                {menuRows.map((row, idx) => (
                  <div className="vd-menu-row" key={idx}>
                    <input
                      className="input"
                      placeholder="Service name (e.g. Haircut)"
                      value={row.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMenuRows((prev) => prev.map((r, i) => (i === idx ? { ...r, name: val } : r)));
                      }}
                    />
                    <input
                      className="input"
                      type="number"
                      min="0"
                      placeholder="₹ Price"
                      value={row.price}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMenuRows((prev) => prev.map((r, i) => (i === idx ? { ...r, price: val } : r)));
                      }}
                    />
                    <input
                      className="input"
                      type="number"
                      min="1"
                      placeholder="Mins"
                      value={row.mins}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMenuRows((prev) => prev.map((r, i) => (i === idx ? { ...r, mins: val } : r)));
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setMenuRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                      title="Remove service"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>

              <label className="field">
                <span>Late &amp; Refund Policy</span>
                <textarea className="input" rows={2} value={editPolicy} onChange={(e) => setEditPolicy(e.target.value)} />
              </label>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPanelMode(null)}>Cancel</button>
                <button type="submit" className="btn btn-vermilion btn-sm" disabled={busyId === 'save-shop'}>
                  {busyId === 'save-shop' ? 'Saving...' : 'Save Menu & Settings'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Open Editorial Metrics Strip */}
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
            <div className="kpi-lbl">Refunded</div>
            <div className="kpi-num emerald">₹{historySummary.refunded || 0}</div>
            <div className="kpi-note">{historySummary.completedCount || totalServed} served</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">No-shows</div>
            <div className="kpi-num" style={{ color: '#f87171' }}>₹{historySummary.forfeited || 0}</div>
            <div className="kpi-note">{historySummary.skippedCount || 0} skipped · avg {avgWaitOverall}m</div>
          </div>
        </section>

        {/* Clean Tab Bar */}
        <div className="vd-tabs">
          <button
            type="button"
            className={`vd-tab ${activeTab === 'queue' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('queue')}
          >
            Live Queue ({queue.length})
          </button>
          <button
            type="button"
            className={`vd-tab ${activeTab === 'history' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            History ({history.length})
          </button>
          <button
            type="button"
            className={`vd-tab ${activeTab === 'reviews' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('reviews')}
          >
            Reviews ({reviewsData.reviewCount || 0})
          </button>
        </div>

        <div className="dash-grid">
          <section className="panel">
            {activeTab === 'queue' && (
              <>
                <div className="panel-head">
                  <div>
                    <h2>Live queue board</h2>
                    <p>Calling a token arms a persistent 5-minute auto-skip timer.</p>
                  </div>
                  <span className="pill pill-wait">{queue.length} active</span>
                </div>

                <form onSubmit={handleQrCheckIn} style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 200 }}
                    placeholder="Paste / scan customer QR code (B5....)"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-emerald btn-sm" disabled={busyId === 'qr' || !qrInput.trim()}>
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
                              {item.customerPhone ? (
                                <>
                                  {' · '}
                                  <a className="vd-phone-link" href={`tel:${item.customerPhone}`}>
                                    Call {item.customerPhone}
                                  </a>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === item.id} onClick={() => handleSkipToken(item.id)}>
                            Skip
                          </button>
                          <button type="button" className="btn btn-emerald btn-sm" disabled={busyId === item.id} onClick={() => handleCheckIn(item.id)}>
                            Check-in
                          </button>
                        </div>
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
                    <p>Book a token from the BasFive app or click <strong>+ Walk-in</strong> above.</p>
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
                                Joined {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {item.customerPhone ? (
                                <a className="vd-phone-link" href={`tel:${item.customerPhone}`}>
                                  {item.customerPhone}
                                </a>
                              ) : null}
                            </div>
                            {item.items?.length > 0 && (
                              <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 4 }}>
                                Prep: {item.items.map((it) => `${it.qty}× ${it.name}`).join(', ')}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="q-actions">
                          <button type="button" className="btn btn-amber btn-sm" disabled={busyId === item.id} onClick={() => handleCallToken(item.id)}>
                            Call
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === item.id} onClick={() => handleSkipToken(item.id)}>
                            Skip
                          </button>
                          <button type="button" className="btn btn-emerald btn-sm" disabled={busyId === item.id} onClick={() => handleCheckIn(item.id)}>
                            Done
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === 'history' && (
              <>
                <div className="panel-head">
                  <div>
                    <h2>Visit History &amp; Audit Log</h2>
                    <p>Completed check-ins, auto-skips, and customer cancellations.</p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={exportHistoryCsv}>
                    Export CSV ↓
                  </button>
                </div>

                {history.length === 0 ? (
                  <p className="dash-sub" style={{ textAlign: 'center', padding: '26px 0' }}>
                    No past visits recorded for this shop yet.
                  </p>
                ) : (
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Token</th>
                        <th>Customer</th>
                        <th>Status</th>
                        <th>Hold</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((row) => (
                        <tr key={row.id}>
                          <td><strong>#{row.tokenNumber}</strong></td>
                          <td>{row.customerName}</td>
                          <td>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 700,
                                color:
                                  row.status === 'COMPLETED'
                                    ? '#10b981'
                                    : row.status === 'SKIPPED'
                                    ? '#f87171'
                                    : '#f59e0b',
                              }}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td>₹{row.depositAmount}</td>
                          <td>
                            {row.status === 'SKIPPED' ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busyId === row.id}
                                onClick={() => handleRecallToken(row.id)}
                              >
                                Recall ↻
                              </button>
                            ) : (
                              <span style={{ opacity: 0.45, fontSize: 12 }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}

            {activeTab === 'reviews' && (
              <>
                <div className="panel-head">
                  <div>
                    <h2>Customer Ratings &amp; Reviews</h2>
                    <p>
                      {reviewsData.avgRating
                        ? `Average ${reviewsData.avgRating} ★ from ${reviewsData.reviewCount} review(s)`
                        : 'Live feedback submitted from the mobile app.'}
                    </p>
                  </div>
                </div>
                {reviewsData.reviews.length === 0 ? (
                  <p className="dash-sub" style={{ textAlign: 'center', padding: '26px 0' }}>
                    No customer reviews yet.
                  </p>
                ) : (
                  reviewsData.reviews.map((rev) => (
                    <div className="vd-review-row" key={rev.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{rev.userName}</strong>
                        <span style={{ color: '#f59e0b', fontWeight: 800, fontSize: 13.5 }}>
                          {'★'.repeat(rev.rating)}
                          {'☆'.repeat(5 - rev.rating)}
                        </span>
                      </div>
                      {rev.comment ? (
                        <p style={{ margin: '5px 0 0', fontSize: 13.5, opacity: 0.8 }}>{rev.comment}</p>
                      ) : null}
                      <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 4 }}>
                        {new Date(rev.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Hourly wait analytics</h2>
                <p>Live wait-time breakdown by hour.</p>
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
