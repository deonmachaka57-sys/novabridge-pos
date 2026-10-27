/**
 * Migration: add invoice_counter to devices table
 * Run: node lib/db/migrations/001_add_invoice_counter.js
 */

require('dotenv').config({ path: '.env.local' });
const { query } = require('../index');

async function migrate() {
  console.log('Adding invoice_counter to devices…');
  try {
    await query(`
      ALTER TABLE devices
        ADD COLUMN IF NOT EXISTS invoice_counter INTEGER NOT NULL DEFAULT 0;
    `);
    console.log('✅ invoice_counter column added');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
  process.exit(0);
}

migrate();
