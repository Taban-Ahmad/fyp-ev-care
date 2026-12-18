const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

let pool = null;

function buildPool(config) {
  const instance = new Pool({
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    allowExitOnIdle: true,
    ...config,
    max: 5
  });
  // Idle clients can be dropped by the server (e.g. when a managed database sleeps).
  instance.on('error', (err) => console.error('Unexpected PostgreSQL pool error:', err.message));
  return instance;
}

async function createPool() {
  if (process.env.DATABASE_URL) {
    return buildPool({ connectionString: process.env.DATABASE_URL });
  }

  const { createDatabaseConnector } = require('@aws-amplifygen3/db-js');
  const connector = createDatabaseConnector();
  const config = await connector.pgConfig();
  return buildPool(config);
}

async function getPool() {
  if (!pool) pool = await createPool();
  return pool;
}

async function query(text, params = []) {
  const client = await getPool();
  return client.query(text, params);
}

async function one(text, params = []) {
  const result = await query(text, params);
  return result.rows[0] || null;
}

async function many(text, params = []) {
  const result = await query(text, params);
  return result.rows;
}

async function run(text, params = []) {
  return query(text, params);
}

async function transaction(fn) {
  const client = await getPool();
  const connection = await client.connect();
  try {
    await connection.query('BEGIN');
    const result = await fn(connection);
    await connection.query('COMMIT');
    return result;
  } catch (err) {
    await connection.query('ROLLBACK');
    throw err;
  } finally {
    connection.release();
  }
}

async function migrate() {
  const migrationsDir = path.join(__dirname, '..', 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const db = await getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const applied = await db.query('SELECT name FROM public.schema_migrations');
  const appliedNames = new Set(applied.rows.map((row) => row.name));

  for (const file of files) {
    if (appliedNames.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO public.schema_migrations (name, applied_at) VALUES ($1, $2)',
        [file, new Date().toISOString()]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

async function close() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

module.exports = { query, one, many, run, transaction, migrate, close };
