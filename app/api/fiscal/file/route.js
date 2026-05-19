import { ok, err, withAuth } from '@/lib/api';
import { query }             from '@/lib/db';

export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { deviceId, fileObject } = await request.json();
    if (!deviceId)   return err('deviceId required');
    if (!fileObject) return err('fileObject required');

    // Validate file size
    const fileJson = JSON.stringify(fileObject);
    if (fileJson.length > 3 * 1024 * 1024) return err('File too large — max 3MB');

    // Validate structure
    if (!fileObject.header) return err('Invalid file — missing header');

    // Save file submission record
    const operationID = `FILE-${Date.now()}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;

    await query(`
      INSERT INTO fiscal_days (device_id, fiscal_day_no, status, opened_at)
      VALUES ($1, $2, 'FiscalDayClosed', $3)
      ON CONFLICT (device_id, fiscal_day_no) DO NOTHING
    `, [deviceId, fileObject.header.fiscalDayNo, fileObject.header.fiscalDayOpened]);

    return ok({ operationID, status: 'FileProcessingInProgress', message: 'File submitted successfully' });
  } catch (e) {
    console.error('[fiscal/file]', e);
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager']);
