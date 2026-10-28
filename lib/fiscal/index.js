'use strict';

const { query } = require('../db');

// In-memory cache per device — augmented with DB-persisted values on boot
const deviceCache = new Map();

function getSignatures() {
  return require('./signatures');
}

/**
 * Load the device DB record including keys.
 */
async function getDeviceRecord(deviceDbId) {
  const res = await query('SELECT * FROM devices WHERE id = $1', [deviceDbId]);
  const rec = res.rows[0];
  if (!rec) throw new Error('Device not found');
  if (!rec.private_key_pem) throw new Error('Device has no private key — complete device registration first');
  return rec;
}

/**
 * Get device state, seeding counters from DB on first access.
 * This means server restarts reload the correct receipt global number.
 */
async function getDeviceState(deviceDbId) {
  if (deviceCache.has(deviceDbId)) return deviceCache.get(deviceDbId);

  // Seed from DB: pick up where the last receipt left off
  const lastReceipt = await query(`
    SELECT receipt_global_no, receipt_counter, device_signature
    FROM receipts
    WHERE device_id = $1
    ORDER BY receipt_global_no DESC LIMIT 1
  `, [deviceDbId]);

  const openDay = await query(`
    SELECT fiscal_day_no, receipt_counter, opened_at
    FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);

  const lastR = lastReceipt.rows[0];
  const openD = openDay.rows[0];

  const state = {
    // Restore receipt global number from DB — survive server restarts
    receiptGlobalNo:  lastR ? parseInt(lastR.receipt_global_no) : 0,
    // Counter is per fiscal day; restore from open day or last receipt
    receiptCounter:   openD ? parseInt(openD.receipt_counter) : (lastR ? parseInt(lastR.receipt_counter) : 0),
    // Restore hash chain from last receipt signature
    lastReceiptHash:  lastR?.device_signature?.hash
      ? Buffer.from(lastR.device_signature.hash, 'base64')
      : null,
    fiscalDayNo:     openD ? openD.fiscal_day_no : null,
    fiscalDayOpened: openD ? openD.opened_at : null,
  };

  deviceCache.set(deviceDbId, state);
  return state;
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
  const state = await getDeviceState(deviceDbId);

  // Get last fiscal day number
  const lastDay = await query(`
    SELECT fiscal_day_no FROM fiscal_days
    WHERE device_id = $1 ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);

  const newDayNo = lastDay.rows.length > 0 ? lastDay.rows[0].fiscal_day_no + 1 : 1;
  const openedAt = localIso();

  // Use INSERT … ON CONFLICT DO UPDATE so we always get the row back
  const inserted = await query(`
    INSERT INTO fiscal_days (device_id, fiscal_day_no, status, opened_at, opened_by)
    VALUES ($1, $2, 'FiscalDayOpened', NOW(), $3)
    ON CONFLICT (device_id, fiscal_day_no) DO UPDATE
      SET status = EXCLUDED.status, opened_at = EXCLUDED.opened_at, opened_by = EXCLUDED.opened_by
    RETURNING id, fiscal_day_no
  `, [deviceDbId, newDayNo, userId]);

  if (!inserted.rows[0]) throw new Error('Could not open fiscal day');

  // Reset per-day counter for new day; preserve global counter
  state.fiscalDayNo     = newDayNo;
  state.fiscalDayOpened = openedAt;
  state.receiptCounter  = 0;
  state.lastReceiptHash = null;

  return { fiscalDayNo: newDayNo, openedAt };
}

// ── Submit receipt ───────────────────────────────────────────────────────────
async function submitReceipt(deviceDbId, receiptData, userId) {
  const rec   = await getDeviceRecord(deviceDbId);
  const state = await getDeviceState(deviceDbId);
  const sig   = getSignatures();

  // Get open fiscal day
  const dayRes = await query(`
    SELECT * FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  const fiscalDay = dayRes.rows[0];
  if (!fiscalDay) throw new Error('No open fiscal day — open a fiscal day first from the Dashboard');

  // Sync state with current open day if it changed (e.g. after server restart)
  if (state.fiscalDayNo !== fiscalDay.fiscal_day_no) {
    state.fiscalDayNo    = fiscalDay.fiscal_day_no;
    state.receiptCounter = parseInt(fiscalDay.receipt_counter) || 0;
    state.lastReceiptHash = null;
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

  // Sign the receipt — chain to previous hash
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

  // Update last receipt hash in memory
  state.lastReceiptHash = Buffer.from(hash, 'base64');

  // Save to DB
  const devRes     = await query('SELECT business_id FROM devices WHERE id=$1', [deviceDbId]);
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
    receiptID:   null,   // Populated after ZIMRA live integration
    qrCode,
    verificationCode,
    receiptDeviceSignature: { hash, signature },
    message: 'Receipt signed and saved. Submit to ZIMRA after device registration.',
  };
}

// ── Close fiscal day ─────────────────────────────────────────────────────────
async function closeFiscalDay(deviceDbId, userId) {
  const rec   = await getDeviceRecord(deviceDbId);
  const state = await getDeviceState(deviceDbId);
  const sig   = getSignatures();

  const dayRes = await query(`
    SELECT * FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  const fiscalDay = dayRes.rows[0];
  if (!fiscalDay) throw new Error('No open fiscal day found');

  // Build fiscal day counters from receipts (ZIMRA §5.4.4)
  // SaleByTax: gross sales per currency per taxCode
  // SaleTaxByTax: VAT collected per currency per taxCode
  // CreditNoteByTax: credit notes per currency per taxCode
  // BalanceByMoneyType: total per payment method per currency
  const receiptRows = await query(`
    SELECT receipt_type, receipt_currency, receipt_taxes, receipt_payments
    FROM receipts
    WHERE fiscal_day_id = $1
  `, [fiscalDay.id]);

  const counters = [];
  const saleMap = {};        // key: currency|taxCode → { sales, taxAmt, taxPercent, taxID }
  const creditMap = {};
  const payMap = {};         // key: currency|moneyType → amount

  for (const r of receiptRows.rows) {
    const cur  = r.receipt_currency;
    const taxes = Array.isArray(r.receipt_taxes) ? r.receipt_taxes : (r.receipt_taxes ? JSON.parse(r.receipt_taxes) : []);
    const pmts  = Array.isArray(r.receipt_payments) ? r.receipt_payments : (r.receipt_payments ? JSON.parse(r.receipt_payments) : []);

    for (const t of taxes) {
      const k = `${cur}|${t.taxCode}|${t.taxPercent ?? ''}`;
      if (r.receipt_type === 'FiscalInvoice') {
        if (!saleMap[k]) saleMap[k] = { cur, taxCode: t.taxCode, taxPercent: t.taxPercent, taxID: t.taxID, sales: 0, taxAmt: 0 };
        saleMap[k].sales  += parseFloat(t.salesAmountWithTax || 0);
        saleMap[k].taxAmt += parseFloat(t.taxAmount || 0);
      } else if (r.receipt_type === 'CreditNote') {
        if (!creditMap[k]) creditMap[k] = { cur, taxCode: t.taxCode, taxPercent: t.taxPercent, taxID: t.taxID, sales: 0, taxAmt: 0 };
        creditMap[k].sales  += parseFloat(t.salesAmountWithTax || 0);
        creditMap[k].taxAmt += parseFloat(t.taxAmount || 0);
      }
    }

    for (const p of pmts) {
      const pk = `${cur}|${p.moneyTypeCode}`;
      if (!payMap[pk]) payMap[pk] = { cur, moneyType: p.moneyTypeCode, total: 0 };
      // Credit notes reduce the balance
      const sign = r.receipt_type === 'CreditNote' ? -1 : 1;
      payMap[pk].total += sign * parseFloat(p.paymentAmount || 0);
    }
  }

  // SaleByTax counters
  for (const v of Object.values(saleMap)) {
    if (v.sales !== 0) counters.push({
      fiscalCounterType: 'SaleByTax', fiscalCounterCurrency: v.cur,
      fiscalCounterTaxID: v.taxID, fiscalCounterTaxPercent: v.taxPercent,
      fiscalCounterValue: Math.round(v.sales * 100) / 100,
    });
    if (v.taxAmt !== 0) counters.push({
      fiscalCounterType: 'SaleTaxByTax', fiscalCounterCurrency: v.cur,
      fiscalCounterTaxID: v.taxID, fiscalCounterTaxPercent: v.taxPercent,
      fiscalCounterValue: Math.round(v.taxAmt * 100) / 100,
    });
  }

  // CreditNoteByTax counters
  for (const v of Object.values(creditMap)) {
    if (v.sales !== 0) counters.push({
      fiscalCounterType: 'CreditNoteByTax', fiscalCounterCurrency: v.cur,
      fiscalCounterTaxID: v.taxID, fiscalCounterTaxPercent: v.taxPercent,
      fiscalCounterValue: Math.round(v.sales * 100) / 100,
    });
    if (v.taxAmt !== 0) counters.push({
      fiscalCounterType: 'CreditNoteTaxByTax', fiscalCounterCurrency: v.cur,
      fiscalCounterTaxID: v.taxID, fiscalCounterTaxPercent: v.taxPercent,
      fiscalCounterValue: Math.round(v.taxAmt * 100) / 100,
    });
  }

  // BalanceByMoneyType counters
  for (const v of Object.values(payMap)) {
    if (v.total !== 0) counters.push({
      fiscalCounterType: 'BalanceByMoneyType', fiscalCounterCurrency: v.cur,
      fiscalCounterMoneyType: v.moneyType,
      fiscalCounterValue: Math.round(v.total * 100) / 100,
    });
  }

  // Build fiscal day signature with real counters
  const openedDate = new Date(fiscalDay.opened_at).toISOString().slice(0, 10);
  const daySig = sig.signFiscalDay(
    rec.zimra_device_id,
    fiscalDay.fiscal_day_no,
    openedDate,
    counters,
    rec.private_key_pem
  );

  // Save counters and close
  await query(`
    UPDATE fiscal_days
    SET status = 'FiscalDayClosed',
        closed_at = NOW(),
        closed_by = $1,
        counters  = $3
    WHERE id = $2
  `, [userId, fiscalDay.id, JSON.stringify(counters)]);

  // Evict cache so next open day gets fresh state
  deviceCache.delete(deviceDbId);

  return { fiscalDayNo: fiscalDay.fiscal_day_no, closed: true, counters, signature: daySig };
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
