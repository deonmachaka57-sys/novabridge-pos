'use strict';
/**
 * lib/fiscal/qr.js
 *
 * Generates the ZIMRA fiscal receipt QR code image.
 *
 * Per FDMS spec v7.2:
 *  - getConfig returns qrUrl (stored on device as qr_url)
 *  - The QR encodes the verification URL:
 *      {qrUrl}/{deviceID-10digit}{receiptDate-ddMMyyyy}{receiptGlobalNo-10digit}{qrData-16char}
 *  - qrData is the first 16 hex chars of MD5(device signature), and the
 *    printed verification code is qrData formatted as XXXX-XXXX-XXXX-XXXX
 *  - QR image is stored as a base64 PNG data URL on the receipt row
 *
 * The URL and verification code themselves come from ./signatures so they
 * always match what ZIMRA computes.
 */

const QRCode = require('qrcode');
const { buildQrUrl, buildQrData, formatVerificationCode } = require('./signatures');

const DEFAULT_QR_URL = 'https://invoice.zimra.co.zw';

/**
 * Render any string as a base64 PNG data URL.
 *
 * @param {string} content - text to encode (normally the ZIMRA verification URL)
 * @returns {Promise<string>} e.g. "data:image/png;base64,..."
 */
function generateQRDataUrl(content) {
  return QRCode.toDataURL(content, {
    errorCorrectionLevel: 'M',
    type: 'image/png',
    margin: 1,
    width: 200,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
  });
}

/**
 * Format a receipt date as YYYY-MM-DD for buildQrUrl.
 * Accepts the local ISO string used at submit time, or a Date read back from the DB.
 */
function toReceiptDateString(receiptDate) {
  if (typeof receiptDate === 'string') return receiptDate;
  return new Date(receiptDate).toISOString();
}

/**
 * Full pipeline for an existing receipt row: rebuild the ZIMRA verification
 * URL + code from the stored device signature, and render the QR image.
 *
 * @param {object} receipt - receipt row from DB (needs device_signature, receipt_date, receipt_global_no)
 * @param {object} opts
 * @param {string} opts.qrUrl         - from device.qr_url
 * @param {number} opts.zimraDeviceId - from device.zimra_device_id
 * @returns {Promise<{verificationUrl: string, verificationCode: string, qrDataUrl: string}>}
 */
async function buildReceiptQR(receipt, { qrUrl, zimraDeviceId }) {
  const sig = typeof receipt.device_signature === 'string'
    ? JSON.parse(receipt.device_signature)
    : receipt.device_signature;
  if (!sig?.signature) throw new Error('Receipt has no device signature');

  const verificationUrl = buildQrUrl(
    qrUrl || DEFAULT_QR_URL, zimraDeviceId,
    toReceiptDateString(receipt.receipt_date), receipt.receipt_global_no, sig.signature
  );
  const verificationCode = formatVerificationCode(buildQrData(sig.signature));
  const qrDataUrl = await generateQRDataUrl(verificationUrl);
  return { verificationUrl, verificationCode, qrDataUrl };
}

module.exports = { generateQRDataUrl, buildReceiptQR, DEFAULT_QR_URL };
