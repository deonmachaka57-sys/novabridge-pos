import { ok, err, withAuth } from '@/lib/api';
import { query } from '@/lib/db';

export const GET = withAuth(async () => {
  try {
    const res = await query(`
      SELECT u.id, u.first_name, u.last_name, u.email, u.role,
             u.is_active, u.last_login, u.created_at,
             b.name AS business_name, b.id AS business_id
      FROM users u
      LEFT JOIN businesses b ON u.business_id = b.id
      WHERE u.role != 'superadmin'
      ORDER BY u.created_at DESC
    `);
    return ok(res.rows);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);
