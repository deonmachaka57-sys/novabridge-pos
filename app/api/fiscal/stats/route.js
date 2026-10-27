import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { query } from '@/lib/db';

// Return per-currency stats for USD and ZWG so the dashboard can show
// separate subsections for each currency.
async function getCurrencyStats(currency, days) {
  // 7-day daily sales trend filtered by currency
  const trendRes = await query(`
    SELECT
      DATE(receipt_date) AS day,
      SUM(CASE WHEN receipt_type = 'FiscalInvoice' THEN receipt_total ELSE 0 END) AS sales,
      COUNT(CASE WHEN receipt_type = 'FiscalInvoice' THEN 1 END) AS invoice_count
    FROM receipts
    WHERE receipt_date >= NOW() - INTERVAL '${days} days'
      AND receipt_currency = $1
    GROUP BY DATE(receipt_date)
    ORDER BY day ASC
  `, [currency]);

  // Total VAT today for this currency
  const vatRes = await query(`
    SELECT COALESCE(SUM(
      (SELECT COALESCE(SUM((elem->>'taxAmount')::numeric), 0)
       FROM jsonb_array_elements(receipt_taxes::jsonb) AS elem)
    ), 0) AS total_vat
    FROM receipts
    WHERE DATE(receipt_date) = CURRENT_DATE
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
      AND receipt_taxes IS NOT NULL
      AND receipt_taxes != 'null'
  `, [currency]);

  // Average ticket value today for this currency
  const avgRes = await query(`
    SELECT COALESCE(AVG(receipt_total), 0) AS avg_ticket
    FROM receipts
    WHERE DATE(receipt_date) = CURRENT_DATE
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
  `, [currency]);

  // Monthly sales total for this currency
  const monthRes = await query(`
    SELECT COALESCE(SUM(receipt_total), 0) AS month_total
    FROM receipts
    WHERE DATE_TRUNC('month', receipt_date) = DATE_TRUNC('month', CURRENT_DATE)
      AND receipt_type = 'FiscalInvoice'
      AND receipt_currency = $1
  `, [currency]);

  return {
    trend:         trendRes.rows,
    totalVatToday: parseFloat(vatRes.rows[0]?.total_vat   || 0),
    avgTicket:     parseFloat(avgRes.rows[0]?.avg_ticket  || 0),
    monthTotal:    parseFloat(monthRes.rows[0]?.month_total || 0),
  };
}

export async function GET(request) {
  const authErr = await requireAuth(request);
  if (authErr) return authErr;

  const { searchParams } = new URL(request.url);
  const days = parseInt(searchParams.get('days') || '7');

  try {
    // Fetch USD and ZWG stats in parallel
    const [usd, zwg] = await Promise.all([
      getCurrencyStats('USD', days),
      getCurrencyStats('ZWG', days),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        USD: usd,
        ZWG: zwg,
      },
    });
  } catch (err) {
    console.error('Stats error:', err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
