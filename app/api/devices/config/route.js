/**
 * POST /api/devices/config
 *
 * Manually triggers a GetConfig sync for a registered device.
 * Stores qrUrl, applicableTaxes, fiscalDayMaxHrs, receiptPrintForm in the
 * devices table so the rest of the app doesn't need hardcoded fallbacks.
 *
 * Body: { deviceId }
 * Returns: { synced: true, config }
 */

import { ok, err, withAuth } from '@/lib/api';

export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { deviceId } = await request.json();
    if (!deviceId) return err('deviceId required');

    // Verify the device belongs to this business before syncing
    const { query } = require('@/lib/db');
    const devRes = await query(
      'SELECT id, zimra_device_id, certificate_pem FROM devices WHERE id = $1 AND business_id = $2',
      [deviceId, user.businessId]
    );
    const device = devRes.rows[0];
    if (!device) return err('Device not found', 404);
    if (!device.certificate_pem) {
      return err('Device is not registered with ZIMRA yet — register it first before syncing config');
    }

    const { syncDeviceConfig } = require('@/lib/fiscal');
    const config = await syncDeviceConfig(deviceId);

    return ok({ synced: true, config });
  } catch (e) {
    console.error('[devices/config]', e);
    return err(e.message, e.status || 500);
  }
}, ['superadmin', 'admin']);
