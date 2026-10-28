import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import { query } from '@/lib/db';
import { buildReceiptQR, generateQRDataUrl } from '@/lib/fiscal/qr';

export async function GET(request, { params }) {
  let user;
  try {
    user = getAuth(request);
  } catch {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = params;

    // Fetch receipt + device qr_url in one query
    const res = await query(`
      SELECT r.*, d.qr_url, d.zimra_device_id
      FROM receipts r
      JOIN devices d ON d.id = r.device_id
      WHERE r.id = $1 AND r.business_id = $2
    `, [id, user.businessId]);

    if (!res.rows.length) {
      return NextResponse.json({ ok: false, error: 'Receipt not found' }, { status: 404 });
    }

    const receipt = res.rows[0];

    // Return existing QR image if available
    if (receipt.qr_code?.startsWith('data:') && receipt.verification_code) {
      return NextResponse.json({
        ok: true,
        verificationCode: receipt.verification_code,
        qrCode: receipt.qr_code,
      });
    }

    // Older receipts store the ZIMRA verification URL itself — render it.
    // Otherwise rebuild the URL from the stored device signature.
    let verificationCode, qrDataUrl;
    if (receipt.qr_code?.startsWith('http') && receipt.verification_code) {
      verificationCode = receipt.verification_code;
      qrDataUrl = await generateQRDataUrl(receipt.qr_code);
    } else {
      ({ verificationCode, qrDataUrl } = await buildReceiptQR(receipt, {
        qrUrl: receipt.qr_url,
        zimraDeviceId: receipt.zimra_device_id,
      }));
    }

    // Persist it
    await query(`
      UPDATE receipts
      SET verification_code = $1, qr_code = $2
      WHERE id = $3 AND business_id = $4
    `, [verificationCode, qrDataUrl, id, user.businessId]);

    return NextResponse.json({
      ok: true,
      verificationCode,
      qrCode: qrDataUrl,
    });
  } catch (err) {
    console.error('[receipt QR]', err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
