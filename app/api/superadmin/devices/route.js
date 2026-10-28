import { ok, err, withAuth } from '@/lib/api';
import { query } from '@/lib/db';

export const GET = withAuth(async () => {
  try {
    const res = await query(`
      SELECT d.id, d.device_id, d.name, d.serial_number,
             d.is_active, d.created_at, d.last_seen,
             b.name AS business_name, b.id AS business_id
      FROM devices d
      LEFT JOIN businesses b ON d.business_id = b.id
      ORDER BY d.created_at DESC
    `);
    return ok(res.rows);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);
