import { ok, err, withAuth } from '@/lib/api';
import { query }             from '@/lib/db';

// GET — list all businesses with counts
export const GET = withAuth(async (request) => {
  try {
    const res = await query(`
      SELECT
        b.id, b.name, b.tin, b.created_at,
        COUNT(DISTINCT u.id) FILTER (WHERE u.is_active = true) AS user_count,
        COUNT(DISTINCT d.id)                                    AS device_count
      FROM businesses b
      LEFT JOIN users   u ON u.business_id = b.id
      LEFT JOIN devices d ON d.business_id = b.id
      GROUP BY b.id
      ORDER BY b.created_at DESC
    `);
    return ok(res.rows);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);

// POST — create a new business + first admin user
export const POST = withAuth(async (request) => {
  try {
    const {
      businessName, tin, vatNumber, email, phone,
      firstName, lastName, adminEmail, password,
    } = await request.json();

    if (!businessName || !tin || !firstName || !lastName || !adminEmail || !password)
      return err('Business name, TIN, admin name, email and password are required');

    const { hashPassword } = await import('@/lib/auth');
    const { transaction }  = await import('@/lib/db');
    const passwordHash     = await hashPassword(password);

    const result = await transaction(async (client) => {
      const biz = await client.query(
        `INSERT INTO businesses (name, tin, vat_number, email, phone)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, name, tin, created_at`,
        [
          businessName.trim(),
          tin.trim(),
          vatNumber?.trim() || null,
          email?.trim() || null,
          phone?.trim() || null,
        ]
      );
      const business = biz.rows[0];

      const usr = await client.query(
        `INSERT INTO users
           (business_id, first_name, last_name, email, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5, 'admin', true)
         RETURNING id, email, role, first_name, last_name`,
        [
          business.id,
          firstName.trim(),
          lastName.trim(),
          adminEmail.toLowerCase().trim(),
          passwordHash,
        ]
      );

      return { business, user: usr.rows[0] };
    });

    return ok(result, 201);
  } catch (e) {
    if (e.code === '23505') {
      if (e.detail?.includes('tin'))   return err('A business with that TIN already exists');
      if (e.detail?.includes('email')) return err('That email address is already in use');
      return err('A duplicate value already exists');
    }
    return err(e.message, 500);
  }
}, ['superadmin']);
