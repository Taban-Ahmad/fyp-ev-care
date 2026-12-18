const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');

// Isolate the test database before the app (and db module) are loaded.
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL || 'postgres://evcare:evcare@localhost:5432/ev_care_test';
process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = 'test_jwt_secret_for_api_tests';
process.env.SMTP_CAPTURE = 'true';
process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';

const jwt = require('jsonwebtoken');
const app = require('../index');
const { migrate, close, run } = require('../db');
const mailer = require('../mailer');

let server;
let base;
const ctx = { token: null, bookingId: null, emergencyId: null };

function api(pathname, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
}

before(async () => {
  await migrate();
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) server.close();
  await close();
});

test('health endpoint responds', async () => {
  const res = await api('/');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.match(data.status, /running/i);
});

test('register rejects missing fields', async () => {
  const res = await api('/api/auth/register', { method: 'POST', body: { email: 'x@y.com' } });
  assert.equal(res.status, 400);
});

test('register creates a user and returns a JWT', async () => {
  const res = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Test Owner', email: 'owner@test.com', password: 'secret123' }
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.ok(data.token);
  assert.equal(data.user.email, 'owner@test.com');
  assert.equal(data.user.role, 'owner');
  ctx.token = data.token;
});

test('register rejects duplicate email', async () => {
  const res = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Dup', email: 'owner@test.com', password: 'secret123' }
  });
  assert.equal(res.status, 409);
});

test('login rejects wrong password', async () => {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'owner@test.com', password: 'wrong' }
  });
  assert.equal(res.status, 401);
});

test('login succeeds with valid credentials', async () => {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'owner@test.com', password: 'secret123' }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.token);
  ctx.token = data.token;
});

test('protected route rejects missing token', async () => {
  const res = await api('/api/requests');
  assert.equal(res.status, 401);
});

test('mechanic search requires a location', async () => {
  const res = await api('/api/mechanics');
  assert.equal(res.status, 400);
});

test('mechanic search returns available mechanics sorted by distance', async () => {
  const res = await api('/api/mechanics?lat=31.4500&lng=74.2500');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.mechanics.length >= 1);
  for (const m of data.mechanics) {
    assert.equal(m.available, true);
    assert.ok(m.distanceKm <= m.serviceRadiusKm);
  }
  const distances = data.mechanics.map((m) => m.distanceKm);
  assert.deepEqual(distances, [...distances].sort((a, b) => a - b));
});

test('booking creation validates required fields', async () => {
  const res = await api('/api/bookings', { method: 'POST', token: ctx.token, body: { vehicle: 'x' } });
  assert.equal(res.status, 400);
});

test('booking can be created and listed', async () => {
  const res = await api('/api/bookings', {
    method: 'POST',
    token: ctx.token,
    body: {
      mechanicId: 'MCH-001',
      vehicle: 'Tesla Model Y (ABC-2026)',
      category: 'Battery Health Check',
      description: 'Battery drains fast',
      lat: 31.45,
      lng: 74.25
    }
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.booking.status, 'Requested');
  ctx.bookingId = data.booking.id;

  const list = await api('/api/bookings', { token: ctx.token });
  const listData = await list.json();
  assert.ok(listData.bookings.some((b) => b.id === ctx.bookingId));
});

test('booking cannot be completed before it is in progress', async () => {
  const res = await api(`/api/bookings/${ctx.bookingId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'Completed', completionNotes: 'done' }
  });
  assert.equal(res.status, 409);
});

test('booking cannot be completed without a completion note', async () => {
  await api(`/api/bookings/${ctx.bookingId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'Accepted' }
  });
  await api(`/api/bookings/${ctx.bookingId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'In progress' }
  });
  const res = await api(`/api/bookings/${ctx.bookingId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'Completed' }
  });
  assert.equal(res.status, 400);
});

test('booking completes with a note and generates a report + invoice', async () => {
  const res = await api(`/api/bookings/${ctx.bookingId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'Completed', completionNotes: 'Replaced terminal connector' }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.booking.status, 'Completed');
  assert.equal(data.booking.completionNotes, 'Replaced terminal connector');
  assert.ok(data.booking.report.invoice.total > 0);
  assert.equal(data.booking.report.invoice.currency, 'PKR');
});

test('completed booking cannot be rescheduled', async () => {
  const res = await api(`/api/bookings/${ctx.bookingId}/reschedule`, {
    method: 'PATCH',
    token: ctx.token,
    body: { scheduledAt: '2026-12-25T10:00' }
  });
  assert.equal(res.status, 409);
});

test('booking can be rescheduled and cancelled before dispatch', async () => {
  const create = await api('/api/bookings', {
    method: 'POST',
    token: ctx.token,
    body: {
      mechanicId: 'MCH-001',
      vehicle: 'MG ZS EV (XYZ-7890)',
      category: 'Charging Port Repair',
      description: 'Port not latching',
      lat: 31.45,
      lng: 74.25
    }
  });
  const created = await create.json();
  const id = created.booking.id;

  const resched = await api(`/api/bookings/${id}/reschedule`, {
    method: 'PATCH',
    token: ctx.token,
    body: { scheduledAt: '2026-12-25T10:00' }
  });
  assert.equal(resched.status, 200);

  const cancel = await api(`/api/bookings/${id}/cancel`, { method: 'PATCH', token: ctx.token });
  assert.equal(cancel.status, 200);
  const cancelled = await cancel.json();
  assert.equal(cancelled.request.status, 'Cancelled');
});

test('emergency rejects an unsupported type', async () => {
  const res = await api('/api/emergency', {
    method: 'POST',
    token: ctx.token,
    body: { emergencyType: 'Fuel delivery', description: 'x', lat: 31.45, lng: 74.25 }
  });
  assert.equal(res.status, 400);
});

test('emergency dispatches to a matched partner with an ETA', async () => {
  const res = await api('/api/emergency', {
    method: 'POST',
    token: ctx.token,
    body: {
      emergencyType: 'Towing',
      vehicle: 'Tesla Model Y (ABC-2026)',
      description: 'Flat tyre on motorway',
      lat: 31.45,
      lng: 74.25
    }
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.request.type, 'emergency');
  assert.equal(data.request.status, 'Accepted');
  assert.ok(data.request.providerName);
  assert.ok(data.request.etaMinutes > 0);
  ctx.emergencyId = data.request.id;
});

test('tracking progresses until the provider arrives', async () => {
  const snap = await api(`/api/requests/${ctx.emergencyId}/tracking`, { token: ctx.token });
  assert.equal(snap.status, 200);
  const snapData = await snap.json();
  assert.ok(snapData.tracking.owner);
  assert.ok(snapData.tracking.provider);

  let arrived = false;
  for (let i = 0; i < 12; i += 1) {
    const tick = await api(`/api/requests/${ctx.emergencyId}/tick`, {
      method: 'POST',
      token: ctx.token
    });
    assert.equal(tick.status, 200);
    const data = await tick.json();
    if (data.tracking.status === 'Arrived') {
      arrived = true;
      assert.equal(data.tracking.etaMinutes, 0);
      break;
    }
  }
  assert.equal(arrived, true, 'provider should arrive within 12 ticks');
});

test('emergency completes with a service report and invoice', async () => {
  await api(`/api/emergency/${ctx.emergencyId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'In progress' }
  });
  const res = await api(`/api/emergency/${ctx.emergencyId}/status`, {
    method: 'PATCH',
    token: ctx.token,
    body: { status: 'Completed', completionNotes: 'Towed to charging station' }
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.request.status, 'Completed');
  assert.ok(data.request.report.invoice.total > 0);
});

test('emergency can be cancelled only before dispatch progresses', async () => {
  const create = await api('/api/emergency', {
    method: 'POST',
    token: ctx.token,
    body: {
      emergencyType: 'Mobile Mechanic',
      vehicle: 'MG ZS EV (XYZ-7890)',
      description: '12V battery dead',
      lat: 31.45,
      lng: 74.25
    }
  });
  const created = await create.json();
  const id = created.request.id;

  const cancel = await api(`/api/emergency/${id}/cancel`, { method: 'PATCH', token: ctx.token });
  assert.equal(cancel.status, 200);

  const again = await api(`/api/emergency/${id}/cancel`, { method: 'PATCH', token: ctx.token });
  assert.equal(again.status, 409);
});

test('registration validates email, password policy and role', async () => {
  const badEmail = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Bad', email: 'not-an-email', password: 'secret123' }
  });
  assert.equal(badEmail.status, 400);

  const weak = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Weak', email: 'weak@test.com', password: 'short' }
  });
  assert.equal(weak.status, 400);

  const badRole = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Role', email: 'role@test.com', password: 'secret123', role: 'admin' }
  });
  assert.equal(badRole.status, 400);
});

test('registration selects role and stores role-specific profiles', async () => {
  const ownerRes = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Role Owner',
      email: 'role-owner@test.com',
      password: 'secret123',
      role: 'owner',
      profile: {
        phone: '+92-300-1111111',
        city: 'Islamabad',
        vehicleMake: 'BYD',
        vehicleModel: 'Atto 3',
        vehicleYear: '2025'
      }
    }
  });
  assert.equal(ownerRes.status, 201);
  const owner = await ownerRes.json();
  assert.equal(owner.user.role, 'owner');
  assert.equal(owner.user.profile.vehicleMake, 'BYD');
  assert.ok(owner.access_token);
  assert.ok(owner.refresh_token);
  ctx.ownerToken = owner.access_token;

  const mechanicRes = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Role Mechanic',
      email: 'role-mechanic@test.com',
      password: 'secret123',
      role: 'mechanic',
      profile: {
        orgName: 'Test EV Garage',
        city: 'Lahore',
        skills: 'Battery Health Check, Charging Port Repair'
      }
    }
  });
  assert.equal(mechanicRes.status, 201);
  const mechanic = await mechanicRes.json();
  assert.equal(mechanic.user.role, 'mechanic');
  assert.deepEqual(mechanic.user.profile.skills, ['Battery Health Check', 'Charging Port Repair']);
  ctx.mechanicToken = mechanic.access_token;

  const partnerRes = await api('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Role Partner',
      email: 'role-partner@test.com',
      password: 'secret123',
      role: 'partner',
      profile: { orgName: 'Test Towing', serviceTypes: 'Towing' }
    }
  });
  assert.equal(partnerRes.status, 201);
  const partner = await partnerRes.json();
  assert.equal(partner.user.role, 'partner');
  assert.deepEqual(partner.user.profile.serviceTypes, ['Towing']);
  ctx.partnerToken = partner.access_token;
});

test('refresh rotates tokens and rejects reused refresh tokens', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'role-owner@test.com', password: 'secret123', rememberMe: true }
  });
  assert.equal(login.status, 200);
  const first = await login.json();

  const refreshed = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken: first.refresh_token }
  });
  assert.equal(refreshed.status, 200);
  const second = await refreshed.json();
  assert.ok(second.access_token);
  assert.notEqual(second.refresh_token, first.refresh_token);

  const reuse = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken: first.refresh_token }
  });
  assert.equal(reuse.status, 401);

  const me = await api('/api/auth/me', { token: second.access_token });
  assert.equal(me.status, 200);
  const meData = await me.json();
  assert.equal(meData.user.email, 'role-owner@test.com');
});

test('logout revokes the session and its tokens', async () => {
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'role-owner@test.com', password: 'secret123' }
  });
  const session = await login.json();

  const logout = await api('/api/auth/logout', {
    method: 'POST',
    token: session.access_token,
    body: { refreshToken: session.refresh_token }
  });
  assert.equal(logout.status, 200);

  const me = await api('/api/auth/me', { token: session.access_token });
  assert.equal(me.status, 401);

  const refresh = await api('/api/auth/refresh', {
    method: 'POST',
    body: { refreshToken: session.refresh_token }
  });
  assert.equal(refresh.status, 401);
});

test('forgot password emails an OTP; verify and reset update the password', async () => {
  mailer.clearCapturedEmails();

  const unknown = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'nobody@test.com' }
  });
  assert.equal(unknown.status, 200);
  const unknownData = await unknown.json();
  assert.equal(unknownData.message, 'If the email is registered, a password reset OTP has been sent.');
  assert.equal(unknownData.debugOtp, undefined);
  assert.equal(mailer.lastCapturedEmail(), null);

  const forgot = await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'role-owner@test.com' }
  });
  assert.equal(forgot.status, 200);
  const email = mailer.lastCapturedEmail();
  assert.ok(email);
  assert.equal(email.to, 'role-owner@test.com');
  assert.match(email.otp, /^\d{6}$/);

  const wrongOtp = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'role-owner@test.com', otp: '000000' }
  });
  assert.equal(wrongOtp.status, 400);

  const verify = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'role-owner@test.com', otp: email.otp }
  });
  assert.equal(verify.status, 200);
  const { resetToken } = await verify.json();
  assert.ok(resetToken);

  const replayed = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'role-owner@test.com', otp: email.otp }
  });
  assert.equal(replayed.status, 400);

  const weak = await api('/api/auth/reset-password', {
    method: 'POST',
    body: { resetToken, newPassword: 'short', confirmPassword: 'short' }
  });
  assert.equal(weak.status, 400);

  const mismatch = await api('/api/auth/reset-password', {
    method: 'POST',
    body: { resetToken, newPassword: 'newpass123', confirmPassword: 'different123' }
  });
  assert.equal(mismatch.status, 400);

  const reset = await api('/api/auth/reset-password', {
    method: 'POST',
    body: { resetToken, newPassword: 'newpass123', confirmPassword: 'newpass123' }
  });
  assert.equal(reset.status, 200);

  const oldLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'role-owner@test.com', password: 'secret123' }
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'role-owner@test.com', password: 'newpass123' }
  });
  assert.equal(newLogin.status, 200);
  const newSession = await newLogin.json();
  ctx.ownerToken = newSession.access_token;
});

test('expired OTP is rejected', async () => {
  mailer.clearCapturedEmails();
  await api('/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'role-mechanic@test.com' }
  });
  const { otp } = mailer.lastCapturedEmail();
  await run(
    "UPDATE reset_tokens SET expires_at = $1 WHERE consumed_at IS NULL AND user_id = (SELECT id FROM users WHERE email = $2)",
    [new Date(Date.now() - 1000).toISOString(), 'role-mechanic@test.com']
  );

  const res = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: { email: 'role-mechanic@test.com', otp }
  });
  assert.equal(res.status, 400);
});

test('role-scoped endpoints enforce permissions', async () => {
  assert.equal((await api('/api/mechanic/bookings', { token: ctx.ownerToken })).status, 403);
  assert.equal((await api('/api/partner/emergencies', { token: ctx.ownerToken })).status, 403);
  assert.equal((await api('/api/mechanic/bookings', { token: ctx.mechanicToken })).status, 200);
  assert.equal((await api('/api/partner/emergencies', { token: ctx.partnerToken })).status, 200);

  const bookingsRes = await api('/api/mechanic/bookings', { token: ctx.mechanicToken });
  const { bookings } = await bookingsRes.json();
  assert.ok(bookings.length >= 1);

  const forbidden = await api('/api/bookings', {
    method: 'POST',
    token: ctx.mechanicToken,
    body: {
      mechanicId: 'MCH-001',
      vehicle: 'x',
      category: 'Battery Health Check',
      description: 'x'
    }
  });
  assert.equal(forbidden.status, 403);

  const emergenciesRes = await api('/api/partner/emergencies', { token: ctx.partnerToken });
  const { emergencies } = await emergenciesRes.json();
  assert.ok(emergencies.length >= 1);
});

test('first-time Google signup requires role selection and role details', async () => {
  const signupToken = jwt.sign(
    {
      purpose: 'google_signup',
      googleId: 'google-test-123',
      email: 'google-new@test.com',
      name: 'Google User'
    },
    process.env.JWT_SECRET,
    { expiresIn: '10m' }
  );

  const noRole = await api('/api/auth/google/complete', {
    method: 'POST',
    body: { signupToken }
  });
  assert.equal(noRole.status, 400);

  const complete = await api('/api/auth/google/complete', {
    method: 'POST',
    body: {
      signupToken,
      role: 'owner',
      profile: {
        phone: '+92-300-2222222',
        city: 'Karachi',
        vehicleMake: 'Tesla',
        vehicleModel: 'Model 3',
        vehicleYear: '2025'
      }
    }
  });
  assert.equal(complete.status, 201);
  const data = await complete.json();
  assert.equal(data.user.email, 'google-new@test.com');
  assert.equal(data.user.role, 'owner');
  assert.equal(data.user.profile.vehicleModel, 'Model 3');
  assert.ok(data.access_token);
  assert.ok(data.refresh_token);

  const duplicate = await api('/api/auth/google/complete', {
    method: 'POST',
    body: { signupToken, role: 'mechanic' }
  });
  assert.equal(duplicate.status, 409);
});

test('Google sign-in validates credentials and reports configuration state', async () => {
  const missing = await api('/api/auth/google', { method: 'POST', body: {} });
  assert.equal(missing.status, 400);

  const invalid = await api('/api/auth/google', {
    method: 'POST',
    body: { credential: 'not-a-valid-google-token' }
  });
  assert.equal(invalid.status, 401);

  const saved = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  try {
    const unconfigured = await api('/api/auth/google', {
      method: 'POST',
      body: { credential: 'x' }
    });
    assert.equal(unconfigured.status, 503);
  } finally {
    process.env.GOOGLE_CLIENT_ID = saved;
  }
});

test('data is persisted to PostgreSQL (visible from a fresh process)', () => {
  const script = `
    const { Client } = require('pg');
    (async () => {
      const client = new Client({ connectionString: process.env.DATABASE_URL });
      await client.connect();
      const requests = await client.query('SELECT COUNT(*)::int AS n FROM service_requests');
      const users = await client.query('SELECT COUNT(*)::int AS n FROM users');
      console.log(JSON.stringify({ requests: requests.rows[0].n, users: users.rows[0].n }));
      await client.end();
    })().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  `;
  const out = execFileSync('node', ['-e', script], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    encoding: 'utf8'
  });
  const counts = JSON.parse(out.trim());
  assert.ok(counts.users >= 1);
  assert.ok(counts.requests >= 2);
});
