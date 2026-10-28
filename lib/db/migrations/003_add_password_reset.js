'use strict';
require('dotenv').config({ path: '.env.local' });
const { query } = require('../index');

async function up() {
  await query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS password_reset_token TEXT,
      ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMPTZ;
  `);
  console.log('Migration 003 applied — password reset columns added.');
}

up().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });