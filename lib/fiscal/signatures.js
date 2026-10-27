/**
 * ZIMRA Fiscal Device Gateway — Signature & Hash Generation
 * Implements spec §13 (Signatures generation and verification rules).
 *
 * Supported algorithms (spec §4.2):
 *   1. ECC ECDSA on SECG secp256r1 / prime256v1  (preferred)
 *   2. RSA 2048
 *
 * Node.js built-in `crypto` is used throughout — no third-party deps.
 */

'use strict';

const crypto = require('crypto');

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Convert a decimal amount (e.g. 12.34) to integer cents (1234). */
function toCents(amount) {
  // Round to avoid floating-point surprises
  return Math.round(Number(amount) * 100);
}

/**
 * Format taxPercent for signature strings.
 * spec §13.2.1: integer → "15.00", 14.5 → "14.50", exempt (null/undefined) → ""
 */
function formatTaxPercent(taxPercent) {
  if (taxPercent === null || taxPercent === undefined) return '';
  return Number(taxPercent).toFixed(2);
}

// ─────────────────────────────────────────────────────────────────────────────
// Receipt Device Signature  (spec §13.2.1)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build the concatenated string used for receipt hash & device signature.
 *
 * Field order (spec §13.2.1):
 *   1 deviceID
 *   2 receiptType          (UPPER CASE)
 *   3 receiptCurrency      (UPPER CASE)
 *   4 receiptGlobalNo
 *   5 receiptDate          (ISO-8601 local, YYYY-MM-DDTHH:mm:ss)
 *   6 receiptTotal         (cents)
 *   7 receiptTaxes         (concatenated lines — see below)
 *   8 previousReceiptHash  (base64, omit for first receipt in fiscal day)
 *
 * Tax line format: taxCode || taxPercent || taxAmount(cents) || salesAmountWithTax(cents)
 * Taxes ordered by taxID asc, then taxCode asc.
 *
 * All amounts (receiptTotal included) are signed integer cents: 945.00 → "94500".
 * Credit notes already carry negative amounts, so toCents() preserves the sign.
 */
function buildReceiptHashInput(receipt, previousReceiptHash = null) {
  const {
    deviceID,
    receiptType,
    receiptCurrency,
    receiptGlobalNo,
    receiptDate,
    receiptTotal,
    receiptTaxes = [],
  } = receipt;

  // Sort taxes: taxID asc, then taxCode asc (empty taxCode sorts before 'A').
  // Ordinal comparison — localeCompare is locale-dependent and could reorder codes.
  const sortedTaxes = [...(receiptTaxes || [])].sort((a, b) => {
    if (a.taxID !== b.taxID) return a.taxID - b.taxID;
    const codeA = a.taxCode || '';
    const codeB = b.taxCode || '';
    return codeA < codeB ? -1 : codeA > codeB ? 1 : 0;
  });

  const taxStr = sortedTaxes.map(t => {
    const code    = t.taxCode || '';
    const pct     = formatTaxPercent(t.taxPercent);
    const taxAmt  = toCents(t.taxAmount);
    const salesAmt = toCents(t.salesAmountWithTax);
    return `${code}${pct}${taxAmt}${salesAmt}`;
  }).join('');

  // Normalise date: strip timezone info, keep YYYY-MM-DDTHH:mm:ss
  const datePart = receiptDate.slice(0, 19);

  const parts = [
    String(deviceID),
    receiptType.toUpperCase(),
    receiptCurrency.toUpperCase(),
    String(receiptGlobalNo),
    datePart,
    String(toCents(receiptTotal)),
    taxStr,
  ];

  if (previousReceiptHash) parts.push(previousReceiptHash);

  return parts.join('');
}

/**
 * Compute SHA-256 hash of the receipt concatenation string.
 * Returns Buffer (use .toString('base64') for transmission).
 */
function hashReceipt(receipt, previousReceiptHash = null) {
  const input = buildReceiptHashInput(receipt, previousReceiptHash);
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

/**
 * Sign the concatenation string with the device private key.
 *
 * @param {object} receipt  – receipt data object
 * @param {string} privateKeyPem  – PEM private key (ECC or RSA)
 * @param {Buffer|null} previousReceiptHash – raw SHA-256 buffer from previous receipt
 * @returns {{ hash: string, signature: string }}  – both base64-encoded
 */
function signReceipt(receipt, privateKeyPem, previousReceiptHash = null) {
  const prevHashB64 = previousReceiptHash
    ? previousReceiptHash.toString('base64')
    : null;

  const input  = buildReceiptHashInput(receipt, prevHashB64);
  const hashBuf = crypto.createHash('sha256').update(input, 'utf8').digest();

  const sign = crypto.createSign('SHA256');
  sign.update(input, 'utf8');
  const sigBuf = sign.sign(privateKeyPem);

  return {
    hash:      hashBuf.toString('base64'),
    signature: sigBuf.toString('base64'),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Fiscal Day Device Signature  (spec §13.3.1)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build the concatenated string for fiscal-day hash & device signature.
 *
 * Field order (spec §13.3.1):
 *   1 deviceID
 *   2 fiscalDayNo
 *   3 fiscalDayDate    (YYYY-MM-DD)
 *   4 fiscalDayCounters (sorted, in cents, UPPER CASE)
 *
 * Counter sort order:
 *   fiscalCounterType asc → fiscalCounterCurrency asc → fiscalCounterTaxID asc / fiscalCounterMoneyType asc
 *
 * Counter line format: type || currency || taxPercent-or-moneyType || value(cents)
 * Zero-value counters MUST NOT be included.
 */
function buildFiscalDayHashInput(deviceID, fiscalDayNo, fiscalDayOpened, fiscalDayCounters) {
  // Date only: YYYY-MM-DD
  const datePart = fiscalDayOpened.slice(0, 10);

  // Counter type enum order (spec §5.4.4)
  const typeOrder = {
    SALEBYTAX:            0,
    SALETAXBYTAX:         1,
    CREDITNOTEBYTAX:      2,
    CREDITNOTETAXBYTAX:   3,
    DEBITNOTEBYTAX:       4,
    DEBITNOTETAXBYTAX:    5,
    BALANCEBYMONEYTYPE: 6,  // BalanceByMoneyType
  };

  // MoneyType enum order (spec §5.4.5)
  const moneyOrder = {
    CASH:          0,
    CARD:          1,
    MOBILEWALLET:  2,
    COUPON:        3,
    CREDIT:        4,
    BANKTRANSFER:  5,
    OTHER:         6,
  };

  const nonZero = fiscalDayCounters.filter(c => Number(c.fiscalCounterValue) !== 0);

  nonZero.sort((a, b) => {
    const typeA = a.fiscalCounterType.toUpperCase();
    const typeB = b.fiscalCounterType.toUpperCase();
    const tA = typeOrder[typeA] ?? 99;
    const tB = typeOrder[typeB] ?? 99;
    if (tA !== tB) return tA - tB;

    const cA = (a.fiscalCounterCurrency || '').toUpperCase();
    const cB = (b.fiscalCounterCurrency || '').toUpperCase();
    if (cA !== cB) return cA.localeCompare(cB);

    // BalanceByMoneyType → sort by moneyType; others → sort by taxID
    if (typeA === 'BALANCEBYMONEYTYPE') {
      const mA = moneyOrder[(a.fiscalCounterMoneyType || '').toUpperCase()] ?? 99;
      const mB = moneyOrder[(b.fiscalCounterMoneyType || '').toUpperCase()] ?? 99;
      return mA - mB;
    }
    return (a.fiscalCounterTaxID || 0) - (b.fiscalCounterTaxID || 0);
  });

  const counterStr = nonZero.map(c => {
    const type    = c.fiscalCounterType.toUpperCase();
    const cur     = (c.fiscalCounterCurrency || '').toUpperCase();
    const isBalance = type === 'BALANCEBYMONEYTYPE';
    const thirdPart = isBalance
      ? (c.fiscalCounterMoneyType || '').toUpperCase()
      : formatTaxPercent(c.fiscalCounterTaxPercent);
    const val = toCents(c.fiscalCounterValue);
    return `${type}${cur}${thirdPart}${val}`;
  }).join('');

  return `${deviceID}${fiscalDayNo}${datePart}${counterStr}`;
}

/**
 * Sign the fiscal day report with the device private key.
 *
 * @returns {{ hash: string, signature: string }}  – both base64-encoded
 */
function signFiscalDay(deviceID, fiscalDayNo, fiscalDayOpened, fiscalDayCounters, privateKeyPem) {
  const input   = buildFiscalDayHashInput(deviceID, fiscalDayNo, fiscalDayOpened, fiscalDayCounters);
  const hashBuf = crypto.createHash('sha256').update(input, 'utf8').digest();

  const sign = crypto.createSign('SHA256');
  sign.update(input, 'utf8');
  const sigBuf = sign.sign(privateKeyPem);

  return {
    hash:      hashBuf.toString('base64'),
    signature: sigBuf.toString('base64'),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CSR Generation  (spec §4.2)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate an ECC (prime256v1) key pair and a CSR in PEM format.
 * The CSR Subject CN must follow: ZIMRA-<serialNo>-<zero-padded-10-digit-deviceId>
 *
 * Returns { privateKeyPem, csrPem }
 * IMPORTANT: store privateKeyPem securely — never transmit it.
 */
function generateEccKeyAndCSR(deviceSerialNo, deviceID) {
  const { execSync } = require('child_process');
  const fs           = require('fs');
  const os           = require('os');
  const path         = require('path');

  const cn      = `ZIMRA-${deviceSerialNo}-${String(deviceID).padStart(10, '0')}`;
  const subject = `/C=ZW/O=Zimbabwe Revenue Authority/ST=Zimbabwe/CN=${cn}`;

  // Generate P-256 key pair
  const { privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    privateKeyEncoding: { type: 'sec1', format: 'pem' },
  });

  // Write key to a temp file, generate CSR via openssl, then clean up
  const tmpDir  = fs.mkdtempSync(path.join(os.tmpdir(), 'zimra-'));
  const keyFile = path.join(tmpDir, 'device.key');
  const csrFile = path.join(tmpDir, 'device.csr');
  try {
    fs.writeFileSync(keyFile, privateKey, { mode: 0o600 });
    execSync(
      `openssl req -new -key "${keyFile}" -subj "${subject}" -out "${csrFile}"`,
      { stdio: 'pipe' }
    );
    const csrPem = fs.readFileSync(csrFile, 'utf8');
    return { privateKeyPem: privateKey, csrPem, cn };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// QR Code Data  (spec §11)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build the receiptQrData field (first 16 chars of MD5 hex of device signature).
 * @param {string} deviceSignatureBase64 – the receiptDeviceSignature.signature (base64)
 */
function buildQrData(deviceSignatureBase64) {
  const sigHex = Buffer.from(deviceSignatureBase64, 'base64').toString('hex');
  const md5Hex = crypto.createHash('md5').update(sigHex).digest('hex');
  return md5Hex.slice(0, 16).toUpperCase();
}

/**
 * Build the full QR code URL.
 * Format: {qrUrl}/{deviceID-10digit}{receiptDate-ddMMyyyy}{receiptGlobalNo-10digit}{qrData-16char}
 */
function buildQrUrl(qrUrl, deviceID, receiptDate, receiptGlobalNo, deviceSignatureBase64) {
  const base         = qrUrl.replace(/\/+$/, '') + '/';
  const devPart      = String(deviceID).padStart(10, '0');
  const date         = receiptDate.slice(0, 10);          // YYYY-MM-DD
  const [y, m, d]    = date.split('-');
  const datePart     = `${d}${m}${y}`;                    // ddMMyyyy
  const globalNoPart = String(receiptGlobalNo).padStart(10, '0');
  const qrDataPart   = buildQrData(deviceSignatureBase64);

  return `${base}${devPart}${datePart}${globalNoPart}${qrDataPart}`;
}

/**
 * Format the human-readable verification code from the QR URL data
 * (printed as groups of 4 chars separated by "-").
 */
function formatVerificationCode(qrData) {
  return qrData.match(/.{1,4}/g).join('-');
}

module.exports = {
  signReceipt,
  hashReceipt,
  signFiscalDay,
  generateEccKeyAndCSR,
  buildQrData,
  buildQrUrl,
  formatVerificationCode,
  // Exposed for testing
  buildReceiptHashInput,
  buildFiscalDayHashInput,
  formatTaxPercent,
  toCents,
};
