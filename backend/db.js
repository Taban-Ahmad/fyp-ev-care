const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'ev_care.db');

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mechanics (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    skills TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    service_radius_km REAL NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    rating REAL NOT NULL DEFAULT 0,
    base_fee INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS partners (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    service_types TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    service_radius_km REAL NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    rating REAL NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS service_requests (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('booking', 'emergency')),
    provider_id TEXT,
    provider_name TEXT,
    vehicle TEXT,
    category TEXT,
    emergency_type TEXT,
    description TEXT,
    scheduled_at TEXT,
    address TEXT,
    lat REAL,
    lng REAL,
    provider_lat REAL,
    provider_lng REAL,
    eta_minutes INTEGER,
    status TEXT NOT NULL,
    completion_notes TEXT,
    invoice_amount INTEGER,
    report TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    request_id TEXT NOT NULL,
    status TEXT NOT NULL,
    at TEXT NOT NULL,
    FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE
  );
`);

function seedMechanics() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM mechanics').get().n;
  if (count > 0) return;
  const insert = db.prepare(
    `INSERT INTO mechanics (id, name, skills, lat, lng, service_radius_km, available, rating, base_fee)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const rows = [
    ['MCH-001', 'Johar Town EV Garage', ['Periodic Maintenance & Diagnostics', 'Battery Health Check'], 31.4697, 74.2728, 8, 1, 4.8, 1500],
    ['MCH-002', 'Model Town Electric Works', ['Brake & Suspension Inspection', 'Charging Port Repair'], 31.4838, 74.3182, 6, 1, 4.5, 1200],
    ['MCH-003', 'Gulberg Mobile EV Mechanic', ['Battery Health Check', 'Charging Port Repair', 'Periodic Maintenance & Diagnostics'], 31.5167, 74.3436, 10, 0, 4.9, 1800]
  ];
  for (const [id, name, skills, lat, lng, radius, available, rating, fee] of rows) {
    insert.run(id, name, JSON.stringify(skills), lat, lng, radius, available, rating, fee);
  }
}

function seedPartners() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM partners').get().n;
  if (count > 0) return;
  const insert = db.prepare(
    `INSERT INTO partners (id, name, service_types, lat, lng, service_radius_km, available, rating)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const rows = [
    ['PRT-001', 'EcoRescue Towing Unit', ['Towing', 'Mobile Mechanic'], 31.4700, 74.2750, 12, 1, 4.7],
    ['PRT-002', 'City Tow & Recovery', ['Towing'], 31.5000, 74.3200, 9, 1, 4.4],
    ['PRT-003', 'Rapid EV Battery Rescue', ['Mobile Mechanic'], 31.4800, 74.3000, 10, 1, 4.8],
    ['PRT-004', 'Highway Assist Partners', ['Towing', 'Mobile Mechanic'], 31.5200, 74.3600, 7, 0, 4.6]
  ];
  for (const [id, name, types, lat, lng, radius, available, rating] of rows) {
    insert.run(id, name, JSON.stringify(types), lat, lng, radius, available, rating);
  }
}

seedMechanics();
seedPartners();

module.exports = { db, DB_PATH };
