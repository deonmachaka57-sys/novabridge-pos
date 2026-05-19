import { ok, err, withAuth } from '@/lib/api';
import { query }             from '@/lib/db';

export const GET = withAuth(async (request, ctx, user) => {
  try {
    if (!user.businessId) return ok(null);
    const res = await query('SELECT * FROM businesses WHERE id = $1', [user.businessId]);
    return ok(res.rows[0] || null);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager','cashier']);
