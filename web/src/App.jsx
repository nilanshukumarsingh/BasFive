import React, { useEffect, useState } from 'react';
import { api } from './services/api';
import LandingPage from './pages/LandingPage.jsx';
import AuthPage from './pages/AuthPage.jsx';
import VendorDashboard from './pages/VendorDashboard.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('basfive_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [view, setView] = useState('landing'); // 'landing' | 'login' | 'signup'

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [view, user]);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Clear local session even if offline
    }
    localStorage.removeItem('basfive_access_token');
    localStorage.removeItem('basfive_refresh_token');
    localStorage.removeItem('basfive_user');
    setUser(null);
    setView('landing');
  };

  if (user) {
    if (user.role === 'ADMIN') {
      return <AdminDashboard user={user} onLogout={handleLogout} />;
    }
    return <VendorDashboard user={user} onLogout={handleLogout} />;
  }

  if (view === 'login' || view === 'signup') {
    return (
      <AuthPage
        key={view}
        initialMode={view}
        onAuthSuccess={setUser}
        onBackHome={() => setView('landing')}
      />
    );
  }

  return (
    <LandingPage
      onLogin={() => setView('login')}
      onSignup={() => setView('signup')}
    />
  );
}
