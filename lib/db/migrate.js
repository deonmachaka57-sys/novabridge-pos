/**
 * Novabridge POS — Database Migration (fixed)
 * Run: node lib/db/migrate.js
 */

require('dotenv').config({ path: '.env.local' });
const { query } = require('./index');

async function migrate() {
  console.log('Running database migration…');
  try {

    // Create enum separately with DO block to handle IF NOT EXISTS
    await query(`
      DO $$ BEGIN
        CREATE TYPE user_role AS ENUM ('superadmin','admin','manager','cashier');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS businesses (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name          VARCHAR(250) NOT NULL,
        tin           VARCHAR(10)  NOT NULL UNIQUE,
        vat_number    VARCHAR(9),
        email         VARCHAR(100),
        phone         VARCHAR(20),
        address       JSONB,
        is_active     BOOLEAN DEFAULT true,
        created_at    TIMESTAMPTZ DEFAULT NOW(),
        updated_at    TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS branches (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        name          VARCHAR(250) NOT NULL,
        address       JSONB,
        contacts      JSONB,
        is_active     BOOLEAN DEFAULT true,
        created_at    TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id   UUID REFERENCES businesses(id) ON DELETE CASCADE,
        branch_id     UUID REFERENCES branches(id) ON DELETE SET NULL,
        email         VARCHAR(100) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        first_name    VARCHAR(100) NOT NULL,
        last_name     VARCHAR(100) NOT NULL,
        role          user_role    NOT NULL DEFAULT 'cashier',
        is_active     BOOLEAN DEFAULT true,
        last_login    TIMESTAMPTZ,
        created_at    TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS devices (
        id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id         UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        branch_id           UUID REFERENCES branches(id),
        zimra_device_id     INTEGER NOT NULL,
        activation_key      VARCHAR(8)   NOT NULL,
        serial_no           VARCHAR(20)  NOT NULL,
        model_name          VARCHAR(100) NOT NULL,
        model_version       VARCHAR(20)  NOT NULL,
        operating_mode      VARCHAR(10)  DEFAULT 'Online',
        certificate_pem     TEXT,
        private_key_pem     TEXT,
        cert_valid_till     DATE,
        qr_url              VARCHAR(100),
        applicable_taxes    JSONB,
        fiscal_day_max_hrs  INTEGER DEFAULT 24,
        day_notif_hrs       INTEGER DEFAULT 2,
        is_active           BOOLEAN DEFAULT true,
        registered_at       TIMESTAMPTZ,
        created_at          TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS fiscal_days (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        device_id       UUID NOT NULL REFERENCES devices(id),
        fiscal_day_no   INTEGER NOT NULL,
        status          VARCHAR(30) DEFAULT 'FiscalDayOpened',
        opened_at       TIMESTAMPTZ NOT NULL,
        closed_at       TIMESTAMPTZ,
        opened_by       UUID REFERENCES users(id),
        closed_by       UUID REFERENCES users(id),
        receipt_counter INTEGER DEFAULT 0,
        counters        JSONB,
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(device_id, fiscal_day_no)
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS receipts (
        id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        business_id           UUID NOT NULL REFERENCES businesses(id),
        device_id             UUID NOT NULL REFERENCES devices(id),
        fiscal_day_id         UUID REFERENCES fiscal_days(id),
        fiscal_day_no         INTEGER NOT NULL,
        receipt_counter       INTEGER NOT NULL,
        receipt_global_no     INTEGER NOT NULL,
        receipt_type          VARCHAR(20) NOT NULL,
        invoice_no            VARCHAR(50) NOT NULL,
        receipt_currency      VARCHAR(3)  NOT NULL,
        receipt_date          TIMESTAMPTZ NOT NULL,
        receipt_total         NUMERIC(21,2) NOT NULL,
        receipt_lines         JSONB NOT NULL,
        receipt_taxes         JSONB NOT NULL,
        receipt_payments      JSONB NOT NULL,
        buyer_data            JSONB,
        receipt_notes         TEXT,
        credit_debit_note     JSONB,
        print_form            VARCHAR(20) DEFAULT 'Receipt48',
        device_signature      JSONB,
        server_signature      JSONB,
        zimra_receipt_id      BIGINT,
        qr_code               TEXT,
        verification_code     VARCHAR(25),
        status                VARCHAR(20) DEFAULT 'pending',
        created_by            UUID REFERENCES users(id),
        created_at            TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`CREATE INDEX IF NOT EXISTS idx_receipts_business   ON receipts(business_id);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_receipts_device     ON receipts(device_id);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_receipts_date       ON receipts(receipt_date);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_receipts_invoice_no ON receipts(invoice_no);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_fiscal_days_device  ON fiscal_days(device_id);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_users_business      ON users(business_id);`);
    await query(`CREATE INDEX IF NOT EXISTS idx_devices_business    ON devices(business_id);`);

    console.log('✅ Migration complete');

    // Create default superadmin
    const bcrypt = require('bcryptjs');
    const hash   = await bcrypt.hash('novabridge2024', 12);
    await query(`
      INSERT INTO users (email, password_hash, first_name, last_name, role)
      VALUES ($1, $2, $3, $4, 'superadmin')
      ON CONFLICT (email) DO NOTHING
    `, ['admin@novabridge.co.zw', hash, 'Novabridge', 'Admin']);

    console.log('✅ Default superadmin: admin@novabridge.co.zw / novabridge2024');

  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exit(1);
  }
  process.exit(0);
}

migrate();
