import { ok, err } from '@/lib/api';
import { query }   from '@/lib/db';

export async function POST(request) {
  try {
    const { getAuth, hashPassword, comparePassword } = await import('@/lib/auth');
    const user = getAuth(request);

    const { currentPassword, newPassword } = await request.json();
    if (!currentPassword || !newPassword) return err('Both fields are required');
    if (newPassword.length < 8) return err('New password must be at least 8 characters');
    if (currentPassword === newPassword) return err('New password must differ from current password');

    const res = await query(`SELECT id, password_hash FROM users WHERE id = $1`, [user.id]);
    if (!res.rows[0]) return err('User not found', 404);

    const valid = await comparePassword(currentPassword, res.rows[0].password_hash);
    if (!valid) return err('Current password is incorrect');

    const newHash = await hashPassword(newPassword);
    await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [newHash, user.id]);

    return ok({ message: 'Password changed successfully.' });
  } catch (e) {
    if (e.message?.includes('Unauthorized') || e.message?.includes('token') || e.message?.includes('jwt')) {
      return err('Unauthorized', 401);
    }
    console.error('[change-password]', e);
    return err('Server error', 500);
  }
}
