import React, { useMemo, useState } from 'react';
import { api } from '../services/api';
import ThemeToggle from '../components/ThemeToggle';

export default function AuthPage({ initialMode = 'login', onAuthSuccess, onBackHome }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialMode === 'login' ? 'vendor@basfive.app' : '');
  const [password, setPassword] = useState(initialMode === 'login' ? 'demo1234' : '');
  const [role, setRole] = useState('VENDOR');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [customerSuccess, setCustomerSuccess] = useState(null);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setCustomerSuccess(null);
    if (nextMode === 'login') {
      setEmail('vendor@basfive.app');
      setPassword('demo1234');
    } else {
      setEmail('');
      setPassword('');
    }
  };

  const passwordStrength = useMemo(() => {
    if (!password) return { label: '', pct: 0, color: 'transparent' };
    if (password.length < 6) return { label: 'Too short', pct: 25, color: 'var(--danger)' };
    const score =
      (password.length >= 8 ? 1 : 0) +
      (/\d/.test(password) ? 1 : 0) +
      (/[A-Z]/.test(password) ? 1 : 0) +
      (/[^A-Za-z0-9]/.test(password) ? 1 : 0);
    if (score <= 1) return { label: 'Fair', pct: 50, color: 'var(--amber)' };
    if (score === 2) return { label: 'Good', pct: 75, color: '#2563eb' };
    return { label: 'Strong', pct: 100, color: 'var(--emerald)' };
  }, [password]);

  const handleLogin = async (loginEmail, loginPassword) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/login', {
        email: loginEmail,
        password: loginPassword,
      });
      if (!['VENDOR', 'ADMIN'].includes(data.user.role)) {
        setError(
          'This account is a CUSTOMER account. Use the BasFive mobile app to book tokens, or sign in with a VENDOR or ADMIN account.'
        );
        return;
      }
      localStorage.setItem('basfive_access_token', data.accessToken);
      localStorage.setItem('basfive_refresh_token', data.refreshToken);
      localStorage.setItem('basfive_user', JSON.stringify(data.user));
      onAuthSuccess(data.user);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Could not reach the BasFive API on :5000. Make sure Docker containers are running.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/api/auth/register', {
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });
      if (data.user.role === 'VENDOR') {
        localStorage.setItem('basfive_access_token', data.accessToken);
        localStorage.setItem('basfive_refresh_token', data.refreshToken);
        localStorage.setItem('basfive_user', JSON.stringify(data.user));
        onAuthSuccess(data.user);
      } else {
        setCustomerSuccess(data.user);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Could not create account. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <header className="site-nav">
        <div className="site-nav-inner">
          <button type="button" className="brand-link brand-btn" onClick={onBackHome}>
            <img src="/icon.png" alt="BasFive" className="brand-icon-img" />
            <span className="brand-wordmark">BasFive</span>
          </button>
          <div className="site-nav-actions">
            <ThemeToggle />
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBackHome}>
              ← Back to home
            </button>
          </div>
        </div>
      </header>

      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => switchMode('signup')}
            >
              Create account
            </button>
          </div>

          {customerSuccess ? (
            <div className="success-panel">
              <div className="success-circle">✓</div>
              <h2>Account created</h2>
              <p className="auth-sub">
                Welcome, <strong>{customerSuccess.name}</strong>. Your wallet starts with{' '}
                <strong>₹{customerSuccess.walletBalance.toFixed(2)}</strong>. Sign in on the
                BasFive mobile app to book your first token.
              </p>
              <button
                type="button"
                className="btn btn-primary full-width"
                onClick={() => switchMode('login')}
              >
                Go to vendor sign in
              </button>
            </div>
          ) : (
            <>
              <h1 className="auth-title">
                {mode === 'login' ? 'Sign in to BasFive' : 'Create your account'}
              </h1>
              <p className="auth-sub">
                {mode === 'login'
                  ? 'Manage your live shop queue, timers, and hourly wait analytics.'
                  : 'Register as a shop vendor or customer in seconds.'}
              </p>

              {error && <div className="alert alert-err">{error}</div>}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (mode === 'login') {
                    handleLogin(email, password);
                  } else {
                    handleSignup();
                  }
                }}
                className="auth-form"
              >
                {mode === 'signup' && (
                  <>
                    <div className="field">
                      <label htmlFor="auth-name">Full name</label>
                      <input
                        id="auth-name"
                        name="name"
                        autoComplete="name"
                        className="input"
                        type="text"
                        placeholder="Nilanshu Kumar Singh"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="field" role="group" aria-labelledby="role-group-label">
                      <span id="role-group-label" className="field-label">
                        Account type
                      </span>
                      <div className="role-grid">
                        <button
                          type="button"
                          className={`role-card ${role === 'VENDOR' ? 'selected' : ''}`}
                          onClick={() => setRole('VENDOR')}
                        >
                          <div className="role-title">Shop Vendor</div>
                          <div className="role-sub">Manage live queue</div>
                        </button>
                        <button
                          type="button"
                          className={`role-card ${role === 'CUSTOMER' ? 'selected' : ''}`}
                          onClick={() => setRole('CUSTOMER')}
                        >
                          <div className="role-title">Customer</div>
                          <div className="role-sub">Book tokens (₹500)</div>
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="field">
                  <label htmlFor="auth-email">Email address</label>
                  <input
                    id="auth-email"
                    name="email"
                    autoComplete="email"
                    className="input"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="auth-password">Password</label>
                  <div className="input-wrap">
                    <input
                      id="auth-password"
                      name="password"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      className="input"
                      style={{ paddingRight: 60 }}
                      type={showPassword ? 'text' : 'password'}
                      placeholder={mode === 'signup' ? 'Minimum 6 characters' : '••••••••'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="input-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>

                  {mode === 'signup' && password.length > 0 && (
                    <div className="strength-row">
                      <div className="strength-track">
                        <div
                          className="strength-fill"
                          style={{
                            width: `${passwordStrength.pct}%`,
                            background: passwordStrength.color,
                          }}
                        />
                      </div>
                      <span className="strength-text" style={{ color: passwordStrength.color }}>
                        {passwordStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                <button type="submit" className="btn btn-primary full-width" disabled={loading}>
                  {loading
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                    ? 'Sign in'
                    : role === 'VENDOR'
                    ? 'Create vendor account'
                    : 'Create customer account'}
                </button>
              </form>

              {mode === 'login' && (
                <>
                  <div className="divider">or</div>
                  <button
                    type="button"
                    className="btn btn-secondary full-width"
                    disabled={loading}
                    onClick={() => handleLogin('vendor@basfive.app', 'demo1234')}
                  >
                    Quick demo vendor login
                  </button>
                  <div className="demo-note">
                    <span>Demo credentials</span>
                    <code>vendor@basfive.app · demo1234</code>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
