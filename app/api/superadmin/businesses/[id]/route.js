import { ok, err, withAuth } from '@/lib/api';
import { query } from '@/lib/db';

// PATCH — edit or toggle active status
export const PATCH = withAuth(async (request, { params }) => {
  try {
    const { id } = params;
    const body   = await request.json();
    const { name, tin, vatNumber, email, phone, isActive } = body;

    if (typeof isActive === 'boolean') {
      await query(`UPDATE businesses SET is_active = $1 WHERE id = $2`, [isActive, id]);
      if (!isActive) {
        // deactivate all users in this business too
        await query(`UPDATE users SET is_active = false WHERE business_id = $1`, [id]);
      }
      return ok({ message: isActive ? 'Business activated.' : 'Business deactivated.' });
    }

    if (!name || !tin) return err('Name and TIN required');

    const res = await query(
      `UPDATE businesses SET name=$1, tin=$2, vat_number=$3, email=$4, phone=$5
       WHERE id=$6 RETURNING id, name, tin, vat_number, email, phone, is_active`,
      [name.trim(), tin.trim(), vatNumber?.trim()||null, email?.trim()||null, phone?.trim()||null, id]
    );
    if (!res.rows[0]) return err('Business not found', 404);
    return ok(res.rows[0]);
  } catch (e) {
    if (e.code === '23505') return err('TIN already used by another business');
    return err(e.message, 500);
  }
}, ['superadmin']);

// GET — single business with full detail
export const GET = withAuth(async (request, { params }) => {
  try {
    const { id } = params;
    const [bizRes, usersRes, devicesRes] = await Promise.all([
      query(`SELECT * FROM businesses WHERE id = $1`, [id]),
      query(`SELECT id, first_name, last_name, email, role, is_active, last_login, created_at
             FROM users WHERE business_id = $1 ORDER BY created_at DESC`, [id]),
      query(`SELECT id, serial_no, model_name, operating_mode, is_active, registered_at, created_at
             FROM devices WHERE business_id = $1 ORDER BY created_at DESC`, [id]),
    ]);
    if (!bizRes.rows[0]) return err('Not found', 404);
    return ok({ business: bizRes.rows[0], users: usersRes.rows, devices: devicesRes.rows });
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);
