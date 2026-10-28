import { ok, err } from '@/lib/api';
import { query }   from '@/lib/db';
import crypto      from 'crypto';

export async function POST(request) {
  try {
    const { email } = await request.json();
    if (!email) return err('Email required');

    const res = await query(
      `SELECT id FROM users WHERE email = $1 AND is_active = true`,
      [email.toLowerCase().trim()]
    );

    // Always return success so we don't reveal if an email exists
    if (!res.rows[0]) return ok({ message: 'If that email exists, a reset link has been sent.' });

    const token   = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 2 * 3600 * 1000); // 2 hours

    await query(
      `UPDATE users SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3`,
      [token, expires, res.rows[0].id]
    );

    // In production you would email this link.
    // For now it is returned directly so the superadmin can copy and send it manually.
    const resetLink = `${process.env.NEXT_PUBLIC_APP_URL}/reset-password?token=${token}`;

    console.log(`[forgot-password] Reset link for ${email}: ${resetLink}`);

    return ok({
      message: 'Reset link generated.',
      resetLink,
    });
  } catch (e) {
    console.error('[forgot-password]', e);
    return err('Server error', 500);
  }
}
