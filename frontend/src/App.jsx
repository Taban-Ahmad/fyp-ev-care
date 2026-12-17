import React, { useState } from 'react';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import './App.css';

function readSavedUser() {
  const saved = localStorage.getItem('ev_care_user');
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch {
    localStorage.clear();
    return null;
  }
}

function App() {
  const [user, setUser] = useState(readSavedUser);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
  };

  const handleLogout = () => {
    localStorage.clear();
    setUser(null);
  };

  if (!user) {
    return <Auth onLoginSuccess={handleLoginSuccess} />;
  }

  return <Dashboard user={user} onLogout={handleLogout} />;
}

export default App;
