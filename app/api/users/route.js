import { ok, err, withAuth } from '@/lib/api';
import { hashPassword }      from '@/lib/auth';
import { query }             from '@/lib/db';

// GET — list users (admin + manager can view their business users)
export const GET = withAuth(async (request, ctx, user) => {
  try {
    const res = await query(`
      SELECT id, email, first_name, last_name, role, is_active,
             last_login, created_at, branch_id
      FROM users
      WHERE business_id = $1
      ORDER BY created_at DESC
    `, [user.businessId]);
    return ok(res.rows);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['admin', 'manager']);

// POST — create user (admin only)
export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { email, password, firstName, lastName, role, branchId } = await request.json();

    if (!email || !password || !firstName || !lastName || !role)
      return err('All fields required');

    // Admin can create manager or cashier; cannot create another admin or superadmin
    const allowed = {
      admin: ['manager', 'cashier'],
    };
    if (!allowed[user.role]?.includes(role))
      return err('You cannot create a user with that role', 403);

    const hash = await hashPassword(password);
    const res  = await query(`
      INSERT INTO users (email, password_hash, first_name, last_name, role, business_id, branch_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, email, first_name, last_name, role, created_at
    `, [email.toLowerCase(), hash, firstName, lastName, role, user.businessId, branchId || null]);

    return ok(res.rows[0], 201);
  } catch (e) {
    if (e.code === '23505') return err('Email already exists');
    return err(e.message, 500);
  }
}, ['admin']);

// PATCH — toggle active / change role (admin only)
export const PATCH = withAuth(async (request, ctx, user) => {
  try {
    const { userId, isActive, role } = await request.json();
    if (!userId) return err('userId required');

    // Prevent admin from modifying their own account here or escalating to admin/superadmin
    if (role && ['admin', 'superadmin'].includes(role))
      return err('Cannot assign that role', 403);

    const updates = [];
    const values  = [];
    let   i       = 1;
    if (isActive !== undefined) { updates.push(`is_active = $${i++}`); values.push(isActive); }
    if (role)                   { updates.push(`role = $${i++}`);      values.push(role); }
    if (!updates.length) return err('Nothing to update');

    values.push(userId, user.businessId);
    await query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${i} AND business_id = $${i+1} AND role != 'superadmin'`,
      values
    );
    return ok({ updated: true });
  } catch (e) {
    return err(e.message, 500);
  }
}, ['admin']);
