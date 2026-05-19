import { ok, err, withAuth } from '@/lib/api';
import { submitReceipt }     from '@/lib/fiscal';
import { query }             from '@/lib/db';

// POST — submit a receipt
export const POST = withAuth(async (request, ctx, user) => {
  try {
    const body = await request.json();
    const { deviceId, receipt } = body;

    if (!deviceId) return err('deviceId required');
    if (!receipt)  return err('receipt required');

    const result = await submitReceipt(deviceId, receipt, user.id);
    return ok(result);
  } catch (e) {
    console.error('[fiscal/receipt]', e);
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager','cashier']);

// GET — receipt history
export const GET = withAuth(async (request, ctx, user) => {
  try {
    const params   = request.nextUrl.searchParams;
    const deviceId = params.get('deviceId');
    const page     = parseInt(params.get('page') || '1');
    const limit    = parseInt(params.get('limit') || '20');
    const offset   = (page - 1) * limit;
    const search   = params.get('search') || '';

    const whereClauses = ['r.business_id = $1'];
    const values       = [user.businessId];
    let   paramIdx     = 2;

    if (deviceId) {
      whereClauses.push(`r.device_id = $${paramIdx++}`);
      values.push(deviceId);
    }
    if (search) {
      whereClauses.push(`(r.invoice_no ILIKE $${paramIdx} OR r.receipt_type ILIKE $${paramIdx})`);
      values.push(`%${search}%`);
      paramIdx++;
    }

    const where = whereClauses.join(' AND ');
    values.push(limit, offset);

    const res = await query(`
      SELECT r.*, u.first_name || ' ' || u.last_name AS created_by_name
      FROM receipts r
      LEFT JOIN users u ON r.created_by = u.id
      WHERE ${where}
      ORDER BY r.receipt_date DESC
      LIMIT $${paramIdx} OFFSET $${paramIdx + 1}
    `, values);

    const countRes = await query(
      `SELECT COUNT(*) FROM receipts r WHERE ${where}`,
      values.slice(0, -2)
    );

    return ok({
      receipts:   res.rows,
      total:      parseInt(countRes.rows[0].count),
      page,
      totalPages: Math.ceil(parseInt(countRes.rows[0].count) / limit),
    });
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager','cashier']);
