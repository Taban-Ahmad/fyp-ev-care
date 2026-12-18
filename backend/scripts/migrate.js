require('dotenv').config({ quiet: true });
if (process.env.DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
}
const { migrate, close } = require('../db');

migrate()
  .then(() => console.log('Migrations applied'))
  .catch((err) => {
    console.error('Migration failed:', err.message || err.code || err);
    process.exitCode = 1;
  })
  .finally(() => close());
