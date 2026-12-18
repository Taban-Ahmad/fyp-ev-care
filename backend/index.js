require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { one, many, run, transaction } = require('./db');
const mailer = require('./mailer');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'ev_care_super_secret_jwt_key_2026';
const ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || '15m';
const REFRESH_TOKEN_TTL_DAYS = Math.max(1, parseInt(process.env.REFRESH_TOKEN_TTL_DAYS || '30', 10));
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const ROLES = ['owner', 'mechanic', 'partner'];
const DEMO_PROFILE_BASE = { phone: '+92-300-0000000', city: 'Lahore' };

const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173'
];
const envOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);
const allowedOrigins = new Set([...defaultOrigins, ...envOrigins]);

app.set('trust proxy', 4);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin) || /^https:\/\/[a-z0-9-]+\.amplify\.app$/i.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    }
  })
);
app.use(express.json());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Average provider speed ~24 km/h => 0.4 km/min
function etaFromDistance(km) {
  return Math.max(1, Math.ceil(km / 0.4));
}

function parseMechanic(row) {
  return {
    id: row.id,
    name: row.name,
    skills: JSON.parse(row.skills),
    lat: row.lat,
    lng: row.lng,
    serviceRadiusKm: row.service_radius_km,
    available: !!row.available,
    rating: row.rating,
    baseFee: row.base_fee
  };
}

function parsePartner(row) {
  return {
    id: row.id,
    name: row.name,
    serviceTypes: JSON.parse(row.service_types),
    lat: row.lat,
    lng: row.lng,
    serviceRadiusKm: row.service_radius_km,
    available: !!row.available,
    rating: row.rating
  };
}

async function getHistory(requestId) {
  return many('SELECT status, at FROM status_history WHERE request_id = $1 ORDER BY id ASC', [requestId]);
}

async function addHistory(requestId, status) {
  await run('INSERT INTO status_history (request_id, status, at) VALUES ($1, $2, $3)', [
    requestId,
    status,
    new Date().toISOString()
  ]);
}

async function hydrate(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    ownerId: row.owner_id,
    providerId: row.provider_id,
    providerName: row.provider_name,
    vehicle: row.vehicle,
    category: row.category,
    emergencyType: row.emergency_type,
    description: row.description,
    scheduledAt: row.scheduled_at,
    address: row.address,
    location: row.lat != null ? { lat: row.lat, lng: row.lng } : null,
    providerLocation:
      row.provider_lat != null ? { lat: row.provider_lat, lng: row.provider_lng } : null,
    etaMinutes: row.eta_minutes,
    status: row.status,
    completionNotes: row.completion_notes,
    invoiceAmount: row.invoice_amount,
    report: row.report ? JSON.parse(row.report) : null,
    createdAt: row.created_at,
    history: await getHistory(row.id)
  };
}

async function getRequestById(id) {
  return hydrate(await one('SELECT * FROM service_requests WHERE id = $1', [id]));
}

function hashToken(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function parseUser(row) {
  if (!row) return null;
  let profile = null;
  if (row.profile) {
    try {
      profile = JSON.parse(row.profile);
    } catch (err) {
      profile = null;
    }
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    profile,
    createdAt: row.created_at
  };
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function passwordPolicyError(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number';
  }
  return null;
}

function buildProfile(role, raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const text = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);
  const list = (value, fallback) => {
    const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
    const cleaned = items.map((item) => String(item).trim()).filter(Boolean);
    return cleaned.length ? cleaned : fallback;
  };

  if (role === 'mechanic') {
    return {
      phone: text(input.phone, DEMO_PROFILE_BASE.phone),
      city: text(input.city, DEMO_PROFILE_BASE.city),
      orgName: text(input.orgName, 'EV Care Workshop'),
      skills: list(input.skills, ['Periodic Maintenance & Diagnostics', 'Battery Health Check'])
    };
  }
  if (role === 'partner') {
    return {
      phone: text(input.phone, DEMO_PROFILE_BASE.phone),
      city: text(input.city, DEMO_PROFILE_BASE.city),
      orgName: text(input.orgName, 'EV Rescue Partner'),
      serviceTypes: list(input.serviceTypes, ['Towing', 'Mobile Mechanic'])
    };
  }
  return {
    phone: text(input.phone, DEMO_PROFILE_BASE.phone),
    city: text(input.city, DEMO_PROFILE_BASE.city),
    vehicleMake: text(input.vehicleMake, 'Demo'),
    vehicleModel: text(input.vehicleModel, 'EV'),
    vehicleYear: text(input.vehicleYear, '2024')
  };
}

async function createSession(user, { rememberMe = false } = {}) {
  const sessionId = crypto.randomUUID();
  const refreshToken = crypto.randomBytes(48).toString('hex');
  const days = rememberMe ? REFRESH_TOKEN_TTL_DAYS : 1;
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  await run(
    'INSERT INTO sessions (id, user_id, refresh_token_hash, created_at, expires_at) VALUES ($1, $2, $3, $4, $5)',
    [sessionId, user.id, hashToken(refreshToken), createdAt, expiresAt]
  );

  const accessToken = jwt.sign(
    { id: user.id, email: user.email, role: user.role, sid: sessionId },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL }
  );
  const decoded = jwt.decode(accessToken);
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: new Date(decoded.exp * 1000).toISOString(),
    token: accessToken
  };
}

async function authPayload(user, { rememberMe = false } = {}) {
  return { ...(await createSession(user, { rememberMe })), user: parseUser(user) };
}

function canManageRequest(user, request) {
  if (!user || !request) return false;
  if (user.role === 'owner') return request.ownerId === user.id;
  if (user.role === 'mechanic') return request.type === 'booking';
  if (user.role === 'partner') return request.type === 'emergency';
  return false;
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.purpose || !payload.sid) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    const session = await one('SELECT * FROM sessions WHERE id = $1', [payload.sid]);
    if (!session || session.revoked_at || session.user_id !== payload.id) {
      return res.status(401).json({ error: 'Session has been revoked or expired' });
    }
    if (Date.parse(session.expires_at) <= Date.now()) {
      return res.status(401).json({ error: 'Session has expired' });
    }
    const user = await one('SELECT * FROM users WHERE id = $1', [payload.id]);
    if (!user) return res.status(401).json({ error: 'User no longer exists' });
    req.user = { id: user.id, email: user.email, role: user.role, name: user.name, sid: session.id };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to access this resource' });
    }
    return next();
  };
}

function newRequestId(prefix) {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
app.get('/', (req, res) => {
  res.json({ status: 'EV Care Backend API is running (Sprint 1)', db: 'postgres' });
});

// ---------------------------------------------------------------------------
// Auth (LG-01 to LG-05, S1-1 to S1-4)
// ---------------------------------------------------------------------------
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, password, profile } = req.body || {};
    const email = normalizeEmail(req.body?.email);
    const role = req.body?.role || 'owner';

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    const policyError = passwordPolicyError(password);
    if (policyError) return res.status(400).json({ error: policyError });
    if (!ROLES.includes(role)) {
      return res.status(400).json({ error: 'Role must be one of: EV Owner, Mechanic, Partner' });
    }

    const existing = await one('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const id = crypto.randomUUID();
    await run(
      'INSERT INTO users (id, name, email, password, role, profile, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        id,
        name.trim(),
        email,
        hashedPassword,
        role,
        JSON.stringify(buildProfile(role, profile)),
        new Date().toISOString()
      ]
    );

    const user = await one('SELECT * FROM users WHERE id = $1', [id]);
    return res.status(201).json({
      message: 'Registration successful',
      ...(await authPayload(user, { rememberMe: !!req.body?.rememberMe }))
    });
  } catch (err) {
    return res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const { password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await one('SELECT * FROM users WHERE email = $1', [email]);
    if (!user || !user.password) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: 'Invalid email or password' });

    return res.json({
      message: 'Login successful',
      ...(await authPayload(user, { rememberMe: !!req.body?.rememberMe }))
    });
  } catch (err) {
    return res.status(500).json({ error: 'Server error during login' });
  }
});

app.post('/api/auth/refresh', async (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ error: 'A refresh token is required' });

  const session = await one('SELECT * FROM sessions WHERE refresh_token_hash = $1', [hashToken(refreshToken)]);
  if (!session || session.revoked_at || Date.parse(session.expires_at) <= Date.now()) {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }

  const user = await one('SELECT * FROM users WHERE id = $1', [session.user_id]);
  if (!user) return res.status(401).json({ error: 'User no longer exists' });

  await run('UPDATE sessions SET revoked_at = $1 WHERE id = $2', [new Date().toISOString(), session.id]);
  const rememberMe =
    Date.parse(session.expires_at) - Date.parse(session.created_at) > 36 * 60 * 60 * 1000;
  return res.json({ message: 'Token refreshed', ...(await authPayload(user, { rememberMe })) });
});

app.post('/api/auth/logout', authenticate, async (req, res) => {
  const now = new Date().toISOString();
  await run('UPDATE sessions SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL', [now, req.user.sid]);

  const { refreshToken } = req.body || {};
  if (refreshToken) {
    await run(
      'UPDATE sessions SET revoked_at = $1 WHERE refresh_token_hash = $2 AND user_id = $3 AND revoked_at IS NULL',
      [now, hashToken(refreshToken), req.user.id]
    );
  }
  res.json({ message: 'Logout successful' });
});

app.get('/api/auth/me', authenticate, async (req, res) => {
  const user = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  res.json({ user: parseUser(user) });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  if (!mailer.isConfigured()) {
    return res.status(503).json({ error: 'Email delivery is not configured on the server' });
  }

  const email = normalizeEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Email is required' });

  const genericMessage = 'If the email is registered, a password reset OTP has been sent.';
  const user = await one('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) return res.json({ message: genericMessage });

  try {
    const otp = String(crypto.randomInt(100000, 1000000));
    const now = Date.now();
    await run('UPDATE reset_tokens SET consumed_at = $1 WHERE user_id = $2 AND consumed_at IS NULL', [
      new Date(now).toISOString(),
      user.id
    ]);
    await run(
      'INSERT INTO reset_tokens (user_id, otp_hash, attempts, created_at, expires_at) VALUES ($1, $2, 0, $3, $4)',
      [
        user.id,
        hashToken(otp),
        new Date(now).toISOString(),
        new Date(now + OTP_TTL_MINUTES * 60 * 1000).toISOString()
      ]
    );

    await mailer.sendPasswordResetEmail(user.email, otp);
    return res.json({ message: genericMessage });
  } catch (err) {
    return res.status(502).json({ error: 'Unable to send the password reset email. Please try again later.' });
  }
});

app.post('/api/auth/verify-otp', async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const otp = req.body?.otp != null ? String(req.body.otp).trim() : '';
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP are required' });

  const user = await one('SELECT * FROM users WHERE email = $1', [email]);
  if (!user) return res.status(400).json({ error: 'Invalid or expired OTP' });

  const record = await one(
    'SELECT * FROM reset_tokens WHERE user_id = $1 AND consumed_at IS NULL ORDER BY id DESC LIMIT 1',
    [user.id]
  );
  if (!record || record.attempts >= OTP_MAX_ATTEMPTS || Date.parse(record.expires_at) <= Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired OTP' });
  }

  if (record.otp_hash !== hashToken(otp)) {
    await run('UPDATE reset_tokens SET attempts = attempts + 1 WHERE id = $1', [record.id]);
    return res.status(400).json({ error: 'Invalid or expired OTP' });
  }

  await run('UPDATE reset_tokens SET consumed_at = $1 WHERE id = $2', [new Date().toISOString(), record.id]);
  const resetToken = jwt.sign({ purpose: 'password_reset', id: user.id }, JWT_SECRET, { expiresIn: '15m' });
  return res.json({ message: 'OTP verified successfully', resetToken });
});

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const { resetToken, newPassword, confirmPassword } = req.body || {};
    if (!resetToken) return res.status(400).json({ error: 'A valid reset session is required' });

    let payload;
    try {
      payload = jwt.verify(resetToken, JWT_SECRET);
    } catch (err) {
      return res.status(400).json({ error: 'Reset session is invalid or has expired' });
    }
    if (payload.purpose !== 'password_reset') {
      return res.status(400).json({ error: 'Reset session is invalid or has expired' });
    }

    const policyError = passwordPolicyError(newPassword);
    if (policyError) return res.status(400).json({ error: policyError });
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    const user = await one('SELECT * FROM users WHERE id = $1', [payload.id]);
    if (!user) return res.status(400).json({ error: 'Account no longer exists' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const now = new Date().toISOString();
    await transaction(async (client) => {
      await client.query('UPDATE users SET password = $1 WHERE id = $2', [hashedPassword, user.id]);
      await client.query('UPDATE sessions SET revoked_at = $1 WHERE user_id = $2 AND revoked_at IS NULL', [
        now,
        user.id
      ]);
      await client.query('UPDATE reset_tokens SET consumed_at = $1 WHERE user_id = $2 AND consumed_at IS NULL', [
        now,
        user.id
      ]);
    });

    return res.json({ message: 'Password reset successful. Please sign in with your new password.' });
  } catch (err) {
    return res.status(500).json({ error: 'Server error during password reset' });
  }
});

app.post('/api/auth/google', async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(503).json({ error: 'Google sign-in is not configured on the server' });

  const credential = req.body?.credential;
  if (!credential) return res.status(400).json({ error: 'Google credential is required' });

  try {
    const client = new OAuth2Client(clientId);
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      return res.status(401).json({ error: 'Google account email could not be verified' });
    }

    const email = normalizeEmail(payload.email);
    let user = await one('SELECT * FROM users WHERE google_id = $1', [payload.sub]);
    if (!user) {
      user = await one('SELECT * FROM users WHERE email = $1', [email]);
      if (user) {
        await run('UPDATE users SET google_id = $1 WHERE id = $2', [payload.sub, user.id]);
        user = await one('SELECT * FROM users WHERE id = $1', [user.id]);
      }
    }

    if (user) {
      return res.json({
        message: 'Login successful',
        ...(await authPayload(user, { rememberMe: !!req.body?.rememberMe }))
      });
    }

    const signupToken = jwt.sign(
      {
        purpose: 'google_signup',
        googleId: payload.sub,
        email,
        name: payload.name || email.split('@')[0],
        picture: payload.picture || null
      },
      JWT_SECRET,
      { expiresIn: '10m' }
    );
    return res.json({ requiresRoleSelection: true, signupToken });
  } catch (err) {
    return res.status(401).json({ error: 'Google authentication failed. Please try again.' });
  }
});

app.post('/api/auth/google/complete', async (req, res) => {
  try {
    const { signupToken, role, profile } = req.body || {};
    if (!signupToken) return res.status(400).json({ error: 'Google sign-up session is required' });

    let payload;
    try {
      payload = jwt.verify(signupToken, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Google sign-up session expired. Please sign in with Google again.' });
    }
    if (payload.purpose !== 'google_signup') {
      return res.status(401).json({ error: 'Google sign-up session is invalid' });
    }
    if (!ROLES.includes(role)) {
      return res.status(400).json({ error: 'Please select a valid role' });
    }

    const email = normalizeEmail(payload.email);
    const existing = await one('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account already exists with this email' });
    }

    const id = crypto.randomUUID();
    await run(
      'INSERT INTO users (id, name, email, password, role, google_id, profile, created_at) VALUES ($1, $2, $3, NULL, $4, $5, $6, $7)',
      [
        id,
        payload.name || email.split('@')[0],
        email,
        role,
        payload.googleId,
        JSON.stringify(buildProfile(role, profile)),
        new Date().toISOString()
      ]
    );

    const user = await one('SELECT * FROM users WHERE id = $1', [id]);
    return res.status(201).json({
      message: 'Registration successful',
      ...(await authPayload(user, { rememberMe: !!req.body?.rememberMe }))
    });
  } catch (err) {
    return res.status(500).json({ error: 'Server error during Google sign-up' });
  }
});

// ---------------------------------------------------------------------------
// Mechanic search (BK-03)
// ---------------------------------------------------------------------------
app.get('/api/mechanics', async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ error: 'A valid owner location (lat, lng) is required' });
  }

  const rows = await many('SELECT * FROM mechanics');
  const results = rows
    .map(parseMechanic)
    .map((m) => ({ ...m, distanceKm: Math.round(distanceKm(lat, lng, m.lat, m.lng) * 10) / 10 }))
    .filter((m) => m.distanceKm <= m.serviceRadiusKm && m.available)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (results.length === 0) {
    return res.status(404).json({ error: 'No mechanics currently serve your location', mechanics: [] });
  }
  return res.json({ mechanics: results });
});

// ---------------------------------------------------------------------------
// Bookings (BK-04 to BK-08) - type 'booking'
// ---------------------------------------------------------------------------
app.post('/api/bookings', authenticate, requireRole('owner'), async (req, res) => {
  const { mechanicId, vehicle, category, description, scheduledAt, address } = req.body;
  if (!mechanicId || !vehicle || !category || !description) {
    return res.status(400).json({ error: 'Mechanic, vehicle, category and description are required' });
  }

  const mechanicRow = await one('SELECT * FROM mechanics WHERE id = $1', [mechanicId]);
  if (!mechanicRow) return res.status(404).json({ error: 'Selected mechanic not found' });
  const mechanic = parseMechanic(mechanicRow);

  const ownerLat = req.body.lat != null ? parseFloat(req.body.lat) : mechanic.lat;
  const ownerLng = req.body.lng != null ? parseFloat(req.body.lng) : mechanic.lng;
  const dist = distanceKm(mechanic.lat, mechanic.lng, ownerLat, ownerLng);

  const id = newRequestId('BK');
  await run(
    `INSERT INTO service_requests
      (id, owner_id, type, provider_id, provider_name, vehicle, category, description,
       scheduled_at, address, lat, lng, provider_lat, provider_lng, eta_minutes, status, created_at)
     VALUES ($1, $2, 'booking', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'Requested', $15)`,
    [
      id,
      req.user.id,
      mechanic.id,
      mechanic.name,
      vehicle,
      category,
      description,
      scheduledAt || null,
      address || null,
      ownerLat,
      ownerLng,
      mechanic.lat,
      mechanic.lng,
      etaFromDistance(dist),
      new Date().toISOString()
    ]
  );
  await addHistory(id, 'Requested');

  return res.status(201).json({ message: 'Booking request created', booking: await getRequestById(id) });
});

app.get('/api/bookings', authenticate, requireRole('owner'), async (req, res) => {
  const rows = await many(
    "SELECT * FROM service_requests WHERE owner_id = $1 AND type = 'booking' ORDER BY created_at DESC",
    [req.user.id]
  );
  res.json({ bookings: await Promise.all(rows.map(hydrate)) });
});

// Mechanic dashboard: all booking requests so a mechanic account can accept/decline/complete jobs.
app.get('/api/mechanic/bookings', authenticate, requireRole('mechanic'), async (req, res) => {
  const rows = await many(
    `SELECT sr.*, u.name AS owner_name, u.email AS owner_email
     FROM service_requests sr JOIN users u ON u.id = sr.owner_id
     WHERE sr.type = 'booking' ORDER BY sr.created_at DESC`
  );
  const bookings = await Promise.all(
    rows.map(async (row) => ({
      ...(await hydrate(row)),
      owner: { name: row.owner_name, email: row.owner_email }
    }))
  );
  res.json({ bookings });
});

// ---------------------------------------------------------------------------
// Emergency roadside assistance (RA-01 to RA-08) - type 'emergency'
// ---------------------------------------------------------------------------
const EMERGENCY_TYPES = ['Towing', 'Mobile Mechanic'];

app.post('/api/emergency', authenticate, requireRole('owner'), async (req, res) => {
  const { emergencyType, vehicle, description, lat, lng, address } = req.body;

  if (!EMERGENCY_TYPES.includes(emergencyType)) {
    return res.status(400).json({ error: 'Unsupported emergency type. Use Towing or Mobile Mechanic.' });
  }
  if (!description) {
    return res.status(400).json({ error: 'An issue description is required' });
  }
  const ownerLat = parseFloat(lat);
  const ownerLng = parseFloat(lng);
  if (Number.isNaN(ownerLat) || Number.isNaN(ownerLng)) {
    return res.status(400).json({ error: 'A valid location (lat, lng) is required' });
  }

  // RA-03: match nearest available partner that offers this emergency type
  const partnerRows = await many('SELECT * FROM partners');
  const candidates = partnerRows
    .map(parsePartner)
    .map((p) => ({ ...p, distanceKm: distanceKm(ownerLat, ownerLng, p.lat, p.lng) }))
    .filter(
      (p) => p.available && p.serviceTypes.includes(emergencyType) && p.distanceKm <= p.serviceRadiusKm
    )
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (candidates.length === 0) {
    return res.status(404).json({ error: 'No partner currently serves your location for this service' });
  }

  const partner = candidates[0];
  const id = newRequestId('RSA');

  await run(
    `INSERT INTO service_requests
      (id, owner_id, type, provider_id, provider_name, vehicle, emergency_type, description,
       address, lat, lng, provider_lat, provider_lng, eta_minutes, status, created_at)
     VALUES ($1, $2, 'emergency', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'Accepted', $14)`,
    [
      id,
      req.user.id,
      partner.id,
      partner.name,
      vehicle || null,
      emergencyType,
      description,
      address || null,
      ownerLat,
      ownerLng,
      partner.lat,
      partner.lng,
      etaFromDistance(partner.distanceKm),
      new Date().toISOString()
    ]
  );
  await addHistory(id, 'Requested');
  await addHistory(id, 'Accepted');

  return res.status(201).json({ message: 'Emergency request dispatched', request: await getRequestById(id) });
});

// ---------------------------------------------------------------------------
// Partner dashboard: all emergency requests so a partner account can manage jobs.
// ---------------------------------------------------------------------------
app.get('/api/partner/emergencies', authenticate, requireRole('partner'), async (req, res) => {
  const rows = await many(
    `SELECT sr.*, u.name AS owner_name, u.email AS owner_email
     FROM service_requests sr JOIN users u ON u.id = sr.owner_id
     WHERE sr.type = 'emergency' ORDER BY sr.created_at DESC`
  );
  const emergencies = await Promise.all(
    rows.map(async (row) => ({
      ...(await hydrate(row)),
      owner: { name: row.owner_name, email: row.owner_email }
    }))
  );
  res.json({ emergencies });
});

// ---------------------------------------------------------------------------
// Unified requests + live tracking (shared by bookings & emergency)
// ---------------------------------------------------------------------------
app.get('/api/requests', authenticate, requireRole('owner'), async (req, res) => {
  const rows = await many('SELECT * FROM service_requests WHERE owner_id = $1 ORDER BY created_at DESC', [
    req.user.id
  ]);
  res.json({ requests: await Promise.all(rows.map(hydrate)) });
});

app.get('/api/requests/:id', authenticate, async (req, res) => {
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (!canManageRequest(req.user, request)) {
    return res.status(403).json({ error: 'You do not have permission to view this request' });
  }
  return res.json({ request });
});

// GET live tracking snapshot
app.get('/api/requests/:id/tracking', authenticate, async (req, res) => {
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (!canManageRequest(req.user, request)) {
    return res.status(403).json({ error: 'You do not have permission to view this request' });
  }
  if (!request.location) return res.status(409).json({ error: 'Request has no shared location' });

  return res.json({
    tracking: {
      id: request.id,
      type: request.type,
      status: request.status,
      providerName: request.providerName,
      owner: request.location,
      provider: request.providerLocation,
      etaMinutes: request.etaMinutes
    }
  });
});

// POST simulate provider movement toward owner (demo tick; real GPS stream in future)
app.post('/api/requests/:id/tick', authenticate, async (req, res) => {
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (!canManageRequest(req.user, request)) {
    return res.status(403).json({ error: 'You do not have permission to manage this request' });
  }
  if (!request.location || !request.providerLocation) {
    return res.status(409).json({ error: 'Request has no trackable provider location' });
  }
  if (['Completed', 'Cancelled', 'Declined'].includes(request.status)) {
    return res.status(409).json({ error: 'Tracking has ended for this request' });
  }

  const { lat: oLat, lng: oLng } = request.location;
  const { lat: pLat, lng: pLng } = request.providerLocation;

  // Move 45% closer to the owner each tick
  let nLat = pLat + (oLat - pLat) * 0.45;
  let nLng = pLng + (oLng - pLng) * 0.45;
  let remaining = distanceKm(nLat, nLng, oLat, oLng);

  // Snap to the owner once within 100 m
  if (remaining < 0.1) {
    nLat = oLat;
    nLng = oLng;
    remaining = 0;
  }

  const eta = remaining === 0 ? 0 : etaFromDistance(remaining);

  let status = request.status;
  if (remaining === 0) {
    if (!['In progress', 'Completed'].includes(status)) {
      status = 'Arrived';
      await addHistory(request.id, 'Arrived');
    }
  } else if (status === 'Accepted') {
    status = 'En route';
    await addHistory(request.id, 'En route');
  }

  await run(
    'UPDATE service_requests SET provider_lat = $1, provider_lng = $2, eta_minutes = $3, status = $4 WHERE id = $5',
    [nLat, nLng, eta, status, request.id]
  );

  const updated = await getRequestById(request.id);
  return res.json({
    tracking: {
      id: updated.id,
      type: updated.type,
      status: updated.status,
      providerName: updated.providerName,
      owner: updated.location,
      provider: updated.providerLocation,
      etaMinutes: updated.etaMinutes
    }
  });
});

// ---------------------------------------------------------------------------
// Shared status lifecycle
// ---------------------------------------------------------------------------
const VALID_STATUSES = [
  'Requested', 'Accepted', 'Declined', 'En route', 'Arrived',
  'In progress', 'Completed', 'Cancelled'
];

async function buildInvoice(request) {
  let serviceCharge = 1500;
  let travelCharge = 300;

  if (request.type === 'booking') {
    const mech = await one('SELECT base_fee FROM mechanics WHERE id = $1', [request.providerId]);
    serviceCharge = mech ? mech.base_fee : serviceCharge;
  } else {
    serviceCharge = 2500;
    travelCharge = 500;
  }

  return {
    currency: 'PKR',
    serviceCharge,
    travelCharge,
    total: serviceCharge + travelCharge,
    generatedAt: new Date().toISOString(),
    note: 'Estimate-based invoice. Final PDF generation planned for a later sprint.'
  };
}

app.patch('/api/bookings/:id/status', authenticate, async (req, res) => {
  const { status, completionNotes } = req.body;
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Booking not found' });
  if (request.type !== 'booking') return res.status(409).json({ error: 'Not a booking request' });
  if (!canManageRequest(req.user, request)) {
    return res.status(403).json({ error: 'You do not have permission to update this booking' });
  }

  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  if (status === 'Completed' && request.status !== 'In progress') {
    return res.status(409).json({ error: 'Only an in-progress job can be marked completed' });
  }
  if (status === 'Completed' && !completionNotes) {
    return res.status(400).json({ error: 'A service completion note is required before completing the job' });
  }

  if (status === 'Completed') {
    const invoice = await buildInvoice(request);
    const report = {
      summary: completionNotes,
      completedAt: invoice.generatedAt,
      invoice
    };
    await run(
      'UPDATE service_requests SET status = $1, completion_notes = $2, invoice_amount = $3, report = $4 WHERE id = $5',
      [status, completionNotes, invoice.total, JSON.stringify(report), request.id]
    );
  } else {
    await run('UPDATE service_requests SET status = $1 WHERE id = $2', [status, request.id]);
  }
  await addHistory(request.id, status);

  return res.json({ message: `Booking ${status.toLowerCase()}`, booking: await getRequestById(request.id) });
});

app.patch('/api/emergency/:id/status', authenticate, async (req, res) => {
  const { status, completionNotes } = req.body;
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Emergency request not found' });
  if (request.type !== 'emergency') return res.status(409).json({ error: 'Not an emergency request' });
  if (!canManageRequest(req.user, request)) {
    return res.status(403).json({ error: 'You do not have permission to update this request' });
  }

  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  if (status === 'Completed' && request.status !== 'In progress') {
    return res.status(409).json({ error: 'Only an in-progress job can be marked completed' });
  }
  if (status === 'Completed' && !completionNotes) {
    return res.status(400).json({ error: 'A service report note is required before completing the job' });
  }

  if (status === 'Completed') {
    const invoice = await buildInvoice(request);
    const report = {
      summary: completionNotes,
      completedAt: invoice.generatedAt,
      invoice
    };
    await run(
      'UPDATE service_requests SET status = $1, completion_notes = $2, invoice_amount = $3, report = $4 WHERE id = $5',
      [status, completionNotes, invoice.total, JSON.stringify(report), request.id]
    );
  } else {
    await run('UPDATE service_requests SET status = $1 WHERE id = $2', [status, request.id]);
  }
  await addHistory(request.id, status);

  return res.json({ message: `Emergency request ${status.toLowerCase()}`, request: await getRequestById(request.id) });
});

app.patch('/api/bookings/:id/reschedule', authenticate, async (req, res) => {
  const { scheduledAt } = req.body;
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Booking not found' });
  if (req.user.role !== 'owner' || request.ownerId !== req.user.id) {
    return res.status(403).json({ error: 'You do not have permission to reschedule this booking' });
  }
  if (!scheduledAt) return res.status(400).json({ error: 'A new date and time is required' });
  if (['In progress', 'Completed', 'Cancelled'].includes(request.status)) {
    return res.status(409).json({ error: 'This booking can no longer be rescheduled' });
  }

  await run('UPDATE service_requests SET scheduled_at = $1 WHERE id = $2', [scheduledAt, request.id]);
  await addHistory(request.id, 'Rescheduled');
  return res.json({ message: 'Booking rescheduled', booking: await getRequestById(request.id) });
});

async function cancelRequest(req, res, label) {
  const request = await getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: `${label} not found` });
  if (req.user.role !== 'owner' || request.ownerId !== req.user.id) {
    return res.status(403).json({ error: `You do not have permission to cancel this ${label.toLowerCase()}` });
  }
  if (['In progress', 'Completed', 'Cancelled'].includes(request.status)) {
    return res.status(409).json({ error: `This ${label.toLowerCase()} can no longer be cancelled` });
  }
  await run("UPDATE service_requests SET status = 'Cancelled' WHERE id = $1", [request.id]);
  await addHistory(request.id, 'Cancelled');
  return res.json({ message: `${label} cancelled`, request: await getRequestById(request.id) });
}

app.patch('/api/bookings/:id/cancel', authenticate, (req, res) => cancelRequest(req, res, 'Booking'));
app.patch('/api/emergency/:id/cancel', authenticate, (req, res) =>
  cancelRequest(req, res, 'Emergency request')
);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('Unhandled API error:', err.message);
  return res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;
