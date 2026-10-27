/**
 * POST /api/devices/register
 *
 * Registers an existing device record with ZIMRA FDMS:
 *   1. Generates a fresh P-256 key pair + CSR (via openssl)
 *   2. Calls FDMS RegisterDevice — sends CSR + activationKey, receives signed certificate
 *   3. Stores privateKeyPem + certificatePem + cert_valid_till in the devices table
 *
 * Body: { deviceId }  (internal DB UUID)
 * Returns: { registered: true, certValidTill }
 */

import { ok, err, withAuth } from '@/lib/api';
import { query }             from '@/lib/db';

// RegisterDevice is the only FDMS call that does NOT require a client cert —
// it uses a plain HTTPS POST with the activationKey in the body.
const https = require('https');

function fdmsRegisterRequest(zimraDeviceId, body) {
  const baseUrl  = process.env.FDMS_BASE_URL || 'https://fdmsapitest.zimra.co.zw';
  const url      = new URL(`/Device/v1/${zimraDeviceId}/RegisterDevice`, baseUrl);
  const payload  = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type':   'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'Accept':         'application/json',
      },
      ca:      process.env.FDMS_CA_PEM || undefined,
      timeout: 30000,
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; });
      res.on('end', () => {
        let data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const detail = data?.title || data?.detail || '';
          return reject(Object.assign(
            new Error(`FDMS RegisterDevice ${res.statusCode}${detail ? ` — ${detail}` : ''}`),
            { status: res.statusCode, fdmsError: data }
          ));
        }
        resolve(data);
      });
    });
    req.on('timeout', () => req.destroy(new Error('FDMS RegisterDevice timed out')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { deviceId } = await request.json();
    if (!deviceId) return err('deviceId required');

    // Load device record
    const devRes = await query(
      'SELECT * FROM devices WHERE id = $1 AND business_id = $2',
      [deviceId, user.businessId]
    );
    const device = devRes.rows[0];
    if (!device) return err('Device not found', 404);
    if (device.certificate_pem) return err('Device is already registered — it already has a certificate');

    // Generate fresh key pair + CSR
    const { generateEccKeyAndCSR } = require('@/lib/fiscal/signatures');
    const { privateKeyPem, csrPem, cn } = generateEccKeyAndCSR(
      device.serial_no,
      device.zimra_device_id
    );

    // FDMS expects the CSR as base64-encoded DER
    // Strip PEM headers and re-encode as raw base64
    const csrBase64 = csrPem
      .replace(/-----BEGIN CERTIFICATE REQUEST-----/g, '')
      .replace(/-----END CERTIFICATE REQUEST-----/g, '')
      .replace(/\s+/g, '');

    // Call ZIMRA RegisterDevice
    const fdmsResp = await fdmsRegisterRequest(device.zimra_device_id, {
      activationKey: device.activation_key,
      csr:           csrBase64,
    });

    // FDMS returns: { certificate, certificateValidTill }
    const certBase64   = fdmsResp?.certificate;
    const certValidTill = fdmsResp?.certificateValidTill
      ? new Date(fdmsResp.certificateValidTill).toISOString().slice(0, 10)
      : null;

    if (!certBase64) {
      return err('FDMS did not return a certificate — check activationKey and device ID');
    }

    // Convert DER base64 → PEM
    const certPem = [
      '-----BEGIN CERTIFICATE-----',
      ...certBase64.match(/.{1,64}/g),
      '-----END CERTIFICATE-----',
      '',
    ].join('\n');

    // Persist key + certificate
    await query(`
      UPDATE devices
      SET private_key_pem  = $1,
          certificate_pem  = $2,
          cert_valid_till  = $3,
          registered_at    = NOW(),
          is_active        = true
      WHERE id = $4
    `, [privateKeyPem, certPem, certValidTill, deviceId]);

    // Pull config (qrUrl, applicableTaxes, etc.) from ZIMRA immediately.
    // Non-fatal — registration already succeeded if this fails.
    let configWarning = null;
    try {
      const { syncDeviceConfig } = require('@/lib/fiscal');
      await syncDeviceConfig(deviceId);
    } catch (cfgErr) {
      console.warn('[devices/register] GetConfig after registration failed:', cfgErr.message);
      configWarning = 'Registered successfully but GetConfig failed — run "Sync Config" from the Devices page to retry.';
    }

    return ok({ registered: true, certValidTill, cn, ...(configWarning ? { warning: configWarning } : {}) });
  } catch (e) {
    console.error('[devices/register]', e);
    return err(e.message, e.status || 500);
  }
}, ['superadmin', 'admin']);
