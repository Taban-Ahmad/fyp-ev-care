import React, { useState } from 'react';
import './Auth.css';

export default function Auth({ onLoginSuccess }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
    const payload = isLogin ? { email, password } : { name, email, password };

    try {
      const response = await fetch(`http://localhost:5000${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      setSuccessMsg(data.message || 'Success!');
      if (data.token) {
        localStorage.setItem('ev_care_token', data.token);
        localStorage.setItem('ev_care_user', JSON.stringify(data.user));
        if (onLoginSuccess) {
          onLoginSuccess(data.user);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      setError('Please enter your email address first.');
      return;
    }
    try {
      const response = await fetch('http://localhost:5000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await response.json();
      setSuccessMsg(data.message + (data.debugOtp ? ` (Debug OTP: ${data.debugOtp})` : ''));
    } catch (err) {
      setError('Failed to send password reset OTP');
    }
  };

  return (
    <div className="login-page">
      {/* Brand panel */}
      <section className="login-hero">
        <div className="logo">
          <div className="logo-name" style={{ color: '#fff' }}>⚡ EV-Care</div>
          <div className="logo-tag" style={{ color: 'rgba(255,255,255,0.75)' }}>SMART MOBILITY PLATFORM</div>
        </div>

        <div className="hero-copy">
          <span className="badge">Welcome back</span>
          <h1>Care for your EV, wherever you are.</h1>
          <p>Book local mechanics, request urgent towing, track providers in real time and find charging points that suit your vehicle.</p>
          <ul className="hero-list">
            <li>Book trusted mechanics and garages</li>
            <li>Live tracking with ETA and navigation</li>
            <li>Find compatible charging and swapping stations</li>
          </ul>
        </div>

        <div className="logo-tag" style={{ color: 'rgba(255,255,255,0.6)' }}>© 2026 EV-Care System · Lahore, Pakistan</div>
      </section>

      {/* Form panel */}
      <main className="login-form-wrap">
        <div className="login-card">
          <h2>{isLogin ? 'Sign in' : 'Create account'}</h2>
          <p className="subtitle">{isLogin ? 'Enter your details to access your account.' : 'Register to connect with EV mechanics & roadside assistance.'}</p>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
            <button 
              type="button"
              className={`btn-chip ${isLogin ? 'is-active' : ''}`}
              style={{ flex: 1, textAlign: 'center', borderRadius: '8px' }}
              onClick={() => { setIsLogin(true); setError(''); setSuccessMsg(''); }}
            >
              Sign In
            </button>
            <button 
              type="button"
              className={`btn-chip ${!isLogin ? 'is-active' : ''}`}
              style={{ flex: 1, textAlign: 'center', borderRadius: '8px' }}
              onClick={() => { setIsLogin(false); setError(''); setSuccessMsg(''); }}
            >
              Register
            </button>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            {!isLogin && (
              <div className="field">
                <label>Full Name</label>
                <input 
                  type="text" 
                  placeholder="Enter your full name" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  required 
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email address</label>
              <input 
                type="email" 
                id="email" 
                placeholder="you@example.com" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                required 
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input 
                type="password" 
                id="password" 
                placeholder="Enter your password" 
                value={password} 
                onChange={(e) => setPassword(e.target.value)} 
                required 
              />
            </div>

            {isLogin && (
              <div className="form-row">
                <label className="remember">
                  <input type="checkbox" id="remember" /> Remember me
                </label>
                <a href="#forgot" className="forgot" onClick={(e) => { e.preventDefault(); handleForgotPassword(); }}>
                  Forgot password?
                </a>
              </div>
            )}

            {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
            {successMsg && <p className="error-text" role="alert" style={{ color: 'var(--success)' }}>{successMsg}</p>}

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Please wait...' : (isLogin ? 'Sign in' : 'Create account')}
            </button>
          </form>

          <div className="divider">or continue with</div>

          <button type="button" className="btn-social" onClick={() => alert('Google OAuth sign-in integration ready')}>
            Continue with Google
          </button>

          <p className="signup-line">
            {isLogin ? 'New to EV-Care?' : 'Already have an account?'}{' '}
            <a href="#toggle" onClick={(e) => { e.preventDefault(); setIsLogin(!isLogin); }}>
              {isLogin ? 'Create an account' : 'Sign in'}
            </a>
          </p>
        </div>
      </main>
    </div>
  );
}
