'use client';

/**
 * ReceiptPrint
 *
 * Renders a printable fiscal receipt in either:
 *   - Receipt48 format (80mm thermal paper)
 *   - InvoiceA4 format (full A4 page, formal tax invoice)
 *
 * Detected automatically from receipt.print_form.
 * Mounted hidden in the DOM; window.print() triggers @media print styles.
 *
 * Per FDMS spec v7.2 receipt templates (pages 49-54):
 *   Receipt48: QR at bottom, narrow layout, no logo space
 *   InvoiceA4: QR top-right header, full business details, formal layout
 */

import ReceiptQR from './ReceiptQR';

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-ZW', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function money(v) {
  return parseFloat(v || 0).toFixed(2);
}

function parseJson(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  try { return JSON.parse(v); } catch { return []; }
}
function formatAddress(addr) {
  if (!addr) return null;
  if (typeof addr === 'string') return addr;
  // JSONB object — join non-empty parts
  return [addr.street, addr.suburb, addr.city, addr.province, addr.country]
    .filter(Boolean).join(', ');
}

const TYPE_LABEL = {
  FiscalInvoice: 'FISCAL TAX INVOICE',
  CreditNote:    'CREDIT NOTE',
  DebitNote:     'DEBIT NOTE',
};

// ── Thermal Receipt48 ────────────────────────────────────────────────────────

function Receipt48({ receipt, business }) {
  const lines    = parseJson(receipt.receipt_lines);
  const taxes    = parseJson(receipt.receipt_taxes);
  const payments = parseJson(receipt.receipt_payments);
  const buyer    = receipt.buyer_data ? (typeof receipt.buyer_data === 'string' ? JSON.parse(receipt.buyer_data) : receipt.buyer_data) : null;

  return (
    <div className="receipt48">
      {/* Header */}
      <div className="r48-center r48-bold r48-lg">{business?.name || 'NOVABRIDGE POS'}</div>
      {formatAddress(business?.address) && <div className="r48-center r48-sm">{formatAddress(business?.address)}</div>}
      {business?.tin && <div className="r48-center r48-sm">TIN: {business.tin}</div>}
      {business?.vat_number && <div className="r48-center r48-sm">VAT Reg: {business.vat_number}</div>}

      <div className="r48-divider" />

      <div className="r48-center r48-bold">{TYPE_LABEL[receipt.receipt_type] || receipt.receipt_type}</div>
      <div className="r48-row r48-sm">
        <span>Invoice No:</span><span className="r48-mono">{receipt.invoice_no}</span>
      </div>
      <div className="r48-row r48-sm">
        <span>Date:</span><span>{formatDate(receipt.receipt_date)}</span>
      </div>
      <div className="r48-row r48-sm">
        <span>Currency:</span><span>{receipt.receipt_currency}</span>
      </div>
      {receipt.fiscal_day_no && (
        <div className="r48-row r48-sm">
          <span>Fiscal Day:</span><span>{receipt.fiscal_day_no}</span>
        </div>
      )}
      {receipt.created_by_name && (
        <div className="r48-row r48-sm">
          <span>Served by:</span><span>{receipt.created_by_name}</span>
        </div>
      )}

      {/* Buyer */}
      {buyer?.buyerName && (
        <>
          <div className="r48-divider" />
          <div className="r48-sm r48-bold">Customer</div>
          <div className="r48-sm">{buyer.buyerName}</div>
          {buyer.buyerTIN && <div className="r48-sm">TIN: {buyer.buyerTIN}</div>}
        </>
      )}

      <div className="r48-divider" />

      {/* Line items */}
      <div className="r48-row r48-sm r48-bold">
        <span>Item</span><span>Total</span>
      </div>
      {lines.map((l, i) => (
        <div key={i}>
          <div className="r48-sm">{l.receiptLineName}</div>
          <div className="r48-row r48-sm">
            <span className="r48-indent">
              {money(l.receiptLineQuantity)} × {money(l.receiptLineUnitPrice)}
              {l.receiptLineHSCode ? ` [${l.receiptLineHSCode}]` : ''}
            </span>
            <span>{money(l.receiptLineTotal)}</span>
          </div>
        </div>
      ))}

      <div className="r48-divider" />

      {/* Tax summary */}
      {taxes.length > 0 && (
        <>
          {taxes.map((t, i) => (
            <div key={i} className="r48-row r48-sm">
              <span>VAT {t.taxPercent}% ({t.taxCode})</span>
              <span>{money(t.taxAmount)}</span>
            </div>
          ))}
          <div className="r48-divider" />
        </>
      )}

      {/* Total */}
      <div className="r48-row r48-bold">
        <span>TOTAL {receipt.receipt_currency}</span>
        <span>{money(receipt.receipt_total)}</span>
      </div>

      {/* Payments */}
      {payments.length > 0 && (
        <>
          <div className="r48-divider r48-dotted" />
          {payments.map((p, i) => (
            <div key={i} className="r48-row r48-sm">
              <span>{p.moneyTypeCode}</span>
              <span>{money(p.paymentAmount)}</span>
            </div>
          ))}
        </>
      )}

      {/* Notes */}
      {receipt.receipt_notes && (
        <>
          <div className="r48-divider" />
          <div className="r48-sm">{receipt.receipt_notes}</div>
        </>
      )}

      {/* ZIMRA counters */}
      <div className="r48-divider" />
      <div className="r48-row r48-xs">
        <span>ZIMRA Receipt ID:</span>
        <span className="r48-mono">{receipt.zimra_receipt_id || 'pending'}</span>
      </div>
      <div className="r48-row r48-xs">
        <span>Receipt #:</span>
        <span className="r48-mono">{receipt.receipt_global_no}</span>
      </div>

      {/* QR code — bottom, per spec field [46] */}
      <div className="r48-divider" />
      <div className="r48-center">
        <ReceiptQR
          qrCode={receipt.qr_code}
          verificationCode={receipt.verification_code}
          qrUrl={receipt.qr_url}
          size="sm"
        />
      </div>

      <div className="r48-divider" />
      <div className="r48-center r48-xs">Thank you for your business</div>
      <div className="r48-center r48-xs">Powered by Novabridge POS</div>
    </div>
  );
}

// ── A4 Invoice ───────────────────────────────────────────────────────────────

function InvoiceA4({ receipt, business }) {
  const lines    = parseJson(receipt.receipt_lines);
  const taxes    = parseJson(receipt.receipt_taxes);
  const payments = parseJson(receipt.receipt_payments);
  const buyer    = receipt.buyer_data ? (typeof receipt.buyer_data === 'string' ? JSON.parse(receipt.buyer_data) : receipt.buyer_data) : null;

  return (
    <div className="invoiceA4">
      {/* Header — business left, QR top-right per spec field [45] */}
      <div className="a4-header">
        <div className="a4-header-left">
          <div className="a4-business-name">{business?.name || 'NOVABRIDGE POS'}</div>
          {formatAddress(business?.address) && <div className="a4-sm">{formatAddress(business?.address)}</div>}
          {business?.tin && <div className="a4-sm">TIN: {business.tin}</div>}
          {business?.vat_number && <div className="a4-sm">VAT Reg No: {business.vat_number}</div>}
          {business?.phone && <div className="a4-sm">Tel: {business.phone}</div>}
          {business?.email && <div className="a4-sm">{business.email}</div>}
        </div>
        <div className="a4-header-right">
          <ReceiptQR
            qrCode={receipt.qr_code}
            verificationCode={receipt.verification_code}
            qrUrl={receipt.qr_url}
            size="md"
          />
        </div>
      </div>

      <div className="a4-title">{TYPE_LABEL[receipt.receipt_type] || receipt.receipt_type}</div>

      {/* Invoice meta */}
      <div className="a4-meta">
        <div className="a4-meta-block">
          <div className="a4-meta-row"><span>Invoice No:</span><strong className="a4-mono">{receipt.invoice_no}</strong></div>
          <div className="a4-meta-row"><span>Date:</span><strong>{formatDate(receipt.receipt_date)}</strong></div>
          <div className="a4-meta-row"><span>Currency:</span><strong>{receipt.receipt_currency}</strong></div>
          <div className="a4-meta-row"><span>Fiscal Day:</span><strong>{receipt.fiscal_day_no || '—'}</strong></div>
          <div className="a4-meta-row"><span>Receipt #:</span><strong>{receipt.receipt_global_no}</strong></div>
          <div className="a4-meta-row"><span>ZIMRA ID:</span><strong>{receipt.zimra_receipt_id || 'pending'}</strong></div>
        </div>
        {buyer && (
          <div className="a4-meta-block">
            <div className="a4-meta-label">Bill To</div>
            {buyer.buyerName && <div><strong>{buyer.buyerName}</strong></div>}
            {buyer.buyerTIN && <div className="a4-sm">TIN: {buyer.buyerTIN}</div>}
            {buyer.buyerAddress && <div className="a4-sm">{buyer.buyerAddress}</div>}
            {buyer.buyerEmail && <div className="a4-sm">{buyer.buyerEmail}</div>}
          </div>
        )}
      </div>

      {/* Line items table */}
      <table className="a4-table">
        <thead>
          <tr>
            <th className="a4-th a4-left">#</th>
            <th className="a4-th a4-left">Description</th>
            <th className="a4-th a4-right">Qty</th>
            <th className="a4-th a4-right">Unit Price</th>
            <th className="a4-th a4-right">VAT</th>
            <th className="a4-th a4-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="a4-tr">
              <td className="a4-td">{i + 1}</td>
              <td className="a4-td">
                {l.receiptLineName}
                {l.receiptLineHSCode && <span className="a4-xs a4-gray"> HS:{l.receiptLineHSCode}</span>}
              </td>
              <td className="a4-td a4-right">{money(l.receiptLineQuantity)}</td>
              <td className="a4-td a4-right">{money(l.receiptLineUnitPrice)}</td>
              <td className="a4-td a4-right">{l.taxCode || '—'}</td>
              <td className="a4-td a4-right">{money(l.receiptLineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals block */}
      <div className="a4-totals">
        {taxes.map((t, i) => (
          <div key={i} className="a4-totals-row">
            <span>VAT {t.taxPercent}% ({t.taxCode})</span>
            <span>{money(t.taxAmount)} {receipt.receipt_currency}</span>
          </div>
        ))}
        <div className="a4-totals-row a4-totals-total">
          <span>TOTAL</span>
          <span>{money(receipt.receipt_total)} {receipt.receipt_currency}</span>
        </div>
        {payments.map((p, i) => (
          <div key={i} className="a4-totals-row a4-sm">
            <span>Paid — {p.moneyTypeCode}</span>
            <span>{money(p.paymentAmount)} {receipt.receipt_currency}</span>
          </div>
        ))}
      </div>

      {receipt.receipt_notes && (
        <div className="a4-notes">
          <strong>Notes:</strong> {receipt.receipt_notes}
        </div>
      )}

      <div className="a4-footer">
        <div>Powered by Novabridge POS · This is a fiscally verified document issued under the Zimbabwe Revenue Authority FDMS.</div>
      </div>
    </div>
  );
}

// ── Main export ──────────────────────────────────────────────────────────────

export default function ReceiptPrint({ receipt, business, printRef }) {
  if (!receipt) return null;
  const isA4 = receipt.print_form === 'InvoiceA4';
  return (
    <div ref={printRef} className="print-only">
      {isA4
        ? <InvoiceA4 receipt={receipt} business={business} />
        : <Receipt48 receipt={receipt} business={business} />
      }
    </div>
  );
}