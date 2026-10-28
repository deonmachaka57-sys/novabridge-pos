'use client';

/**
 * ReceiptQR
 *
 * Renders the ZIMRA fiscal receipt QR block as shown in FDMS spec v7.2.
 * For Receipt48 (thermal): shows at the bottom of the receipt.
 * For InvoiceA4: shows in the top-right header area.
 *
 * Props:
 *   qrCode           - base64 data URL (from receipt.qr_code)
 *   verificationCode - formatted string e.g. "4C8B-E276-6333-0417"
 *   qrUrl            - base verification URL (from device.qr_url, default https://invoice.zimra.co.zw)
 *   size             - 'sm' (thermal) | 'md' (A4) — controls image size
 */
export default function ReceiptQR({
  qrCode,
  verificationCode,
  qrUrl = 'https://invoice.zimra.co.zw',
  size = 'md',
}) {
  if (!qrCode && !verificationCode) return null;

  const imgSize = size === 'sm' ? 'w-24 h-24' : 'w-32 h-32';
  const baseUrl = qrUrl?.endsWith('/') ? qrUrl.slice(0, -1) : qrUrl;
  // Only data URLs are images; older rows may still hold the plain verification URL
  const qrImage = qrCode?.startsWith('data:') ? qrCode : null;

  return (
    <div className="flex flex-col items-center gap-1 text-center">
      {qrImage && (
        <img
          src={qrImage}
          alt="ZIMRA Fiscal Receipt QR Code"
          className={`${imgSize} object-contain`}
        />
      )}
      {verificationCode && (
        <p className="text-xs font-mono tracking-wider text-gray-700">
          Verification code: <span className="font-bold">{verificationCode}</span>
        </p>
      )}
      <p className="text-xs text-gray-500">
        You can verify this receipt manually at{' '}
        <a
          href={baseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 underline"
        >
          {baseUrl}
        </a>
      </p>
    </div>
  );
}
