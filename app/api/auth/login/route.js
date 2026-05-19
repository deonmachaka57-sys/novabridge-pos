import { query }                       from '@/lib/db';
import { signToken, comparePassword }  from '@/lib/auth';
import { ok, err }                     from '@/lib/api';

export async function POST(request) {
  try {
    const { email, password } = await request.json();
    if (!email || !password) return err('Email and password required');

    const res  = await query(
      `SELECT u.*, b.name AS business_name
       FROM users u
       LEFT JOIN businesses b ON u.business_id = b.id
       WHERE u.email = $1 AND u.is_active = true`,
      [email.toLowerCase().trim()]
    );
    const user = res.rows[0];
    if (!user) return err('Invalid credentials', 401);

    const valid = await comparePassword(password, user.password_hash);
    if (!valid) return err('Invalid credentials', 401);

    await query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]);

    const token = signToken({
      id:          user.id,
      email:       user.email,
      role:        user.role,
      businessId:  user.business_id,
      branchId:    user.branch_id,
      firstName:   user.first_name,
      lastName:    user.last_name,
      businessName: user.business_name,
    });

    return ok({
      token,
      user: {
        id:           user.id,
        email:        user.email,
        role:         user.role,
        firstName:    user.first_name,
        lastName:     user.last_name,
        businessId:   user.business_id,
        branchId:     user.branch_id,
        businessName: user.business_name,
      },
    });
  } catch (e) {
    console.error('[auth/login]', e);
    return err('Server error', 500);
  }
}
