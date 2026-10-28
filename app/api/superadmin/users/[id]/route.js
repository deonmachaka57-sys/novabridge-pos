import { ok, err, withAuth } from '@/lib/api';
import { query } from '@/lib/db';
import crypto from 'crypto';

export const PATCH = withAuth(async (request, { params }) => {
  try {
    const { id }     = params;
    const body       = await request.json();
    const { action } = body;

    if (action === 'toggle') {
      const cur = await query(`SELECT is_active FROM users WHERE id=$1 AND role!='superadmin'`, [id]);
      if (!cur.rows[0]) return err('User not found', 404);
      const next = !cur.rows[0].is_active;
      await query(`UPDATE users SET is_active=$1 WHERE id=$2`, [next, id]);
      return ok({ message: next ? 'User activated.' : 'User deactivated.' });
    }

    if (action === 'reset-password') {
      const token   = crypto.randomBytes(32).toString('hex');
      const expires = new Date(Date.now() + 2 * 3600 * 1000);
      const res = await query(
        `UPDATE users SET password_reset_token=$1, password_reset_expires=$2
         WHERE id=$3 AND role!='superadmin' RETURNING email`,
        [token, expires, id]
      );
      if (!res.rows[0]) return err('User not found', 404);
      const resetLink = `${process.env.NEXT_PUBLIC_APP_URL}/reset-password?token=${token}`;
      return ok({ resetLink, email: res.rows[0].email });
    }

    return err('Unknown action');
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);
