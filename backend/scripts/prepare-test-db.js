require('dotenv').config({ quiet: true });
const { Client } = require('pg');

const testUrl = process.env.TEST_DATABASE_URL || 'postgres://evcare:evcare@localhost:5432/ev_care_test';

async function main() {
  const parsed = new URL(testUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) throw new Error('Invalid test database name');

  const adminUrl = new URL(testUrl);
  adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (existing.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }

  const client = new Client({ connectionString: testUrl });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }

  console.log(`Test database ready: ${dbName}`);
}

main().catch((err) => {
  console.error('Test database setup failed:', err.message || err.code || err);
  console.error('Is PostgreSQL running? Start it with: docker compose up -d');
  process.exit(1);
});
