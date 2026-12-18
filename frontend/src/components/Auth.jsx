import React, { useCallback, useEffect, useRef, useState } from 'react';
import './Auth.css';
import { apiFetch, saveSession, GOOGLE_CLIENT_ID } from '../api';

const ROLE_OPTIONS = [
  { value: 'owner', label: 'EV Owner', hint: 'Book mechanics and roadside help for your EV.' },
  { value: 'mechanic', label: 'Mechanic', hint: 'Receive and manage service bookings.' },
  { value: 'partner', label: 'Roadside Partner', hint: 'Handle towing and mobile mechanic requests.' }
];

const DEFAULT_PROFILE = {
  phone: '+92-300-0000000',
  city: 'Lahore',
  vehicleMake: 'Demo',
  vehicleModel: 'EV',
  vehicleYear: '2024',
  orgName: '',
  skills: 'Periodic Maintenance & Diagnostics, Battery Health Check',
  serviceTypes: 'Towing, Mobile Mechanic'
};

const HEADINGS = {
  login: ['Sign in', 'Enter your details to access your account.'],
  register: ['Create account', 'Register to connect with EV mechanics & roadside assistance.'],
  forgot: ['Forgot password', 'Enter your email and we will send you a 6-digit reset code.'],
  otp: ['Verify reset code', 'Enter the 6-digit code we sent to your email.'],
  reset: ['Set a new password', 'Choose a new password that meets the policy below.'],
  googleRole: ['Choose your role', 'Tell us how you will use EV-Care to finish creating your account.'],
  googleDetails: ['Your details', 'Add a few details for your role so we can personalize your dashboard.']
};

let googleScriptPromise = null;

function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      const onLoad = () => resolve();
      const onError = () => {
        googleScriptPromise = null;
        reject(new Error('Google script failed to load'));
      };
      const existing = document.getElementById('google-gsi-script');
      if (existing) {
        existing.addEventListener('load', onLoad, { once: true });
        existing.addEventListener('error', onError, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.id = 'google-gsi-script';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.addEventListener('load', onLoad, { once: true });
      script.addEventListener('error', onError, { once: true });
      document.head.appendChild(script);
    });
  }
  return googleScriptPromise;
}

export default function Auth({ onLoginSuccess }) {
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('owner');
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [otp, setOtp] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [signupToken, setSignupToken] = useState('');

  const googleButtonRef = useRef(null);
  const rememberMeRef = useRef(rememberMe);

  useEffect(() => {
    rememberMeRef.current = rememberMe;
  }, [rememberMe]);

  const goTo = (nextView) => {
    setView(nextView);
    setError('');
    setSuccessMsg('');
  };

  const updateProfile = (field) => (e) => {
    const value = e.target.value;
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const handleGoogleCredential = useCallback(
    async (response) => {
      if (!response?.credential) {
        setError('Google sign-in was cancelled or did not return a credential.');
        return;
      }
      setLoading(true);
      setError('');
      setSuccessMsg('');
      try {
        const res = await apiFetch('/api/auth/google', {
          method: 'POST',
          auth: false,
          body: { credential: response.credential, rememberMe: rememberMeRef.current }
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Google sign-in failed');

        if (data.requiresRoleSelection) {
          setSignupToken(data.signupToken);
          setRole('owner');
          setProfile(DEFAULT_PROFILE);
          setView('googleRole');
        } else {
          saveSession(data, rememberMeRef.current);
          if (onLoginSuccess) onLoginSuccess(data.user);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [onLoginSuccess]
  );

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return undefined;
    if (view !== 'login' && view !== 'register') return undefined;

    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !googleButtonRef.current) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleCredential
        });
        window.google.accounts.id.renderButton(googleButtonRef.current, {
          theme: 'outline',
          size: 'large',
          width: 320,
          text: 'continue_with'
        });
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load Google sign-in. Check your connection and try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [view, handleGoogleCredential]);

  const passwordRuleError = (value) => {
    if (value.length < 8) return 'Password must be at least 8 characters long.';
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
      return 'Password must include at least one letter and one number.';
    }
    return '';
  };

  const emailRuleError = (value) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      return 'Please enter a valid email address.';
    }
    return '';
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!email || !password) {
      setError('Email and password are required.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        auth: false,
        body: { email, password, rememberMe }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      saveSession(data, rememberMe);
      if (onLoginSuccess) onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    const emailIssue = emailRuleError(email);
    if (emailIssue) {
      setError(emailIssue);
      return;
    }
    const passwordIssue = passwordRuleError(password);
    if (passwordIssue) {
      setError(passwordIssue);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        auth: false,
        body: { name, email, password, role, profile, rememberMe }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      saveSession(data, rememberMe);
      if (onLoginSuccess) onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const emailIssue = emailRuleError(email);
    if (emailIssue) {
      setError(emailIssue);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not request password reset');
      setResetEmail(email.trim().toLowerCase());
      setSuccessMsg(data.message);
      setView('otp');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    const code = otp.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        auth: false,
        body: { email: resetEmail, otp: code }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid or expired OTP');
      setResetToken(data.resetToken);
      setOtp('');
      setSuccessMsg('OTP verified. Choose a new password.');
      setView('reset');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    const policyIssue = passwordRuleError(newPassword);
    if (policyIssue) {
      setError(policyIssue);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { resetToken, newPassword, confirmPassword }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Password reset failed');
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setSuccessMsg(data.message);
      setView('login');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleRoleContinue = (e) => {
    e.preventDefault();
    if (!role) {
      setError('Please select a role.');
      return;
    }
    setError('');
    setView('googleDetails');
  };

  const handleGoogleComplete = async (e) => {
    e.preventDefault();
    setError('');
    if (!role) {
      setError('Please select a role.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/auth/google/complete', {
        method: 'POST',
        auth: false,
        body: { signupToken, role, profile, rememberMe: rememberMeRef.current }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not complete registration');
      saveSession(data, rememberMeRef.current);
      if (onLoginSuccess) onLoginSuccess(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const renderRoleSelect = () => (
    <div className="field">
      <label htmlFor="role">I am a</label>
      <select id="role" value={role} onChange={(e) => setRole(e.target.value)}>
        {ROLE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <p className="field-hint">{ROLE_OPTIONS.find((opt) => opt.value === role)?.hint}</p>
    </div>
  );

  const renderProfileFields = () => (
    <>
      {role === 'owner' && (
        <>
          <div className="field-row">
            <div className="field">
              <label>Phone</label>
              <input type="tel" value={profile.phone} onChange={updateProfile('phone')} />
            </div>
            <div className="field">
              <label>City / Area</label>
              <input type="text" value={profile.city} onChange={updateProfile('city')} />
            </div>
          </div>
          <div className="field-row three">
            <div className="field">
              <label>EV Make</label>
              <input type="text" value={profile.vehicleMake} onChange={updateProfile('vehicleMake')} />
            </div>
            <div className="field">
              <label>EV Model</label>
              <input type="text" value={profile.vehicleModel} onChange={updateProfile('vehicleModel')} />
            </div>
            <div className="field">
              <label>Year</label>
              <input type="text" value={profile.vehicleYear} onChange={updateProfile('vehicleYear')} />
            </div>
          </div>
          <p className="field-hint">Demo values are prefilled for now — edit them to match your EV.</p>
        </>
      )}

      {role === 'mechanic' && (
        <>
          <div className="field">
            <label>Workshop / Display Name</label>
            <input
              type="text"
              placeholder="e.g. EV Care Workshop"
              value={profile.orgName}
              onChange={updateProfile('orgName')}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Phone</label>
              <input type="tel" value={profile.phone} onChange={updateProfile('phone')} />
            </div>
            <div className="field">
              <label>City / Area</label>
              <input type="text" value={profile.city} onChange={updateProfile('city')} />
            </div>
          </div>
          <div className="field">
            <label>Skills (comma separated)</label>
            <input type="text" value={profile.skills} onChange={updateProfile('skills')} />
          </div>
        </>
      )}

      {role === 'partner' && (
        <>
          <div className="field">
            <label>Business / Partner Name</label>
            <input
              type="text"
              placeholder="e.g. EV Rescue Partner"
              value={profile.orgName}
              onChange={updateProfile('orgName')}
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label>Phone</label>
              <input type="tel" value={profile.phone} onChange={updateProfile('phone')} />
            </div>
            <div className="field">
              <label>City / Area</label>
              <input type="text" value={profile.city} onChange={updateProfile('city')} />
            </div>
          </div>
          <div className="field">
            <label>Service Types (comma separated)</label>
            <input type="text" value={profile.serviceTypes} onChange={updateProfile('serviceTypes')} />
          </div>
        </>
      )}
    </>
  );

  const [title, subtitle] = HEADINGS[view] || HEADINGS.login;
  const showTabs = view === 'login' || view === 'register';
  const isWide = view === 'register' || view === 'googleDetails';

  return (
    <div className="login-page">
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

      <main className="login-form-wrap">
        <div className={`login-card${isWide ? ' is-wide' : ''}`}>
          <h2>{title}</h2>
          <p className="subtitle">{subtitle}</p>

          {showTabs && (
            <div className="auth-tabs">
              <button
                type="button"
                className={`btn-chip ${view === 'login' ? 'is-active' : ''}`}
                onClick={() => goTo('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`btn-chip ${view === 'register' ? 'is-active' : ''}`}
                onClick={() => goTo('register')}
              >
                Register
              </button>
            </div>
          )}

          {view === 'login' && (
            <form className="login-form" onSubmit={handleLogin}>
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
              <div className="form-row">
                <label className="remember">
                  <input
                    type="checkbox"
                    id="remember"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />{' '}
                  Remember me
                </label>
                <a
                  href="#forgot"
                  className="forgot"
                  onClick={(e) => {
                    e.preventDefault();
                    setResetEmail(email);
                    goTo('forgot');
                  }}
                >
                  Forgot password?
                </a>
              </div>

              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              {successMsg && <p className="error-text" role="alert" style={{ color: 'var(--success)' }}>{successMsg}</p>}

              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Please wait...' : 'Sign in'}
              </button>
            </form>
          )}

          {view === 'register' && (
            <form className="login-form" onSubmit={handleRegister}>
              <div className="field">
                <label htmlFor="reg-name">Full Name</label>
                <input
                  type="text"
                  id="reg-name"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-email">Email address</label>
                <input
                  type="email"
                  id="reg-email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-password">Password</label>
                <input
                  type="password"
                  id="reg-password"
                  placeholder="At least 8 characters, letters and numbers"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              {renderRoleSelect()}
              {renderProfileFields()}
              <div className="form-row">
                <label className="remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />{' '}
                  Remember me
                </label>
              </div>

              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Please wait...' : 'Create account'}
              </button>
            </form>
          )}

          {view === 'forgot' && (
            <form className="login-form" onSubmit={handleForgot}>
              <div className="field">
                <label htmlFor="forgot-email">Email address</label>
                <input
                  type="email"
                  id="forgot-email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Sending...' : 'Send reset code'}
              </button>
              <button type="button" className="link-btn" onClick={() => goTo('login')}>
                Back to sign in
              </button>
            </form>
          )}

          {view === 'otp' && (
            <form className="login-form" onSubmit={handleVerifyOtp}>
              <div className="field">
                <label htmlFor="otp">6-digit code</label>
                <input
                  type="text"
                  id="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder={resetEmail ? `Code sent to ${resetEmail}` : 'Enter the code from your email'}
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                />
              </div>
              {successMsg && <p className="error-text" role="alert" style={{ color: 'var(--success)' }}>{successMsg}</p>}
              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Verifying...' : 'Verify code'}
              </button>
              <button type="button" className="link-btn" onClick={() => goTo('forgot')}>
                Resend / change email
              </button>
            </form>
          )}

          {view === 'reset' && (
            <form className="login-form" onSubmit={handleResetPassword}>
              <div className="field">
                <label htmlFor="new-password">New password</label>
                <input
                  type="password"
                  id="new-password"
                  placeholder="At least 8 characters, letters and numbers"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="confirm-password">Confirm new password</label>
                <input
                  type="password"
                  id="confirm-password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              {successMsg && <p className="error-text" role="alert" style={{ color: 'var(--success)' }}>{successMsg}</p>}
              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Updating...' : 'Reset password'}
              </button>
            </form>
          )}

          {view === 'googleRole' && (
            <form className="login-form" onSubmit={handleGoogleRoleContinue}>
              <p className="field-hint">Your Google account is verified. One more step before we create your EV-Care account.</p>
              {renderRoleSelect()}
              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                Continue
              </button>
              <button type="button" className="link-btn" onClick={() => goTo('login')}>
                Cancel and go back
              </button>
            </form>
          )}

          {view === 'googleDetails' && (
            <form className="login-form" onSubmit={handleGoogleComplete}>
              <div className="role-summary">
                <span className="badge">Role</span>{' '}
                <strong>{ROLE_OPTIONS.find((opt) => opt.value === role)?.label || role}</strong>
              </div>
              {renderProfileFields()}
              {error && <p className="error-text" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
              <button type="submit" className="btn-primary" disabled={loading}>
                {loading ? 'Creating account...' : 'Complete registration'}
              </button>
              <button type="button" className="link-btn" onClick={() => { setError(''); setView('googleRole'); }}>
                Back
              </button>
            </form>
          )}

          {showTabs && (
            <>
              <div className="divider">or continue with</div>
              {GOOGLE_CLIENT_ID ? (
                <div className="google-btn-wrap" ref={googleButtonRef}></div>
              ) : (
                <button
                  type="button"
                  className="btn-social"
                  disabled
                  title="Set VITE_GOOGLE_CLIENT_ID to enable Google sign-in"
                >
                  Continue with Google (not configured)
                </button>
              )}
              <p className="signup-line">
                {view === 'login' ? 'New to EV-Care?' : 'Already have an account?'}{' '}
                <a
                  href="#toggle"
                  onClick={(e) => {
                    e.preventDefault();
                    goTo(view === 'login' ? 'register' : 'login');
                  }}
                >
                  {view === 'login' ? 'Create an account' : 'Sign in'}
                </a>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
