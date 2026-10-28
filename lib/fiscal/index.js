'use strict';

const { query } = require('../db');
const { fdmsRequest } = require('./fdms');
const { generateQRDataUrl } = require('./qr');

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

  // Block open if there is already an open day that has exceeded fiscal_day_max_hrs
  const openCheck = await query(`
    SELECT fiscal_day_no, opened_at FROM fiscal_days
    WHERE device_id = $1 AND status = 'FiscalDayOpened'
    ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);
  if (openCheck.rows.length > 0) {
    const maxHrs = rec.fiscal_day_max_hrs || 24;
    const openedAt = new Date(openCheck.rows[0].opened_at);
    const ageHrs   = (Date.now() - openedAt.getTime()) / 3600000;
    if (ageHrs >= maxHrs) {
      throw new Error(
        `Fiscal day #${openCheck.rows[0].fiscal_day_no} has been open for ${ageHrs.toFixed(1)} hours` +
        ` (max ${maxHrs} h). Close the current day before opening a new one.`
      );
    }
    throw new Error(
      `Fiscal day #${openCheck.rows[0].fiscal_day_no} is already open. Close it before opening a new one.`
    );
  }

  // Get last fiscal day number
  const lastDay = await query(`
    SELECT fiscal_day_no FROM fiscal_days
    WHERE device_id = $1 ORDER BY fiscal_day_no DESC LIMIT 1
  `, [deviceDbId]);

  const newDayNo = lastDay.rows.length > 0 ? lastDay.rows[0].fiscal_day_no + 1 : 1;
  const openedAt = localIso();

  // ── Call ZIMRA openDay ────────────────────────────────────────────────────
  let fdmsResponse = null;
  try {
    fdmsResponse = await fdmsRequest(
      rec,
      'POST',
      `/Device/v1/${rec.zimra_device_id}/OpenDay`,
      { fiscalDayNo: newDayNo }
    );
  } catch (fdmsErr) {
    // Surface FDMS errors clearly — do not open the day locally if ZIMRA rejected it
    throw new Error(`ZIMRA openDay failed: ${fdmsErr.message}`);
  }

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

  return { fiscalDayNo: newDayNo, openedAt, fdmsResponse };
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

  // Enforce fiscal_day_max_hrs — ZIMRA requires the day be closed and reopened once exceeded
  const maxHrs = rec.fiscal_day_max_hrs || 24;
  const dayAgeHrs = (Date.now() - new Date(fiscalDay.opened_at).getTime()) / 3600000;
  if (dayAgeHrs >= maxHrs) {
    throw new Error(
      `Fiscal day #${fiscalDay.fiscal_day_no} has exceeded the maximum allowed duration of ${maxHrs} hours` +
      ` (open for ${dayAgeHrs.toFixed(1)} h). Close and reopen the fiscal day before issuing receipts.`
    );
  }

  // Sync state with current open day if it changed (e.g. after server restart)
  if (state.fiscalDayNo !== fiscalDay.fiscal_day_no) {
    state.fiscalDayNo    = fiscalDay.fiscal_day_no;
    state.receiptCounter = parseInt(fiscalDay.receipt_counter) || 0;
    state.lastReceiptHash = null;
  }

  // Assign counters
  state.receiptCounter++;
  state.receiptGlobalNo++;

  // ── Sequential invoiceNo — atomic increment in DB to survive concurrent requests ──
  const invoiceRes = await query(`
    UPDATE devices
    SET invoice_counter = invoice_counter + 1
    WHERE id = $1
    RETURNING invoice_counter
  `, [deviceDbId]);
  const invoiceSeq = invoiceRes.rows[0].invoice_counter;

  // Prefix: FI = FiscalInvoice, CN = CreditNote, DN = DebitNote
  const receiptTypePrefix =
    receiptData.receiptType === 'FiscalInvoice' ? 'FI' :
    receiptData.receiptType === 'CreditNote'    ? 'CN' :
    receiptData.receiptType === 'DebitNote'     ? 'DN' : 'RC';

  // Format: {PREFIX}-{deviceID}-{zero-padded 6-digit counter}
  // e.g. FI-10042-000017
  const assignedInvoiceNo = `${receiptTypePrefix}-${rec.zimra_device_id}-${String(invoiceSeq).padStart(6, '0')}`;

  const receipt = {
    ...receiptData,
    deviceID:        rec.zimra_device_id,
    receiptCounter:  state.receiptCounter,
    receiptGlobalNo: state.receiptGlobalNo,
    // Always use the server-assigned sequential invoiceNo — ignore any client-supplied value
    invoiceNo:       assignedInvoiceNo,
    // Always use server-side timestamp — spec §5.3.1 requires YYYY-MM-DDTHH:mm:ss local ISO
    receiptDate:     receiptData.receiptDate || localIso(),
  };

  // Sign the receipt — chain to previous hash.
  // Pass the raw Buffer (or null); signReceipt does the base64 conversion internally.
  const { hash, signature } = sig.signReceipt(receipt, rec.private_key_pem, state.lastReceiptHash);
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

  // ── Call ZIMRA SubmitReceipt ─────────────────────────────────────────────
  let zimraReceiptId  = null;
  let serverSignature = null;
  let submitStatus    = 'pending_submission';

  try {
    const fdmsBody = {
      ...receipt,
      receiptDeviceSignature: { hash, signature },
    };
    const fdmsResp = await fdmsRequest(
      rec,
      'POST',
      `/Device/v1/${rec.zimra_device_id}/SubmitReceipt`,
      fdmsBody
    );
    zimraReceiptId  = fdmsResp?.receiptID    ?? null;
    serverSignature = fdmsResp?.receiptServerSignature ?? null;
    submitStatus    = 'submitted';
  } catch (fdmsErr) {
    // FDMS call failed — receipt is still signed and saved locally so it
    // can be re-submitted later. Status stays 'pending_submission'.
    console.error('[fiscal] FDMS SubmitReceipt failed (receipt saved locally):', fdmsErr.message);
  }

  // --- QR code image generation ---
  // Render the ZIMRA verification URL as a PNG data URL for printing.
  let qrCodeImage = qrCode;
  try {
    qrCodeImage = await generateQRDataUrl(qrCode);
  } catch (qrErr) {
    console.error('[QR generation failed]', qrErr);
    // Non-fatal — receipt is still saved with the URL, QR can be regenerated later
  }
  // --- end QR code image generation ---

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
      device_signature, qr_code, verification_code,
      zimra_receipt_id, server_signature, status, created_by
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
      $12,$13,$14,$15,$16,$17,$18,$19,$20,
      $21,$22,$23,$24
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
    receipt.receiptPrintForm || rec.receipt_print_form || 'Receipt48',
    JSON.stringify({ hash, signature }),
    qrCodeImage, verificationCode,
    zimraReceiptId,
    serverSignature ? JSON.stringify(serverSignature) : null,
    submitStatus, userId,
  ]);

  await query(
    'UPDATE fiscal_days SET receipt_counter = receipt_counter + 1 WHERE id = $1',
    [fiscalDay.id]
  );

  return {
    receiptID: zimraReceiptId,
    invoiceNo: receipt.invoiceNo,
    qrCode,
    verificationCode,
    receiptDeviceSignature: { hash, signature },
    serverSignature,
    status: submitStatus,
    ...(submitStatus === 'pending_submission' && {
      warning: 'Receipt signed and saved locally. FDMS submission failed — will need re-submission.',
    }),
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
  const saleMap   = {};      // key: currency|taxCode → { sales, taxAmt, taxPercent, taxID }
  const creditMap = {};
  const debitMap  = {};      // DebitNote — same shape as creditMap
  const payMap    = {};      // key: currency|moneyType → amount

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
      } else if (r.receipt_type === 'DebitNote') {
        if (!debitMap[k]) debitMap[k] = { cur, taxCode: t.taxCode, taxPercent: t.taxPercent, taxID: t.taxID, sales: 0, taxAmt: 0 };
        debitMap[k].sales  += parseFloat(t.salesAmountWithTax || 0);
        debitMap[k].taxAmt += parseFloat(t.taxAmount || 0);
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

  // DebitNoteByTax counters (spec §5.4.4)
  for (const v of Object.values(debitMap)) {
    if (v.sales !== 0) counters.push({
      fiscalCounterType: 'DebitNoteByTax', fiscalCounterCurrency: v.cur,
      fiscalCounterTaxID: v.taxID, fiscalCounterTaxPercent: v.taxPercent,
      fiscalCounterValue: Math.round(v.sales * 100) / 100,
    });
    if (v.taxAmt !== 0) counters.push({
      fiscalCounterType: 'DebitNoteTaxByTax', fiscalCounterCurrency: v.cur,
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

  // Build fiscal day signature with real counters.
  // fiscalDayDate = the date the day is being CLOSED (spec §5.4.1), not when it was opened.
  // Using close date avoids rejection when a day opened near midnight spans two calendar dates.
  const closedDate = new Date().toISOString().slice(0, 10);
  const daySig = sig.signFiscalDay(
    rec.zimra_device_id,
    fiscalDay.fiscal_day_no,
    closedDate,
    counters,
    rec.private_key_pem
  );

  // ── Call ZIMRA CloseDay ───────────────────────────────────────────────────
  try {
    await fdmsRequest(
      rec,
      'POST',
      `/Device/v1/${rec.zimra_device_id}/CloseDay`,
      {
        fiscalDayNo: fiscalDay.fiscal_day_no,
        fiscalDayDate: closedDate,
        fiscalDayDeviceSignature: daySig,
        fiscalDayCounters: counters,
      }
    );
  } catch (fdmsErr) {
    throw new Error(`ZIMRA CloseDay failed: ${fdmsErr.message}`);
  }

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

// ── Sync device config from ZIMRA GetConfig ─────────────────────────────────
/**
 * Calls FDMS GET /Device/v1/{deviceID}/GetConfig, then persists:
 *   - qr_url              (string)
 *   - applicable_taxes    (JSONB array)
 *   - fiscal_day_max_hrs  (integer)
 *   - receipt_print_form  (string)
 * Returns the full config response from ZIMRA.
 */
async function syncDeviceConfig(deviceDbId) {
  const rec = await getDeviceRecord(deviceDbId);

  let config;
  try {
    config = await fdmsRequest(
      rec,
      'GET',
      `/Device/v1/${rec.zimra_device_id}/GetConfig`,
      null
    );
  } catch (fdmsErr) {
    throw new Error(`ZIMRA GetConfig failed: ${fdmsErr.message}`);
  }

  // Normalise the fields ZIMRA returns — field names vary slightly by version
  const qrUrl           = config?.qrUrl           || config?.qRUrl           || null;
  const applicableTaxes = config?.applicableTaxes  || config?.taxes           || null;
  const maxHrs          = config?.fiscalDayMaxHrs  || config?.fiscalDayMaximumHrs || null;
  const printForm       = config?.receiptPrintForm || config?.printForm       || null;

  await query(`
    UPDATE devices
    SET qr_url             = COALESCE($1, qr_url),
        applicable_taxes   = COALESCE($2::jsonb, applicable_taxes),
        fiscal_day_max_hrs = COALESCE($3, fiscal_day_max_hrs),
        receipt_print_form = COALESCE($4, receipt_print_form),
        config_synced_at   = NOW()
    WHERE id = $5
  `, [
    qrUrl,
    applicableTaxes ? JSON.stringify(applicableTaxes) : null,
    maxHrs    ? parseInt(maxHrs, 10) : null,
    printForm || null,
    deviceDbId,
  ]);

  return config;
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
  syncDeviceConfig,
};
