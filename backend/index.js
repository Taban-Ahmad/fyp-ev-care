require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'ev_care_super_secret_jwt_key_2026';

app.use(cors());
app.use(express.json());

// In-memory user store for MVP Sprint 1 (to be replaced with PostgreSQL/Supabase)
const users = [];
const otpStore = {};

// Root health check
app.get('/', (req, res) => {
  res.json({ status: 'EV Care Backend API is running (Sprint 1)' });
});

// 1. Register API
app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    const existingUser = users.find(u => u.email === email);
    if (existingUser) {
      return res.status(409).json({ error: 'User already exists with this email' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = { id: Date.now().toString(), name, email, password: hashedPassword };
    users.push(newUser);

    const token = jwt.sign({ id: newUser.id, email: newUser.email }, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: { id: newUser.id, name: newUser.name, email: newUser.email }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during registration' });
  }
});

// 2. Login API
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, name: user.name, email: user.email }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

// 3. Forgot Password / OTP Flow
app.post('/api/auth/forgot-password', (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }

  const user = users.find(u => u.email === email);
  if (!user) {
    // For security, don't reveal if user exists or not
    return res.json({ message: 'If the email exists, an OTP has been sent.' });
  }

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  otpStore[email] = { otp, expiresAt: Date.now() + 10 * 60 * 1000 }; // 10 mins

  // In production, send via email service. For MVP, return in response or console log.
  console.log(`[OTP] Generated for ${email}: ${otp}`);

  res.json({ message: 'OTP sent to email successfully', debugOtp: otp });
});

// 4. Verify OTP
app.post('/api/auth/verify-otp', (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ error: 'Email and OTP are required' });
  }

  const record = otpStore[email];
  if (!record || record.otp !== otp || Date.now() > record.expiresAt) {
    return res.status(400).json({ error: 'Invalid or expired OTP' });
  }

  delete otpStore[email];
  res.json({ message: 'OTP verified successfully' });
});

// 5. Logout API
app.post('/api/auth/logout', (req, res) => {
  res.json({ message: 'Logout successful' });
});

// ---------------------------------------------------------------------------
// Sprint 1 - Step 4: Mechanic Search & Booking (BK-03 to BK-08)
// ---------------------------------------------------------------------------

// Seed mechanics / garages (in-memory MVP data)
const mechanics = [
  {
    id: 'MCH-001',
    name: 'Johar Town EV Garage',
    skills: ['Periodic Maintenance & Diagnostics', 'Battery Health Check'],
    lat: 31.4697,
    lng: 74.2728,
    serviceRadiusKm: 8,
    available: true,
    rating: 4.8,
    baseFee: 1500
  },
  {
    id: 'MCH-002',
    name: 'Model Town Electric Works',
    skills: ['Brake & Suspension Inspection', 'Charging Port Repair'],
    lat: 31.4838,
    lng: 74.3182,
    serviceRadiusKm: 6,
    available: true,
    rating: 4.5,
    baseFee: 1200
  },
  {
    id: 'MCH-003',
    name: 'Gulberg Mobile EV Mechanic',
    skills: ['Battery Health Check', 'Charging Port Repair', 'Periodic Maintenance & Diagnostics'],
    lat: 31.5167,
    lng: 74.3436,
    serviceRadiusKm: 10,
    available: false,
    rating: 4.9,
    baseFee: 1800
  }
];

const bookings = [];

// Haversine distance in km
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

// JWT auth middleware
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// BK-03/BK-04: Location-based mechanic search
app.get('/api/mechanics', (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ error: 'A valid owner location (lat, lng) is required' });
  }

  const results = mechanics
    .map((m) => {
      const distance = distanceKm(lat, lng, m.lat, m.lng);
      return { ...m, distanceKm: Math.round(distance * 10) / 10 };
    })
    .filter((m) => m.distanceKm <= m.serviceRadiusKm && m.available)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  if (results.length === 0) {
    return res.status(404).json({
      error: 'No mechanics currently serve your location',
      mechanics: []
    });
  }

  res.json({ mechanics: results });
});

// BK-04: Create a booking
app.post('/api/bookings', authenticate, (req, res) => {
  const { mechanicId, vehicle, category, description, scheduledAt, address } = req.body;

  if (!mechanicId || !vehicle || !category || !description) {
    return res.status(400).json({ error: 'Mechanic, vehicle, category and description are required' });
  }

  const mechanic = mechanics.find((m) => m.id === mechanicId);
  if (!mechanic) {
    return res.status(404).json({ error: 'Selected mechanic not found' });
  }

  const booking = {
    id: 'BK-' + Math.floor(1000 + Math.random() * 9000),
    ownerId: req.user.id,
    mechanicId: mechanic.id,
    mechanicName: mechanic.name,
    vehicle,
    category,
    description,
    scheduledAt: scheduledAt || null,
    address: address || null,
    status: 'Requested',
    completionNotes: null,
    history: [{ status: 'Requested', at: new Date().toISOString() }],
    createdAt: new Date().toISOString()
  };

  bookings.push(booking);
  res.status(201).json({ message: 'Booking request created', booking });
});

// BK-05: List bookings for the logged-in owner
app.get('/api/bookings', authenticate, (req, res) => {
  const ownerBookings = bookings
    .filter((b) => b.ownerId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ bookings: ownerBookings });
});

// BK-05: Mechanic accepts/declines a booking
const VALID_STATUSES = ['Accepted', 'Declined', 'In progress', 'Completed'];

app.patch('/api/bookings/:id/status', authenticate, (req, res) => {
  const { status, completionNotes } = req.body;
  const booking = bookings.find((b) => b.id === req.params.id);

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${VALID_STATUSES.join(', ')}` });
  }

  // BK-07: completion requires a service note
  if (status === 'Completed' && !completionNotes) {
    return res.status(400).json({ error: 'A service completion note is required before completing the job' });
  }
  // BK-07: only in-progress jobs can be completed
  if (status === 'Completed' && booking.status !== 'In progress') {
    return res.status(409).json({ error: 'Only an in-progress job can be marked completed' });
  }

  booking.status = status;
  if (status === 'Completed') {
    booking.completionNotes = completionNotes;
  }
  booking.history.push({ status, at: new Date().toISOString() });

  res.json({ message: `Booking ${status.toLowerCase()}`, booking });
});

// BK-08: Reschedule before service starts
app.patch('/api/bookings/:id/reschedule', authenticate, (req, res) => {
  const { scheduledAt } = req.body;
  const booking = bookings.find((b) => b.id === req.params.id);

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  if (!scheduledAt) {
    return res.status(400).json({ error: 'A new date and time is required' });
  }
  if (['In progress', 'Completed', 'Cancelled'].includes(booking.status)) {
    return res.status(409).json({ error: 'This booking can no longer be rescheduled' });
  }

  booking.scheduledAt = scheduledAt;
  booking.history.push({ status: 'Rescheduled', at: new Date().toISOString() });

  res.json({ message: 'Booking rescheduled', booking });
});

// BK-08: Cancel before mechanic dispatch
app.patch('/api/bookings/:id/cancel', authenticate, (req, res) => {
  const booking = bookings.find((b) => b.id === req.params.id);

  if (!booking) {
    return res.status(404).json({ error: 'Booking not found' });
  }
  if (['In progress', 'Completed', 'Cancelled'].includes(booking.status)) {
    return res.status(409).json({ error: 'This booking can no longer be cancelled' });
  }

  booking.status = 'Cancelled';
  booking.history.push({ status: 'Cancelled', at: new Date().toISOString() });

  res.json({ message: 'Booking cancelled', booking });
});

app.listen(PORT, () => {
  console.log(`EV Care Auth Server running on port ${PORT}`);
});
