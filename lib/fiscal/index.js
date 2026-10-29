'use strict';

const path = require('path');
const FISCAL_LIB = path.resolve(process.cwd(), '../zimra-fiscal-engine');

const { query } = require('../db');

// In-memory cache
const deviceCache = new Map();

function getSignatures() {
  return require(path.join(FISCAL_LIB, 'signatures'));
}

/**
 * Build a minimal FiscalDevice-like object that uses the zimra-fiscal-engine
 * signatures and counters but manages its own state per DB device record.
 */
async function getDeviceRecord(deviceDbId) {
  const res = await query('SELECT * FROM devices WHERE id = $1', [deviceDbId]);
  const rec = res.rows[0];
  if (!rec) throw new Error('Device not found');
  if (!rec.private_key_pem) throw new Error('Device has no private key');
  return rec;
}

/**
 * Get or create device state (counters, last receipt hash etc.)
 */
function getDeviceState(deviceDbId) {
  if (!deviceCache.has(deviceDbId)) {
    deviceCache.set(deviceDbId, {
      receiptCounter:   0,
      receiptGlobalNo:  0,
      lastReceiptHash:  null,
      fiscalDayNo:      null,
      fiscalDayOpened:  null,
    });
  }
  return deviceCache.get(deviceDbId);
}

function localIso() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}` +
         `T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

// ── Open fiscal day ──────────────────────────────────────────────────────────
async function openFiscalDay(deviceDbId, userId) {
  const rec   = await getDeviceRecord(deviceDbId);
  const state = getDeviceState(deviceDbId);

  // Get last fiscal day number
  const lastDay = await query(`
    SELECT fiscal_day_no FROM fiscal_days
    WHERE device_id = $1 ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);

  const newDayNo = lastDay.rows.length > 0 ? lastDay.rows[0].fiscal_day_no + 1 : 1;
  const openedAt = localIso();

  await query(`
    INSERT INTO fiscal_days (device_id, fiscal_day_no, status, opened_at, opened_by)
    VALUES ($1, $2, 'FiscalDayOpened', NOW(), $3)
    ON CONFLICT (device_id, fiscal_day_no) DO NOTHING
  `, [deviceDbId, newDayNo, userId]);

  // Reset state for new day
  state.fiscalDayNo     = newDayNo;
  state.fiscalDayOpened = openedAt;
  state.receiptCounter  = 0;
  state.lastReceiptHash = null;

  return { fiscalDayNo: newDayNo, openedAt };
}

// ── Submit receipt ───────────────────────────────────────────────────────────
async function submitReceipt(deviceDbId, receiptData, userId) {
  const rec   = await getDeviceRecord(deviceDbId);
  const state = getDeviceState(deviceDbId);
  const sig   = getSignatures();

  // Get open fiscal day
  const dayRes = await query(`
    SELECT * FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  const fiscalDay = dayRes.rows[0];
  if (!fiscalDay) throw new Error('No open fiscal day — open a fiscal day first from the Dashboard');

  // Sync state with DB
  if (!state.fiscalDayNo) {
    state.fiscalDayNo    = fiscalDay.fiscal_day_no;
    state.receiptCounter = fiscalDay.receipt_counter || 0;
  }

  // Assign counters
  state.receiptCounter++;
  state.receiptGlobalNo++;

  const receipt = {
    ...receiptData,
    deviceID:        rec.zimra_device_id,
    receiptCounter:  state.receiptCounter,
    receiptGlobalNo: state.receiptGlobalNo,
  };

  // Sign the receipt
  const prevHashB64 = state.lastReceiptHash
    ? state.lastReceiptHash.toString('base64')
    : null;

  const { hash, signature } = sig.signReceipt(receipt, rec.private_key_pem, prevHashB64);
  receipt.receiptDeviceSignature = { hash, signature };

  // Build QR code
  const qrUrl = rec.qr_url || 'https://invoice.zimra.co.zw';
  const qrCode = sig.buildQrUrl(
    qrUrl, rec.zimra_device_id,
    receipt.receiptDate, receipt.receiptGlobalNo, signature
  );
  const verificationCode = sig.formatVerificationCode(sig.buildQrData(signature));

  // Update last receipt hash
  state.lastReceiptHash = Buffer.from(hash, 'base64');

  // Save to DB
  const devRes    = await query('SELECT business_id FROM devices WHERE id=$1', [deviceDbId]);
  const businessId = devRes.rows[0]?.business_id;

  await query(`
    INSERT INTO receipts (
      business_id, device_id, fiscal_day_id, fiscal_day_no,
      receipt_counter, receipt_global_no, receipt_type, invoice_no,
      receipt_currency, receipt_date, receipt_total,
      receipt_lines, receipt_taxes, receipt_payments,
      buyer_data, receipt_notes, print_form,
      device_signature, qr_code, verification_code, status, created_by
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
      $12,$13,$14,$15,$16,$17,$18,$19,$20,'submitted',$21
    )
  `, [
    businessId, deviceDbId, fiscalDay.id, fiscalDay.fiscal_day_no,
    state.receiptCounter, state.receiptGlobalNo,
    receipt.receiptType, receipt.invoiceNo,
    receipt.receiptCurrency, receipt.receiptDate, receipt.receiptTotal,
    JSON.stringify(receipt.receiptLines),
    JSON.stringify(receipt.receiptTaxes),
    JSON.stringify(receipt.receiptPayments),
    JSON.stringify(receipt.buyerData || null),
    receipt.receiptNotes || null,
    receipt.receiptPrintForm || 'Receipt48',
    JSON.stringify({ hash, signature }),
    qrCode, verificationCode, userId,
  ]);

  await query(
    'UPDATE fiscal_days SET receipt_counter = receipt_counter + 1 WHERE id = $1',
    [fiscalDay.id]
  );

  return {
    receiptID:   null,   // Only available after ZIMRA registration
    qrCode,
    verificationCode,
    receiptDeviceSignature: { hash, signature },
    message: 'Receipt signed and saved. Submit to ZIMRA after device registration.',
  };
}

// ── Close fiscal day ─────────────────────────────────────────────────────────
async function closeFiscalDay(deviceDbId, userId) {
  const rec   = await getDeviceRecord(deviceDbId);
  const state = getDeviceState(deviceDbId);
  const sig   = getSignatures();

  const dayRes = await query(`
    SELECT * FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  const fiscalDay = dayRes.rows[0];
  if (!fiscalDay) throw new Error('No open fiscal day found');

  // Build fiscal day signature
  const openedDate = new Date(fiscalDay.opened_at).toISOString().slice(0, 10);
  const daySig = sig.signFiscalDay(
    rec.zimra_device_id,
    fiscalDay.fiscal_day_no,
    openedDate,
    [],   // counters — empty for now
    rec.private_key_pem
  );

  await query(`
    UPDATE fiscal_days
    SET status = 'FiscalDayClosed', closed_at = NOW(), closed_by = $1
    WHERE id = $2
  `, [userId, fiscalDay.id]);

  // Reset state
  deviceCache.delete(deviceDbId);

  return { fiscalDayNo: fiscalDay.fiscal_day_no, closed: true, signature: daySig };
}

// ── Sync status ──────────────────────────────────────────────────────────────
async function syncFiscalDayStatus(deviceDbId) {
  const res = await query(`
    SELECT * FROM fiscal_days
    WHERE device_id = $1
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  return res.rows[0] || null;
}

// ── Day summary ──────────────────────────────────────────────────────────────
async function getDaySummary(deviceDbId) {
  const res = await query(`
    SELECT
      COUNT(*)                                                       AS total_receipts,
      SUM(receipt_total) FILTER(WHERE receipt_type='FiscalInvoice') AS total_sales,
      receipt_currency
    FROM receipts r
    JOIN fiscal_days fd ON r.fiscal_day_id = fd.id
    WHERE r.device_id = $1 AND fd.status = 'FiscalDayOpened'
    GROUP BY receipt_currency
  `, [deviceDbId]);
  return res.rows;
}

module.exports = {
  openFiscalDay,
  submitReceipt,
  closeFiscalDay,
  syncFiscalDayStatus,
  getDaySummary,
};
