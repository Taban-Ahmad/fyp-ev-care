const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Isolate the test database before the app (and db module) are loaded.
const dbPath = path.join(os.tmpdir(), `ev_care_test_${Date.now()}.db`);
process.env.DB_PATH = dbPath;

const app = require('../index');
const { db } = require('../db');

let server;
let base;
const ctx = { token: null, bookingId: null, emergencyId: null };

function cleanupDbFiles() {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(dbPath + suffix, { force: true });
    } catch (e) {
      /* ignore */
    }
  }
}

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
  cleanupDbFiles();
  server = app.listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  if (server) server.close();
  try {
    db.close();
  } catch (e) {
    /* ignore */
  }
  cleanupDbFiles();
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

test('data is persisted to the SQLite file (visible from a fresh process)', () => {
  const script = `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.env.DB_PATH);
    const n = db.prepare('SELECT COUNT(*) AS n FROM service_requests').get().n;
    const u = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    console.log(JSON.stringify({ requests: n, users: u }));
    db.close();
  `;
  const out = execFileSync('node', ['-e', script], {
    env: { ...process.env, DB_PATH: dbPath },
    encoding: 'utf8'
  });
  const counts = JSON.parse(out.trim());
  assert.ok(counts.users >= 1);
  assert.ok(counts.requests >= 2);
});
