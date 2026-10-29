'use client';

/**
 * ReceiptQR
 *
 * Renders the ZIMRA fiscal receipt QR block as shown in FDMS spec v7.2.
 * For Receipt48 (thermal): shows at the bottom of the receipt.
 * For InvoiceA4: shows in the top-right header area.
 *
 * Props:
 *   qrCode           - the QR content: plain verification URL stored in DB
 *   verificationCode - formatted string e.g. "4C8B-E276-6333-0417"
 *   qrUrl            - base verification URL (from device.qr_url)
 *   size             - 'sm' (thermal) | 'md' (A4)
 */

import { useEffect, useRef } from 'react';

export default function ReceiptQR({
  qrCode,
  verificationCode,
  qrUrl = 'https://invoice.zimra.co.zw',
  size = 'md',
}) {
  const canvasRef = useRef(null);
  const px = size === 'sm' ? 96 : 128;

  useEffect(() => {
    if (!qrCode || qrCode.startsWith('data:')) return;
    // Generate a real scannable QR image onto the canvas from the URL string
    import('qrcode').then(QRCode => {
      if (canvasRef.current) {
        QRCode.toCanvas(canvasRef.current, qrCode, {
          width: px,
          margin: 1,
          color: { dark: '#000000', light: '#ffffff' },
        }).catch(err => console.error('[ReceiptQR] QR generation failed:', err));
      }
    });
  }, [qrCode, px]);

  if (!qrCode && !verificationCode) return null;

  const baseUrl = qrUrl?.endsWith('/') ? qrUrl.slice(0, -1) : qrUrl;
  const isDataUrl = qrCode?.startsWith('data:');

  return (
    <div className="flex flex-col items-center gap-1 text-center">
      {/* Legacy data URL rows → <img>; current rows → canvas rendered by qrcode lib */}
      {isDataUrl ? (
        <img
          src={qrCode}
          alt="ZIMRA Fiscal Receipt QR Code"
          style={{ width: px, height: px }}
          className="object-contain"
        />
      ) : qrCode ? (
        <canvas
          ref={canvasRef}
          width={px}
          height={px}
          aria-label="ZIMRA Fiscal Receipt QR Code"
        />
      ) : null}

      {verificationCode && (
        <p className="text-xs font-mono tracking-wider text-gray-700">
          Verification: <span className="font-bold">{verificationCode}</span>
        </p>
      )}
      <p className="text-xs text-gray-500">
        Verify at{' '}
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
