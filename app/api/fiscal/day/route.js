import { ok, err, withAuth }              from '@/lib/api';
import { openFiscalDay, closeFiscalDay, syncFiscalDayStatus } from '@/lib/fiscal';
import { query }                          from '@/lib/db';

// GET — current fiscal day status
export const GET = withAuth(async (request, ctx, user) => {
  try {
    const deviceId = request.nextUrl.searchParams.get('deviceId');
    if (!deviceId) return err('deviceId required');

    const res = await query(`
      SELECT fd.*, 
        COUNT(r.id) AS receipt_count,
        SUM(r.receipt_total) FILTER(WHERE r.receipt_type='FiscalInvoice') AS total_sales
      FROM fiscal_days fd
      LEFT JOIN receipts r ON r.fiscal_day_id = fd.id
      WHERE fd.device_id = $1
      GROUP BY fd.id
      ORDER BY fd.fiscal_day_no DESC LIMIT 1
    `, [deviceId]);

    return ok(res.rows[0] || null);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager','cashier']);

// POST — open or close fiscal day
export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { action, deviceId } = await request.json();
    if (!deviceId) return err('deviceId required');

    let result;
    if (action === 'open') {
      result = await openFiscalDay(deviceId, user.id);
    } else if (action === 'close') {
      result = await closeFiscalDay(deviceId, user.id);
    } else if (action === 'sync') {
      result = await syncFiscalDayStatus(deviceId);
    } else {
      return err('Invalid action — use open, close, or sync');
    }

    return ok(result);
  } catch (e) {
    console.error('[fiscal/day]', e);
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager']);
