import { ok, err, withAuth } from '@/lib/api';
import { resubmitReceipt }   from '@/lib/fiscal';

export const POST = withAuth(async (request, _ctx, user) => {
  try {
    const { receiptId } = await request.json();
    if (!receiptId) return err('receiptId required', 400);
    const result = await resubmitReceipt(receiptId, user.businessId);
    return ok(result);
  } catch (e) {
    console.error('[fiscal/receipt/resubmit]', e);
    return err(e.message, 500);
  }
}, ['superadmin', 'admin', 'manager']);
