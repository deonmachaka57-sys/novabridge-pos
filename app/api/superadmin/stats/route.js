import { ok, err, withAuth } from '@/lib/api';
import { query } from '@/lib/db';

export const GET = withAuth(async () => {
  try {
    const [bizRes, userRes, deviceRes, receiptRes, recentRes] = await Promise.all([
      query(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_active) AS active FROM businesses`),
      query(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_active) AS active FROM users WHERE role != 'superadmin'`),
      query(`SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE is_active) AS active FROM devices`),
      query(`SELECT COUNT(*) AS total, COALESCE(SUM(receipt_total),0) AS volume FROM receipts`),
      query(`
        SELECT b.name AS business, COUNT(r.id) AS receipts, MAX(r.created_at) AS last_receipt
        FROM businesses b
        LEFT JOIN receipts r ON r.business_id = b.id
        GROUP BY b.id, b.name
        ORDER BY last_receipt DESC NULLS LAST
        LIMIT 5
      `),
    ]);
    return ok({
      businesses: bizRes.rows[0],
      users:      userRes.rows[0],
      devices:    deviceRes.rows[0],
      receipts:   receiptRes.rows[0],
      topBusinesses: recentRes.rows,
    });
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin']);
