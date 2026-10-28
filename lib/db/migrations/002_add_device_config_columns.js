/**
 * Migration 002 — add device config columns
 *
 * Adds columns that store the result of a ZIMRA GetConfig call so the app
 * no longer needs hardcoded fallbacks for qrUrl, applicableTaxes, etc.
 *
 * Run once:
 *   node lib/db/migrations/002_add_device_config_columns.js
 */

'use strict';
require('dotenv').config({ path: '.env.local' });
const { query } = require('../index');

async function up() {
  await query(`
    ALTER TABLE devices
      ADD COLUMN IF NOT EXISTS qr_url             TEXT,
      ADD COLUMN IF NOT EXISTS applicable_taxes   JSONB,
      ADD COLUMN IF NOT EXISTS fiscal_day_max_hrs INTEGER,
      ADD COLUMN IF NOT EXISTS receipt_print_form TEXT,
      ADD COLUMN IF NOT EXISTS config_synced_at   TIMESTAMPTZ;
  `);
  console.log('Migration 002 applied — device config columns added.');
}

up().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });
