/**
 * ZIMRA FDMS HTTP client — mutual TLS.
 *
 * Every device-authenticated FDMS endpoint requires the client to present the
 * device certificate issued at registration, plus the private key it was
 * generated with (spec §4). Uses Node's built-in `https` so no extra deps.
 *
 * Env:
 *   FDMS_BASE_URL  – e.g. https://fdmsapitest.zimra.co.zw (test) or the production host
 *   FDMS_CA_PEM    – optional CA bundle for verifying ZIMRA's server certificate
 */

'use strict';

const https = require('https');

const DEFAULT_BASE_URL = 'https://fdmsapitest.zimra.co.zw';
const TIMEOUT_MS = 30000;

// Reuse one agent per device certificate so TLS sessions are kept alive
const agentCache = new Map();

function createFdmsAgent(device) {
  if (!device.certificate_pem) throw new Error('Device has no certificate — complete device registration first');
  if (!device.private_key_pem) throw new Error('Device has no private key — complete device registration first');

  const cacheKey = `${device.id}:${device.certificate_pem.length}:${device.certificate_pem.slice(-64)}`;
  if (agentCache.has(cacheKey)) return agentCache.get(cacheKey);

  const agent = new https.Agent({
    cert: device.certificate_pem,
    key:  device.private_key_pem,
    ca:   process.env.FDMS_CA_PEM || undefined,
    keepAlive: true,
  });
  agentCache.set(cacheKey, agent);
  return agent;
}

/**
 * Send a request to FDMS with the device's client certificate.
 *
 * @param {object} device  – row from the devices table
 * @param {string} method  – 'GET' | 'POST'
 * @param {string} path    – e.g. `/Device/v1/${device.zimra_device_id}/GetConfig`
 * @param {object} [body]  – JSON body for POST requests
 * @returns {Promise<object>} parsed JSON response
 * @throws Error with `.status` and `.fdmsError` on non-2xx responses
 */
function fdmsRequest(device, method, path, body) {
  const url     = new URL(path, process.env.FDMS_BASE_URL || DEFAULT_BASE_URL);
  const payload = body ? JSON.stringify(body) : null;

  const headers = {
    'Accept':               'application/json',
    'DeviceModelName':      device.model_name,
    'DeviceModelVersionNo': device.model_version,
  };
  if (payload) {
    headers['Content-Type']   = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  }

  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method,
      headers,
      agent:   createFdmsAgent(device),
      timeout: TIMEOUT_MS,
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          const detail = data?.title || data?.detail || '';
          return reject(Object.assign(
            new Error(`FDMS ${res.statusCode}${detail ? ` — ${detail}` : ''}`),
            { status: res.statusCode, fdmsError: data }
          ));
        }
        resolve(data);
      });
    });

    req.on('timeout', () => req.destroy(new Error(`FDMS request timed out after ${TIMEOUT_MS}ms`)));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

module.exports = {
  fdmsRequest,
  createFdmsAgent,
};
