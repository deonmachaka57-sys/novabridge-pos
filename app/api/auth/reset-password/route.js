import { ok, err } from '@/lib/api';
import { query }   from '@/lib/db';

export async function POST(request) {
  try {
    const { token, password } = await request.json();
    if (!token || !password) return err('Token and new password required');
    if (password.length < 8)  return err('Password must be at least 8 characters');

    const res = await query(
      `SELECT id FROM users
       WHERE password_reset_token = $1
         AND password_reset_expires > NOW()
         AND is_active = true`,
      [token]
    );

    if (!res.rows[0]) return err('Invalid or expired reset link', 400);

    const { hashPassword } = await import('@/lib/auth');
    const newHash = await hashPassword(password);

    await query(
      `UPDATE users
       SET password_hash = $1,
           password_reset_token = NULL,
           password_reset_expires = NULL
       WHERE id = $2`,
      [newHash, res.rows[0].id]
    );

    return ok({ message: 'Password updated successfully.' });
  } catch (e) {
    console.error('[reset-password]', e);
    return err('Server error', 500);
  }
}
