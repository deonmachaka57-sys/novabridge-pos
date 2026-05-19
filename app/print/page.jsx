'use client';
import { useState, useEffect } from 'react';
import { useAuth } from '@/components/AuthProvider';
import AppLayout from '@/components/AppLayout';

// ── Receipt48 thermal layout ──────────────────────────────────────────────────
function Receipt48({ receipt, business }) {
  const lines   = receipt.receipt_lines   || [];
  const taxes   = receipt.receipt_taxes   || [];
  const payments = receipt.receipt_payments || [];
  const isInvoice = receipt.receipt_type === 'FiscalInvoice';
  const isCredit  = receipt.receipt_type === 'CreditNote';
  const isDebit   = receipt.receipt_type === 'DebitNote';

  const typeLabel = isInvoice ? 'FISCAL TAX INVOICE' : isCredit ? 'CREDIT NOTE' : 'DEBIT NOTE';
  const totalItems = lines
    .filter(l => l.receiptLineType === 'Sale')
    .reduce((s, l) => s + parseFloat(l.receiptLineQuantity || 0), 0);

  return (
    <div className="receipt-48 font-mono text-xs leading-tight bg-white"
      style={{ width: '80mm', padding: '4mm', margin: '0 auto' }}>

      {/* Header */}
      <div className="text-center mb-2">
        <p className="font-bold text-sm">{business?.name || 'Novabridge Demo'}</p>
        <p>TIN: {business?.tin || '1234567890'}</p>
        {business?.vat_number && <p>VAT No: {business.vat_number}</p>}
        <p className="text-xs mt-1">{business?.address || 'Harare, Zimbabwe'}</p>
        {business?.email && <p>{business.email}</p>}
        {business?.phone && <p>{business.phone}</p>}
      </div>

      <div className="border-t border-dashed border-gray-400 my-2" />

      <p className="text-center font-bold tracking-widest">{typeLabel}</p>

      <div className="border-t border-dashed border-gray-400 my-2" />

      {/* Receipt info */}
      <div className="space-y-0.5">
        <div className="flex justify-between">
          <span>Invoice No:</span>
          <span className="font-bold">{receipt.receipt_counter}/{receipt.receipt_global_no}</span>
        </div>
        <div className="flex justify-between">
          <span>Fiscal Day No:</span>
          <span>{receipt.fiscal_day_no}</span>
        </div>
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{new Date(receipt.receipt_date).toLocaleString()}</span>
        </div>
        <div className="flex justify-between">
          <span>Ref:</span>
          <span className="truncate ml-2">{receipt.invoice_no}</span>
        </div>
      </div>

      {/* Buyer info */}
      {receipt.buyer_data && (
        <>
          <div className="border-t border-dashed border-gray-400 my-2" />
          <div className="space-y-0.5">
            <p className="font-bold">Buyer</p>
            <p>{receipt.buyer_data.buyerRegisterName}</p>
            {receipt.buyer_data.buyerTIN && <p>TIN: {receipt.buyer_data.buyerTIN}</p>}
          </div>
        </>
      )}

      <div className="border-t border-dashed border-gray-400 my-2" />

      {/* Line items */}
      <div className="flex justify-between font-bold mb-1">
        <span>Description</span>
        <span>Amount</span>
      </div>
      <div className="border-t border-dashed border-gray-400 mb-1" />

      {lines.map((l, i) => (
        <div key={i} className="mb-1">
          <div className="flex justify-between">
            <span className={l.receiptLineType === 'Discount' ? 'italic' : ''}>
              {l.receiptLineType === 'Discount' ? `Discount: ${l.receiptLineName}` : l.receiptLineName}
            </span>
            <span className="ml-2 shrink-0">
              {parseFloat(l.receiptLineTotal).toFixed(2)} {l.taxCode}
            </span>
          </div>
          {parseFloat(l.receiptLineQuantity) !== 1 && l.receiptLinePrice && (
            <p className="text-gray-500 ml-2">
              {l.receiptLineQuantity} @ {parseFloat(l.receiptLinePrice).toFixed(2)}
            </p>
          )}
        </div>
      ))}

      <div className="border-t border-dashed border-gray-400 my-2" />

      {/* Payments */}
      <div className="flex justify-between font-bold text-sm">
        <span>Total {receipt.receipt_currency}</span>
        <span>{parseFloat(receipt.receipt_total).toFixed(2)}</span>
      </div>
      {payments.map((p, i) => (
        <div key={i} className="flex justify-between text-xs">
          <span>{receipt.receipt_currency} {p.moneyTypeCode}</span>
          <span>{parseFloat(p.paymentAmount).toFixed(2)}</span>
        </div>
      ))}

      <div className="border-t border-dashed border-gray-400 my-2" />

      {/* Number of items */}
      <div className="flex justify-between">
        <span>Number of Items</span>
        <span>{totalItems.toFixed(3).replace(/\.?0+$/, '')}</span>
      </div>

      <div className="border-t border-dashed border-gray-400 my-2" />

      {/* Tax table */}
      {taxes.map((t, i) => (
        <div key={i} className="mb-1">
          <div className="flex justify-between">
            <span>Net Amount</span>
            <span>{(parseFloat(t.salesAmountWithTax) - parseFloat(t.taxAmount)).toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span>VAT ({t.taxPercent !== null ? `${t.taxPercent}%` : 'Exempt'})</span>
            <span>{parseFloat(t.taxAmount).toFixed(2)}</span>
          </div>
          <div className="flex justify-between font-bold">
            <span>Gross Amount</span>
            <span>{parseFloat(t.salesAmountWithTax).toFixed(2)}</span>
          </div>
          {i < taxes.length - 1 && <div className="border-t border-dashed border-gray-400 my-1" />}
        </div>
      ))}

      {/* Notes */}
      {receipt.receipt_notes && (
        <>
          <div className="border-t border-dashed border-gray-400 my-2" />
          <p className="italic text-center">{receipt.receipt_notes}</p>
        </>
      )}

      {/* Verification */}
      <div className="border-t border-dashed border-gray-400 my-2" />
      {receipt.verification_code && (
        <div className="text-center">
          <p className="text-xs">Verification code:</p>
          <p className="font-bold tracking-widest text-sm">{receipt.verification_code}</p>
        </div>
      )}
      <p className="text-center text-xs mt-1 text-gray-500">
        You can verify this receipt at
      </p>
      <p className="text-center text-xs text-gray-500">https://invoice.zimra.co.zw</p>

      <div className="border-t border-dashed border-gray-400 my-2" />
      <p className="text-center text-xs text-gray-400">Powered by Novabridge POS</p>
    </div>
  );
}

// ── A4 Invoice layout ─────────────────────────────────────────────────────────
function InvoiceA4({ receipt, business }) {
  const lines    = receipt.receipt_lines    || [];
  const taxes    = receipt.receipt_taxes    || [];
  const isCredit = receipt.receipt_type === 'CreditNote';
  const isDebit  = receipt.receipt_type === 'DebitNote';
  const typeLabel = receipt.receipt_type === 'FiscalInvoice' ? 'FISCAL TAX INVOICE'
                  : isCredit ? 'CREDIT NOTE' : 'DEBIT NOTE';

  const totalVat = taxes.reduce((s, t) => s + parseFloat(t.taxAmount || 0), 0);

  return (
    <div className="a4-invoice bg-white text-sm" style={{ width:'210mm', minHeight:'297mm', padding:'15mm', margin:'0 auto', fontFamily:'Arial,sans-serif' }}>

      {/* Header */}
      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-2xl font-bold text-brand-700">{typeLabel}</h1>
        </div>
        <div className="text-right text-xs text-gray-400">
          <p className="text-lg font-bold text-gray-800">Novabridge</p>
          <p>ZIMRA Compliant POS</p>
          {receipt.verification_code && (
            <div className="mt-2">
              <p className="text-xs">Verification Code:</p>
              <p className="font-mono font-bold text-brand-700 tracking-widest">{receipt.verification_code}</p>
            </div>
          )}
        </div>
      </div>

      {/* Seller / Buyer */}
      <div className="grid grid-cols-2 gap-8 mb-6 p-4 bg-gray-50 rounded-lg">
        <div>
          <p className="font-bold text-gray-500 text-xs uppercase tracking-wide mb-2">Seller</p>
          <p className="font-bold">{business?.name || 'Novabridge Demo'}</p>
          <p className="text-xs text-gray-500">TIN: {business?.tin || '1234567890'}</p>
          {business?.vat_number && <p className="text-xs text-gray-500">VAT No: {business.vat_number}</p>}
          <p className="text-xs text-gray-500 mt-1">{business?.address || 'Harare, Zimbabwe'}</p>
          {business?.email && <p className="text-xs text-gray-500">{business.email}</p>}
        </div>
        <div>
          <p className="font-bold text-gray-500 text-xs uppercase tracking-wide mb-2">Buyer</p>
          {receipt.buyer_data ? (
            <>
              <p className="font-bold">{receipt.buyer_data.buyerRegisterName}</p>
              {receipt.buyer_data.buyerTradeName && <p className="text-xs">{receipt.buyer_data.buyerTradeName}</p>}
              {receipt.buyer_data.buyerTIN && <p className="text-xs text-gray-500">TIN: {receipt.buyer_data.buyerTIN}</p>}
              {receipt.buyer_data.VATNumber && <p className="text-xs text-gray-500">VAT: {receipt.buyer_data.VATNumber}</p>}
            </>
          ) : (
            <p className="text-gray-400 italic text-xs">Cash customer</p>
          )}
        </div>
      </div>

      {/* Invoice details */}
      <div className="grid grid-cols-3 gap-4 mb-6 text-xs border-b pb-4">
        <div>
          <span className="text-gray-500">Invoice No: </span>
          <span className="font-bold">{receipt.receipt_counter}/{receipt.receipt_global_no}</span>
        </div>
        <div>
          <span className="text-gray-500">Date: </span>
          <span className="font-bold">{new Date(receipt.receipt_date).toLocaleString()}</span>
        </div>
        <div>
          <span className="text-gray-500">Fiscal Day: </span>
          <span className="font-bold">#{receipt.fiscal_day_no}</span>
        </div>
        <div>
          <span className="text-gray-500">Reference: </span>
          <span className="font-bold">{receipt.invoice_no}</span>
        </div>
      </div>

      {/* Line items */}
      <table className="w-full text-sm mb-6">
        <thead>
          <tr className="bg-brand-700 text-white">
            <th className="text-left px-3 py-2 rounded-tl-lg">Description</th>
            <th className="text-right px-3 py-2">Qty</th>
            <th className="text-right px-3 py-2">Price</th>
            <th className="text-right px-3 py-2">VAT</th>
            <th className="text-right px-3 py-2 rounded-tr-lg">Total (incl. tax)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            const vatAmt = l.taxPercent ? parseFloat(l.receiptLineTotal) * l.taxPercent / (100 + l.taxPercent) : 0;
            return (
              <tr key={i} className={`border-b ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                <td className="px-3 py-2">
                  {l.receiptLineType === 'Discount' ? <span className="italic text-red-500">Discount: {l.receiptLineName}</span> : l.receiptLineName}
                </td>
                <td className="px-3 py-2 text-right">{parseFloat(l.receiptLineQuantity).toFixed(l.receiptLineQuantity % 1 ? 3 : 0)}</td>
                <td className="px-3 py-2 text-right">{l.receiptLinePrice ? parseFloat(l.receiptLinePrice).toFixed(2) : '—'}</td>
                <td className="px-3 py-2 text-right">{l.taxPercent !== null && l.taxPercent !== undefined ? `${l.taxPercent}%` : 'Exempt'}</td>
                <td className="px-3 py-2 text-right font-medium">{parseFloat(l.receiptLineTotal).toFixed(2)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totals */}
      <div className="flex justify-end mb-6">
        <div className="w-64 space-y-1 text-sm">
          {taxes.map((t, i) => (
            <div key={i} className="flex justify-between text-gray-500">
              <span>VAT ({t.taxPercent !== null ? `${t.taxPercent}%` : 'Exempt'}):</span>
              <span>{parseFloat(t.taxAmount).toFixed(2)}</span>
            </div>
          ))}
          <div className="border-t pt-2 flex justify-between font-bold text-base">
            <span>Invoice Total {receipt.receipt_currency}</span>
            <span className="text-brand-700">{parseFloat(receipt.receipt_total).toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      {receipt.receipt_notes && (
        <p className="text-xs text-gray-500 italic mb-4">{receipt.receipt_notes}</p>
      )}

      {/* Footer */}
      <div className="border-t pt-4 text-xs text-gray-400 flex justify-between">
        <span>Generated by Novabridge POS · ZIMRA Compliant</span>
        <span>{new Date().toLocaleString()}</span>
      </div>
    </div>
  );
}

// ── Print page ────────────────────────────────────────────────────────────────
function PrintInner() {
  const { apiFetch }            = useAuth();
  const [receipts, setReceipts] = useState([]);
  const [selected, setSelected] = useState(null);
  const [layout,   setLayout]   = useState('Receipt48');
  const [business, setBusiness] = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState('');

  useEffect(() => {
    Promise.all([
      apiFetch('/api/fiscal/receipt?limit=50'),
      apiFetch('/api/business'),
    ]).then(([recRes, bizRes]) => {
      if (recRes?.data) setReceipts(recRes.data.receipts || []);
      if (bizRes?.data) setBusiness(bizRes.data);
      setLoading(false);
    });
  }, []);

  const filtered = receipts.filter(r =>
    r.invoice_no.toLowerCase().includes(search.toLowerCase())
  );

  function handlePrint() {
    window.print();
  }

  return (
    <>
      {/* Print styles */}
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #print-area, #print-area * { visibility: visible; }
          #print-area { position: fixed; top: 0; left: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="p-8 no-print">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold">Print Receipt / Invoice</h1>
            <p className="text-gray-500 text-sm mt-1">Select a document and print format</p>
          </div>
          {selected && (
            <div className="flex gap-3">
              <select className="input w-auto" value={layout} onChange={e => setLayout(e.target.value)}>
                <option value="Receipt48">Thermal Receipt (80mm)</option>
                <option value="InvoiceA4">A4 Invoice</option>
              </select>
              <button onClick={handlePrint} className="btn-primary">🖨️ Print</button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: select receipt */}
          <div className="card">
            <h2 className="font-semibold mb-4">Select Document</h2>
            <input className="input mb-4" placeholder="Search invoice no…"
              value={search} onChange={e => setSearch(e.target.value)} />

            {loading ? (
              <p className="text-gray-400 text-sm text-center py-8">Loading…</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {filtered.map(r => (
                  <div key={r.id}
                    onClick={() => setSelected(r)}
                    className={`p-3 rounded-lg border cursor-pointer transition-colors
                      ${selected?.id === r.id
                        ? 'border-brand-500 bg-brand-50'
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'}`}>
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-mono text-sm font-medium">{r.invoice_no}</p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {new Date(r.receipt_date).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className={`badge text-xs ${
                          r.receipt_type === 'FiscalInvoice' ? 'bg-green-100 text-green-700' :
                          r.receipt_type === 'CreditNote'    ? 'bg-red-100 text-red-700' :
                          'bg-yellow-100 text-yellow-700'}`}>
                          {r.receipt_type === 'FiscalInvoice' ? 'Invoice' :
                           r.receipt_type === 'CreditNote'    ? 'Credit'  : 'Debit'}
                        </span>
                        <p className="font-bold text-sm mt-1">
                          {r.receipt_currency} {parseFloat(r.receipt_total).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
                {filtered.length === 0 && (
                  <p className="text-gray-400 text-sm text-center py-8">No documents found</p>
                )}
              </div>
            )}
          </div>

          {/* Right: preview */}
          <div>
            <h2 className="font-semibold mb-4">Preview</h2>
            {selected ? (
              <div className="border border-gray-200 rounded-xl overflow-auto bg-gray-100 p-4"
                style={{ maxHeight: '600px' }}>
                {layout === 'Receipt48'
                  ? <Receipt48 receipt={selected} business={business} />
                  : <InvoiceA4 receipt={selected} business={business} />}
              </div>
            ) : (
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-16 text-center text-gray-400">
                <p className="text-4xl mb-3">🖨️</p>
                <p>Select a document to preview</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Print area — hidden on screen, shown when printing */}
      {selected && (
        <div id="print-area">
          {layout === 'Receipt48'
            ? <Receipt48 receipt={selected} business={business} />
            : <InvoiceA4 receipt={selected} business={business} />}
        </div>
      )}
    </>
  );
}

export default function PrintPage() {
  return <AppLayout><PrintInner /></AppLayout>;
}
