import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import { query } from '@/lib/db';

async function getCurrencyStats(businessId, currency, days) {
  const trendRes = await query(`
    SELECT
      DATE(receipt_date) AS day,
      SUM(CASE WHEN receipt_type = 'FiscalInvoice' THEN receipt_total ELSE 0 END) AS sales,
      COUNT(CASE WHEN receipt_type = 'FiscalInvoice' THEN 1 END) AS invoice_count
    FROM receipts
    WHERE receipt_date >= NOW() - INTERVAL '${days} days'
      AND receipt_currency = $1
      AND business_id = $2
    GROUP BY DATE(receipt_date)
    ORDER BY day ASC
  `, [currency, businessId]);

  const vatRes = await query(`
    SELECT COALESCE(SUM(
      (SELECT COALESCE(SUM((elem->>'taxAmount')::numeric), 0)
       FROM jsonb_array_elements(receipt_taxes::jsonb) AS elem)
    ), 0) AS total_vat
    FROM receipts
    WHERE DATE(receipt_date) = CURRENT_DATE
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
      AND business_id = $2
      AND receipt_taxes IS NOT NULL
      AND receipt_taxes != 'null'
  `, [currency, businessId]);

  const avgRes = await query(`
    SELECT COALESCE(AVG(receipt_total), 0) AS avg_ticket
    FROM receipts
    WHERE DATE(receipt_date) = CURRENT_DATE
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
      AND business_id = $2
  `, [currency, businessId]);

  const monthRes = await query(`
    SELECT COALESCE(SUM(receipt_total), 0) AS month_total
    FROM receipts
    WHERE DATE_TRUNC('month', receipt_date) = DATE_TRUNC('month', CURRENT_DATE)
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
      AND business_id = $2
  `, [currency, businessId]);

  return {
    trend:         trendRes.rows,
    totalVatToday: parseFloat(vatRes.rows[0]?.total_vat    || 0),
    avgTicket:     parseFloat(avgRes.rows[0]?.avg_ticket   || 0),
    monthTotal:    parseFloat(monthRes.rows[0]?.month_total || 0),
  };
}

export async function GET(request) {
  try {
    const user = getAuth(request);

    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get('days') || '7');

    const [usd, zwg] = await Promise.all([
      getCurrencyStats(user.businessId, 'USD', days),
      getCurrencyStats(user.businessId, 'ZWG', days),
    ]);

    return NextResponse.json({
      ok: true,
      data: { USD: usd, ZWG: zwg },
    });
  } catch (err) {
    if (err.message?.includes('Unauthorized') || err.message?.includes('token') || err.message?.includes('jwt')) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    console.error('[fiscal/stats]', err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}