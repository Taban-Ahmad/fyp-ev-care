require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, DB_PATH } = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'ev_care_super_secret_jwt_key_2026';

app.use(cors());
app.use(express.json());

// Ephemeral OTP store (password reset only; not persisted by design)
const otpStore = {};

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

function getHistory(requestId) {
  return db
    .prepare('SELECT status, at FROM status_history WHERE request_id = ? ORDER BY id ASC')
    .all(requestId);
}

function addHistory(requestId, status) {
  db.prepare('INSERT INTO status_history (request_id, status, at) VALUES (?, ?, ?)').run(
    requestId,
    status,
    new Date().toISOString()
  );
}

function hydrate(row) {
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
    history: getHistory(row.id)
  };
}

function getRequestById(id) {
  return hydrate(db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id));
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function newRequestId(prefix) {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
app.get('/', (req, res) => {
  res.json({ status: 'EV Care Backend API is running (Sprint 1)', db: DB_PATH });
});

// ---------------------------------------------------------------------------
// Auth (LG-01 to LG-05)
// ---------------------------------------------------------------------------
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'User already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const id = Date.now().toString();
    const userRole = role || 'owner';

    db.prepare(
      'INSERT INTO users (id, name, email, password, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, name, email, hashedPassword, userRole, new Date().toISOString());

    const token = jwt.sign({ id, email }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({
      message: 'Registration successful',
      token,
      user: { id, name, email, role: userRole }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(401).json({ error: 'Invalid email or password' });

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required' });

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.json({ message: 'If the email exists, an OTP has been sent.' });
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  otpStore[email] = { otp, expiresAt: Date.now() + 10 * 60 * 1000 };
  console.log(`[OTP] Generated for ${email}: ${otp}`);
  res.json({ message: 'OTP sent to email successfully', debugOtp: otp });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP are required' });

  const record = otpStore[email];
  if (!record || record.otp !== otp || Date.now() > record.expiresAt) {
    return res.status(400).json({ error: 'Invalid or expired OTP' });
  }
  delete otpStore[email];
  res.json({ message: 'OTP verified successfully' });
});

app.post('/api/auth/logout', (req, res) => {
  res.json({ message: 'Logout successful' });
});

// ---------------------------------------------------------------------------
// Mechanic search (BK-03)
// ---------------------------------------------------------------------------
app.get('/api/mechanics', (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ error: 'A valid owner location (lat, lng) is required' });
  }

  const results = db
    .prepare('SELECT * FROM mechanics')
    .all()
    .map(parseMechanic)
    .map((m) => ({ ...m, distanceKm: Math.round(distanceKm(lat, lng, m.lat, m.lng) * 10) / 10 }))
    .filter((m) => m.distanceKm <= m.serviceRadiusKm && m.available)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (results.length === 0) {
    return res.status(404).json({ error: 'No mechanics currently serve your location', mechanics: [] });
  }
  res.json({ mechanics: results });
});

// ---------------------------------------------------------------------------
// Bookings (BK-04 to BK-08) - type 'booking'
// ---------------------------------------------------------------------------
app.post('/api/bookings', authenticate, (req, res) => {
  const { mechanicId, vehicle, category, description, scheduledAt, address } = req.body;
  if (!mechanicId || !vehicle || !category || !description) {
    return res.status(400).json({ error: 'Mechanic, vehicle, category and description are required' });
  }

  const mechanicRow = db.prepare('SELECT * FROM mechanics WHERE id = ?').get(mechanicId);
  if (!mechanicRow) return res.status(404).json({ error: 'Selected mechanic not found' });
  const mechanic = parseMechanic(mechanicRow);

  const ownerLat = req.body.lat != null ? parseFloat(req.body.lat) : mechanic.lat;
  const ownerLng = req.body.lng != null ? parseFloat(req.body.lng) : mechanic.lng;
  const dist = distanceKm(mechanic.lat, mechanic.lng, ownerLat, ownerLng);

  const id = newRequestId('BK');
  db.prepare(
    `INSERT INTO service_requests
      (id, owner_id, type, provider_id, provider_name, vehicle, category, description,
       scheduled_at, address, lat, lng, provider_lat, provider_lng, eta_minutes, status, created_at)
     VALUES (?, ?, 'booking', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Requested', ?)`
  ).run(
    id, req.user.id, mechanic.id, mechanic.name, vehicle, category, description,
    scheduledAt || null, address || null, ownerLat, ownerLng,
    mechanic.lat, mechanic.lng, etaFromDistance(dist), new Date().toISOString()
  );
  addHistory(id, 'Requested');

  res.status(201).json({ message: 'Booking request created', booking: getRequestById(id) });
});

app.get('/api/bookings', authenticate, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM service_requests WHERE owner_id = ? AND type = 'booking' ORDER BY created_at DESC")
    .all(req.user.id);
  res.json({ bookings: rows.map(hydrate) });
});

// ---------------------------------------------------------------------------
// Emergency roadside assistance (RA-01 to RA-08) - type 'emergency'
// ---------------------------------------------------------------------------
const EMERGENCY_TYPES = ['Towing', 'Mobile Mechanic'];

app.post('/api/emergency', authenticate, (req, res) => {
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
  const candidates = db
    .prepare('SELECT * FROM partners')
    .all()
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

  db.prepare(
    `INSERT INTO service_requests
      (id, owner_id, type, provider_id, provider_name, vehicle, emergency_type, description,
       address, lat, lng, provider_lat, provider_lng, eta_minutes, status, created_at)
     VALUES (?, ?, 'emergency', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Accepted', ?)`
  ).run(
    id, req.user.id, partner.id, partner.name, vehicle || null, emergencyType, description,
    address || null, ownerLat, ownerLng, partner.lat, partner.lng,
    etaFromDistance(partner.distanceKm), new Date().toISOString()
  );
  addHistory(id, 'Requested');
  addHistory(id, 'Accepted');

  res.status(201).json({ message: 'Emergency request dispatched', request: getRequestById(id) });
});

// ---------------------------------------------------------------------------
// Unified requests + live tracking (shared by bookings & emergency)
// ---------------------------------------------------------------------------
app.get('/api/requests', authenticate, (req, res) => {
  const rows = db
    .prepare('SELECT * FROM service_requests WHERE owner_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json({ requests: rows.map(hydrate) });
});

app.get('/api/requests/:id', authenticate, (req, res) => {
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  res.json({ request });
});

// GET live tracking snapshot
app.get('/api/requests/:id/tracking', authenticate, (req, res) => {
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (!request.location) return res.status(409).json({ error: 'Request has no shared location' });

  res.json({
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
app.post('/api/requests/:id/tick', authenticate, (req, res) => {
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });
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
      addHistory(request.id, 'Arrived');
    }
  } else if (status === 'Accepted') {
    status = 'En route';
    addHistory(request.id, 'En route');
  }

  db.prepare(
    'UPDATE service_requests SET provider_lat = ?, provider_lng = ?, eta_minutes = ?, status = ? WHERE id = ?'
  ).run(nLat, nLng, eta, status, request.id);

  const updated = getRequestById(request.id);
  res.json({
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

function buildInvoice(request) {
  let serviceCharge = 1500;
  let travelCharge = 300;

  if (request.type === 'booking') {
    const mech = db.prepare('SELECT base_fee FROM mechanics WHERE id = ?').get(request.providerId);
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

app.patch('/api/bookings/:id/status', authenticate, (req, res) => {
  const { status, completionNotes } = req.body;
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Booking not found' });
  if (request.type !== 'booking') return res.status(409).json({ error: 'Not a booking request' });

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
    const invoice = buildInvoice(request);
    const report = {
      summary: completionNotes,
      completedAt: invoice.generatedAt,
      invoice
    };
    db.prepare(
      'UPDATE service_requests SET status = ?, completion_notes = ?, invoice_amount = ?, report = ? WHERE id = ?'
    ).run(status, completionNotes, invoice.total, JSON.stringify(report), request.id);
  } else {
    db.prepare('UPDATE service_requests SET status = ? WHERE id = ?').run(status, request.id);
  }
  addHistory(request.id, status);

  res.json({ message: `Booking ${status.toLowerCase()}`, booking: getRequestById(request.id) });
});

app.patch('/api/emergency/:id/status', authenticate, (req, res) => {
  const { status, completionNotes } = req.body;
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Emergency request not found' });
  if (request.type !== 'emergency') return res.status(409).json({ error: 'Not an emergency request' });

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
    const invoice = buildInvoice(request);
    const report = {
      summary: completionNotes,
      completedAt: invoice.generatedAt,
      invoice
    };
    db.prepare(
      'UPDATE service_requests SET status = ?, completion_notes = ?, invoice_amount = ?, report = ? WHERE id = ?'
    ).run(status, completionNotes, invoice.total, JSON.stringify(report), request.id);
  } else {
    db.prepare('UPDATE service_requests SET status = ? WHERE id = ?').run(status, request.id);
  }
  addHistory(request.id, status);

  res.json({ message: `Emergency request ${status.toLowerCase()}`, request: getRequestById(request.id) });
});

app.patch('/api/bookings/:id/reschedule', authenticate, (req, res) => {
  const { scheduledAt } = req.body;
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: 'Booking not found' });
  if (!scheduledAt) return res.status(400).json({ error: 'A new date and time is required' });
  if (['In progress', 'Completed', 'Cancelled'].includes(request.status)) {
    return res.status(409).json({ error: 'This booking can no longer be rescheduled' });
  }

  db.prepare('UPDATE service_requests SET scheduled_at = ? WHERE id = ?').run(scheduledAt, request.id);
  addHistory(request.id, 'Rescheduled');
  res.json({ message: 'Booking rescheduled', booking: getRequestById(request.id) });
});

function cancelRequest(req, res, label) {
  const request = getRequestById(req.params.id);
  if (!request) return res.status(404).json({ error: `${label} not found` });
  if (['In progress', 'Completed', 'Cancelled'].includes(request.status)) {
    return res.status(409).json({ error: `This ${label.toLowerCase()} can no longer be cancelled` });
  }
  db.prepare("UPDATE service_requests SET status = 'Cancelled' WHERE id = ?").run(request.id);
  addHistory(request.id, 'Cancelled');
  res.json({ message: `${label} cancelled`, request: getRequestById(request.id) });
}

app.patch('/api/bookings/:id/cancel', authenticate, (req, res) => cancelRequest(req, res, 'Booking'));
app.patch('/api/emergency/:id/cancel', authenticate, (req, res) => cancelRequest(req, res, 'Emergency request'));

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`EV Care Server running on port ${PORT} (SQLite: ${DB_PATH})`);
  });
}

module.exports = app;
