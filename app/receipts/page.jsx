'use client';
import { useState, useEffect } from 'react';
import { useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';
import ReceiptQR from '@/components/ReceiptQR';
import ReceiptPrint from '@/components/ReceiptPrint';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

function ReceiptsInner() {
  const { apiFetch }            = useAuth();
  const [receipts, setReceipts] = useState([]);
  const [total,    setTotal]    = useState(0);
  const [page,     setPage]     = useState(1);
  const [pages,    setPages]    = useState(1);
  const [search,   setSearch]   = useState('');
  const [limit,    setLimit]    = useState(20);
  const [loading,  setLoading]  = useState(true);
  const [selected,     setSelected]     = useState(null);
  const [business,     setBusiness]     = useState(null);
  const [resubmitting, setResubmitting] = useState(false);
  const printRef = useRef(null);

  function handlePrint() {
    window.print();
  }

  async function handleResubmit() {
    if (!selected || resubmitting) return;
    setResubmitting(true);
    try {
      const res = await apiFetch('/api/fiscal/receipt/resubmit', {
        method: 'POST',
        body: JSON.stringify({ receiptId: selected.id }),
      });
      if (res?.ok) {
        setSelected(s => s?.id === selected.id
          ? { ...s, status: 'submitted', zimra_receipt_id: res.data?.zimraReceiptId ?? s.zimra_receipt_id }
          : s);
        // Refresh list so status badge updates
        load(page);
      } else {
        alert(res?.error || 'Resubmission failed');
      }
    } catch (e) {
      alert(e.message || 'Resubmission failed');
    } finally {
      setResubmitting(false);
    }
  }

  async function load(p = 1, s = search, lim = limit) {
    setLoading(true);
    const res = await apiFetch(`/api/fiscal/receipt?page=${p}&limit=${lim}&search=${encodeURIComponent(s)}`);
    if (res?.data) {
      setReceipts(res.data.receipts);
      setTotal(res.data.total);
      setPages(res.data.totalPages);
      setPage(p);
    }
    setLoading(false);
  }

  // Open detail modal, then fetch (or regenerate) the fiscal QR image
  async function openReceipt(r) {
    setSelected(r);
    const res = await apiFetch(`/api/fiscal/receipts/${r.id}/qr`);
    if (res?.ok) {
      setSelected(s => s?.id === r.id
        ? { ...s, qr_code: res.qrCode, verification_code: res.verificationCode }
        : s);
    }
  }

  useEffect(() => { load(1); }, []);

  useEffect(() => {
    apiFetch('/api/business').then(res => {
      if (res?.data) setBusiness(res.data);
    });
  }, []);

  function handleLimitChange(newLimit) {
    setLimit(newLimit);
    load(1, search, newLimit);
  }

  const typeLabel = t => ({ FiscalInvoice:'Invoice', CreditNote:'Credit Note', DebitNote:'Debit Note' }[t] || t);
  const typeBadge = t => ({
    FiscalInvoice: 'bg-green-100 text-green-700',
    CreditNote:    'bg-red-100 text-red-700',
    DebitNote:     'bg-yellow-100 text-yellow-700',
  }[t] || 'bg-gray-100 text-gray-600');

  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end   = Math.min(page * limit, total);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Receipts</h1>
          <p className="text-gray-500 text-sm">{total} total receipts</p>
        </div>
        <input className="input w-64" placeholder="Search invoice no…"
          value={search} onChange={e => { setSearch(e.target.value); load(1, e.target.value); }} />
      </div>

      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-400">Loading…</div>
        ) : receipts.length === 0 ? (
          <div className="py-16 text-center text-gray-400">No receipts found</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr className="text-left text-gray-500">
                <th className="px-6 py-3 font-medium">Invoice No</th>
                <th className="px-6 py-3 font-medium">Type</th>
                <th className="px-6 py-3 font-medium">Currency</th>
                <th className="px-6 py-3 font-medium text-right">Total</th>
                <th className="px-6 py-3 font-medium">Date & Time</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {receipts.map(r => (
                <tr key={r.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 font-mono text-xs font-medium">{r.invoice_no}</td>
                  <td className="px-6 py-4">
                    <span className={`badge ${typeBadge(r.receipt_type)}`}>{typeLabel(r.receipt_type)}</span>
                  </td>
                  <td className="px-6 py-4">{r.receipt_currency}</td>
                  <td className="px-6 py-4 text-right font-medium">{parseFloat(r.receipt_total).toFixed(2)}</td>
                  <td className="px-6 py-4 text-gray-500">{new Date(r.receipt_date).toLocaleString()}</td>
                  <td className="px-6 py-4">
                    <span className={`badge ${
                      r.status === 'submitted'          ? 'bg-green-100 text-green-700' :
                      r.status === 'pending_submission' ? 'bg-amber-100 text-amber-700' :
                                                          'bg-gray-100 text-gray-600'
                    }`}>
                      {r.status === 'pending_submission' ? 'pending' : r.status}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <button onClick={() => openReceipt(r)} className="text-brand-500 hover:underline text-xs">View</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Pagination + rows per page */}
        <div className="flex items-center justify-between px-6 py-4 border-t bg-gray-50 text-sm text-gray-500">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              className="input py-1 px-2 text-sm w-auto"
              value={limit}
              onChange={e => handleLimitChange(Number(e.target.value))}
            >
              {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          <span>{start}–{end} of {total}</span>

          <div className="flex gap-1">
            <button onClick={() => load(page - 1)} disabled={page <= 1}
              className="px-3 py-1 rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed">
              ‹ Prev
            </button>
            {Array.from({length: Math.min(pages, 7)}, (_, i) => {
              // Show pages around current
              let p;
              if (pages <= 7) {
                p = i + 1;
              } else if (page <= 4) {
                p = i + 1;
              } else if (page >= pages - 3) {
                p = pages - 6 + i;
              } else {
                p = page - 3 + i;
              }
              return (
                <button key={p} onClick={() => load(p)}
                  className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors
                    ${p === page ? 'bg-brand-500 text-white' : 'hover:bg-gray-200 text-gray-600'}`}>
                  {p}
                </button>
              );
            })}
            <button onClick={() => load(page + 1)} disabled={page >= pages}
              className="px-3 py-1 rounded-lg hover:bg-gray-200 disabled:opacity-30 disabled:cursor-not-allowed">
              Next ›
            </button>
          </div>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-4">
              <h3 className="font-bold text-lg">{selected.invoice_no}</h3>
              <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-gray-500">Type:</span> <strong>{typeLabel(selected.receipt_type)}</strong></div>
                <div><span className="text-gray-500">Currency:</span> <strong>{selected.receipt_currency}</strong></div>
                <div><span className="text-gray-500">Total:</span> <strong>{parseFloat(selected.receipt_total).toFixed(2)}</strong></div>
                <div><span className="text-gray-500">ZIMRA ID:</span> <strong>{selected.zimra_receipt_id || '—'}</strong></div>
              </div>
              <ReceiptQR
                qrCode={selected.qr_code}
                verificationCode={selected.verification_code}
                qrUrl={selected.qr_url}
                size={selected.print_form === 'Receipt48' ? 'sm' : 'md'}
              />
              <div>
                <p className="text-gray-500 mb-2">Line Items</p>
                {(selected.receipt_lines || []).map((l,i) => (
                  <div key={i} className="flex justify-between py-1 border-b last:border-0">
                    <span>{l.receiptLineName} × {l.receiptLineQuantity}</span>
                    <span className="font-medium">{parseFloat(l.receiptLineTotal).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={handlePrint} className="btn-secondary flex-1">🖨️ Print</button>
              {selected.status === 'pending_submission' && (
                <button
                  onClick={handleResubmit}
                  disabled={resubmitting}
                  className="btn-secondary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {resubmitting ? '⏳ Submitting…' : '🔁 Resubmit'}
                </button>
              )}
              <button onClick={() => setSelected(null)} className="btn-primary flex-1">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden print target — rendered outside modal so @media print can isolate it */}
      <ReceiptPrint receipt={selected} business={business} printRef={printRef} />
    </div>
  );
}

export default function ReceiptsPage() {
  return (
    <AppLayout>
      <ReceiptsInner />
    </AppLayout>
  );
}
