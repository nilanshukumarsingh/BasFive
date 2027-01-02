import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import ThemeToggle from '../components/ThemeToggle';

const STATUS_STYLE = {
  APPROVED: { bg: 'rgba(16,185,129,0.14)', fg: '#10b981' },
  PENDING: { bg: 'rgba(245,158,11,0.15)', fg: '#f59e0b' },
  REJECTED: { bg: 'rgba(239,68,68,0.14)', fg: '#f87171' },
  SUSPENDED: { bg: 'rgba(239,68,68,0.14)', fg: '#f87171' },
};

export default function AdminDashboard({ user, onLogout }) {
  const [tab, setTab] = useState('pending'); // 'pending' | 'shops' | 'users' | 'logs'
  const [overview, setOverview] = useState(null);
  const [shops, setShops] = useState([]);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback((p) => (p?.text === text ? null : p)), 4000);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [ovRes, shRes, uRes, lRes] = await Promise.all([
        api.get('/api/admin/overview'),
        api.get('/api/admin/shops'),
        api.get('/api/admin/users', { params: userSearch ? { q: userSearch } : undefined }),
        api.get('/api/admin/audit-logs'),
      ]);
      setOverview(ovRes.data);
      setShops(shRes.data.shops || []);
      setUsers(uRes.data.users || []);
      setLogs(lRes.data.logs || []);
    } catch (err) {
      notify('err', err.response?.data?.error || 'Failed to load admin portal');
    }
  }, [notify, userSearch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const verifyShop = async (shopId, action) => {
    const reason =
      action === 'REJECT' || action === 'SUSPEND'
        ? window.prompt(`Optional reason to ${action.toLowerCase()} this shop:`) || ''
        : '';
    setBusyId(shopId);
    try {
      const { data } = await api.patch(`/api/admin/shops/${shopId}/verify`, { action, reason });
      notify('ok', data.message);
      await loadAll();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const toggleSuspendUser = async (target) => {
    setBusyId(target.id);
    try {
      const { data } = await api.patch(`/api/admin/users/${target.id}/suspend`, {
        suspend: !target.isSuspended,
        reason: target.isSuspended ? 'Restored by admin' : 'Suspended by admin',
      });
      notify('ok', data.message);
      await loadAll();
    } catch (err) {
      notify('err', err.response?.data?.error || 'Could not update user');
    } finally {
      setBusyId(null);
    }
  };

  const pendingShops = shops.filter((s) => s.verificationStatus === 'PENDING');

  return (
    <div className="dash-root">
      <header className="site-nav is-scrolled">
        <div className="site-nav-inner">
          <div className="brand-link">
            <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
            <span className="brand-wordmark">BasFive</span>
            <span className="brand-tag" style={{ background: 'rgba(242,101,43,0.16)', color: '#f2652b' }}>
              Admin
            </span>
          </div>

          <div className="site-nav-actions">
            <span className="live-chip">
              <span className="status-dot" />
              {user.email}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll}>
              Refresh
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
            <h1>Platform Admin &amp; Verification</h1>
            <p className="dash-sub">
              Approve new vendor shops, monitor platform volume, suspend abusive accounts, and review audit logs.
            </p>
          </div>
        </div>

        {feedback && (
          <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
            {feedback.text}
          </div>
        )}

        {/* Platform KPI Strip */}
        <section className="vd-metrics">
          <div className="vd-metric">
            <div className="kpi-lbl">Pending shops</div>
            <div className="kpi-num amber">{overview?.shops?.pending_shops ?? pendingShops.length}</div>
            <div className="kpi-note">Awaiting verification</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Approved shops</div>
            <div className="kpi-num emerald">{overview?.shops?.approved_shops ?? 0}</div>
            <div className="kpi-note">Live on Discover</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Users</div>
            <div className="kpi-num">{overview?.users?.total_users ?? users.length}</div>
            <div className="kpi-note">{overview?.users?.total_vendors ?? 0} vendors</div>
          </div>
          <div className="vd-metric">
            <div className="kpi-lbl">Refunded / Forfeited</div>
            <div className="kpi-num">₹{overview?.ledger?.totalRefunded ?? 0}</div>
            <div className="kpi-note">₹{overview?.ledger?.totalForfeited ?? 0} no-shows</div>
          </div>
        </section>

        {/* Admin Tabs */}
        <div className="vd-tabs">
          <button type="button" className={`vd-tab ${tab === 'pending' ? 'is-active' : ''}`} onClick={() => setTab('pending')}>
            Pending Approvals ({pendingShops.length})
          </button>
          <button type="button" className={`vd-tab ${tab === 'shops' ? 'is-active' : ''}`} onClick={() => setTab('shops')}>
            All Shops ({shops.length})
          </button>
          <button type="button" className={`vd-tab ${tab === 'users' ? 'is-active' : ''}`} onClick={() => setTab('users')}>
            Users &amp; Vendors ({users.length})
          </button>
          <button type="button" className={`vd-tab ${tab === 'logs' ? 'is-active' : ''}`} onClick={() => setTab('logs')}>
            Audit Log ({logs.length})
          </button>
        </div>

        <section className="panel">
          {(tab === 'pending' || tab === 'shops') && (
            <>
              <div className="panel-head">
                <div>
                  <h2>{tab === 'pending' ? 'Shops awaiting approval' : 'All registered shops'}</h2>
                  <p>
                    {tab === 'pending'
                      ? 'New vendor shops stay hidden from public Discover until approved.'
                      : 'Approve, reject, or suspend any shop across the platform.'}
                  </p>
                </div>
              </div>

              {(tab === 'pending' ? pendingShops : shops).length === 0 ? (
                <p className="dash-sub" style={{ textAlign: 'center', padding: '26px 0' }}>
                  {tab === 'pending' ? 'All caught up — no pending shop approvals.' : 'No shops found.'}
                </p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Shop</th>
                      <th>Owner</th>
                      <th>Hold</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(tab === 'pending' ? pendingShops : shops).map((s) => {
                      const st = STATUS_STYLE[s.verificationStatus] || STATUS_STYLE.PENDING;
                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.name}</strong>
                            <div style={{ fontSize: 12, opacity: 0.65 }}>{s.category} · {s.avgServiceMins}m avg</div>
                          </td>
                          <td>
                            {s.ownerName}
                            <div style={{ fontSize: 12, opacity: 0.65 }}>{s.ownerEmail}</div>
                          </td>
                          <td>₹{s.depositAmount}</td>
                          <td>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '3px 9px',
                                borderRadius: 999,
                                fontSize: 11,
                                fontWeight: 800,
                                background: st.bg,
                                color: st.fg,
                              }}
                            >
                              {s.verificationStatus}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {s.verificationStatus !== 'APPROVED' && (
                                <button
                                  type="button"
                                  className="btn btn-emerald btn-sm"
                                  disabled={busyId === s.id}
                                  onClick={() => verifyShop(s.id, 'APPROVE')}
                                >
                                  Approve
                                </button>
                              )}
                              {s.verificationStatus === 'PENDING' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={busyId === s.id}
                                  onClick={() => verifyShop(s.id, 'REJECT')}
                                >
                                  Reject
                                </button>
                              )}
                              {s.verificationStatus === 'APPROVED' && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={busyId === s.id}
                                  onClick={() => verifyShop(s.id, 'SUSPEND')}
                                >
                                  Suspend
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </>
          )}

          {tab === 'users' && (
            <>
              <div className="panel-head">
                <div>
                  <h2>Users &amp; Vendors</h2>
                  <p>Search accounts and suspend or restore access instantly.</p>
                </div>
                <input
                  className="input"
                  style={{ maxWidth: 260 }}
                  placeholder="Search name or email..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Wallet</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.name}</strong>
                        {u.isSuspended && (
                          <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 800, color: '#f87171' }}>
                            SUSPENDED
                          </span>
                        )}
                      </td>
                      <td>{u.email}</td>
                      <td>{u.role}</td>
                      <td>₹{u.walletBalance.toFixed(2)}</td>
                      <td>
                        {u.role === 'ADMIN' ? (
                          <span style={{ opacity: 0.45, fontSize: 12 }}>Protected</span>
                        ) : (
                          <button
                            type="button"
                            className={`btn btn-sm ${u.isSuspended ? 'btn-emerald' : 'btn-secondary'}`}
                            disabled={busyId === u.id}
                            onClick={() => toggleSuspendUser(u)}
                          >
                            {u.isSuspended ? 'Restore' : 'Suspend'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {tab === 'logs' && (
            <>
              <div className="panel-head">
                <div>
                  <h2>Admin Audit Log</h2>
                  <p>Immutable record of every approval, rejection, and suspension.</p>
                </div>
              </div>
              {logs.length === 0 ? (
                <p className="dash-sub" style={{ textAlign: 'center', padding: '26px 0' }}>
                  No admin actions recorded yet.
                </p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Admin</th>
                      <th>Action</th>
                      <th>Target</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id}>
                        <td>{new Date(l.created_at).toLocaleString()}</td>
                        <td>{l.admin_name}</td>
                        <td><strong>{l.action}</strong></td>
                        <td>{l.target_type} · {String(l.target_id).slice(0, 8)}</td>
                        <td>{l.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
