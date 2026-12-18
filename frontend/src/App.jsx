import React, { useEffect, useState } from 'react';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import MechanicDashboard from './components/MechanicDashboard';
import PartnerDashboard from './components/PartnerDashboard';
import {
  apiFetch,
  clearSession,
  getAccessToken,
  getRefreshToken,
  getStoredUser
} from './api';

function App() {
  const [user, setUser] = useState(() => {
    const hasToken = getAccessToken() || getRefreshToken();
    return hasToken ? getStoredUser() : null;
  });
  const [bootstrapping, setBootstrapping] = useState(
    () => Boolean((getAccessToken() || getRefreshToken()) && getStoredUser())
  );

  useEffect(() => {
    let cancelled = false;
    const onExpired = () => {
      clearSession();
      setUser(null);
      setBootstrapping(false);
    };
    window.addEventListener('ev-care-session-expired', onExpired);

    const bootstrap = async () => {
      if (!getAccessToken() && !getRefreshToken()) {
        setBootstrapping(false);
        return;
      }
      try {
        const res = await apiFetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) setUser(data.user);
        } else if (!cancelled) {
          clearSession();
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          clearSession();
          setUser(null);
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
      window.removeEventListener('ev-care-session-expired', onExpired);
    };
  }, []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', {
        method: 'POST',
        body: { refreshToken: getRefreshToken() }
      });
    } catch {
      /* ignore network errors during logout */
    }
    clearSession();
    setUser(null);
  };

  if (bootstrapping) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Restoring your session...
      </div>
    );
  }

  if (!user) {
    return <Auth onLoginSuccess={handleLoginSuccess} />;
  }

  if (user.role === 'mechanic') {
    return <MechanicDashboard user={user} onLogout={handleLogout} />;
  }

  if (user.role === 'partner') {
    return <PartnerDashboard user={user} onLogout={handleLogout} />;
  }

  return <Dashboard user={user} onLogout={handleLogout} />;
}

export default App;
