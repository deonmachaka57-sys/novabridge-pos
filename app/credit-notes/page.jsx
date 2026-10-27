'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

const PAYMENT_TYPES = ['Cash','Card','MobileWallet','BankTransfer','Credit','Other'];

function CreditNotesInner() {
  const { apiFetch }              = useAuth();
  const [receipts, setReceipts]   = useState([]);
  const [selected, setSelected]   = useState(null);
  const [devices,  setDevices]    = useState([]);
  const [deviceId, setDeviceId]   = useState('');
  const [notes,    setNotes]      = useState('');
  const [payment,  setPayment]    = useState({ type:'Cash', amount:'' });
  const [busy,     setBusy]       = useState(false);
  const [error,    setError]      = useState('');
  const [result,   setResult]     = useState(null);
  const [search,   setSearch]     = useState('');
  const [loading,  setLoading]    = useState(true);

  useEffect(() => {
    apiFetch('/api/devices').then(res => {
      if (res?.data) { setDevices(res.data); if (res.data[0]) setDeviceId(res.data[0].id); }
    });
    loadReceipts();
  }, []);

  async function loadReceipts() {
    setLoading(true);
    const res = await apiFetch('/api/fiscal/receipt?limit=50');
    if (res?.data) setReceipts(res.data.receipts?.filter(r => r.receipt_type === 'FiscalInvoice') || []);
    setLoading(false);
  }

  const filtered = receipts.filter(r =>
    r.invoice_no.toLowerCase().includes(search.toLowerCase())
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selected) return setError('Select an invoice to credit');
    if (!notes)    return setError('Notes are required for credit notes');
    setBusy(true); setError('');

    try {
      const original   = selected;
      const lines      = (original.receipt_lines || []).map((l, i) => ({
        receiptLineType:     'Sale',
        receiptLineNo:       i + 1,
        receiptLineName:     l.receiptLineName,
        receiptLinePrice:    -Math.abs(l.receiptLinePrice || 0),
        receiptLineQuantity: l.receiptLineQuantity,
        receiptLineTotal:    -Math.abs(l.receiptLineTotal),
        taxID:               l.taxID,
        taxPercent:          l.taxPercent,
        taxCode:             l.taxCode,
      }));

      const taxes = (original.receipt_taxes || []).map(t => ({
        taxID:              t.taxID,
        taxCode:            t.taxCode,
        taxPercent:         t.taxPercent,
        taxAmount:          -Math.abs(t.taxAmount),
        salesAmountWithTax: -Math.abs(t.salesAmountWithTax),
      }));

      const receipt = {
        receiptType:              'CreditNote',
        receiptCurrency:          original.receipt_currency,
        receiptDate:              (() => { const d = new Date(); d.setMinutes(d.getMinutes() + d.getTimezoneOffset() + 120); return d.toISOString().slice(0,19); })(),
        // invoiceNo assigned sequentially by server — not sent from client
        receiptNotes:             notes,
        creditDebitNote:          { receiptID: original.id },
        receiptLinesTaxInclusive: true,
        receiptLines:             lines,
        receiptTaxes:             taxes,
        receiptPayments:          [{ moneyTypeCode: payment.type, paymentAmount: -Math.abs(parseFloat(payment.amount)||0) }],
        receiptTotal:             -Math.abs(parseFloat(original.receipt_total)),
      };

      const res = await apiFetch('/api/fiscal/receipt', {
        method: 'POST',
        body: JSON.stringify({ deviceId, receipt }),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      setResult(res.data);
      setSelected(null);
      setNotes('');
      loadReceipts();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (result) return (
    <div className="p-8 max-w-lg mx-auto">
      <div className="card text-center">
        <div className="text-5xl mb-3">✅</div>
        <h2 className="text-xl font-bold text-green-700">Credit Note Issued!</h2>
        {result.verificationCode && (
          <div className="mt-4 p-4 bg-gray-50 rounded-lg">
            <p className="text-xs text-gray-500 mb-1">Verification Code</p>
            <p className="font-mono font-bold text-lg tracking-widest text-brand-700">{result.verificationCode}</p>
          </div>
        )}
        <button onClick={() => setResult(null)} className="btn-primary w-full mt-6">Issue Another</button>
      </div>
    </div>
  );

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Credit Notes</h1>
        <p className="text-gray-500 text-sm mt-1">Issue a credit note against an existing invoice</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: select invoice */}
        <div className="card">
          <h2 className="font-semibold mb-4">Select Invoice to Credit</h2>
          <input className="input mb-4" placeholder="Search invoice no…"
            value={search} onChange={e => setSearch(e.target.value)} />
          {loading ? (
            <p className="text-gray-400 text-sm text-center py-8">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="text-gray-400 text-sm text-center py-8">No invoices found</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {filtered.map(r => (
                <div key={r.id}
                  onClick={() => { setSelected(r); setPayment(p => ({...p, amount: Math.abs(r.receipt_total)})); }}
                  className={`p-3 rounded-lg border cursor-pointer transition-colors
                    ${selected?.id === r.id
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'}`}>
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-mono text-sm font-medium">{r.invoice_no}</p>
                      <p className="text-xs text-gray-400 mt-0.5">{new Date(r.receipt_date).toLocaleDateString()}</p>
                    </div>
                    <p className="font-bold text-sm">{r.receipt_currency} {parseFloat(r.receipt_total).toFixed(2)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: credit note form */}
        <div className="card">
          <h2 className="font-semibold mb-4">Credit Note Details</h2>
          {selected ? (
            <div className="mb-4 p-3 bg-brand-50 border border-brand-200 rounded-lg text-sm">
              <p className="text-brand-700 font-medium">Crediting: {selected.invoice_no}</p>
              <p className="text-brand-500 text-xs mt-0.5">
                {selected.receipt_currency} {parseFloat(selected.receipt_total).toFixed(2)}
              </p>
            </div>
          ) : (
            <div className="mb-4 p-3 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-400">
              Select an invoice from the left
            </div>
          )}

          {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Device</label>
              <select className="input" value={deviceId} onChange={e => setDeviceId(e.target.value)}>
                {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Reason / Notes <span className="text-red-500">*</span></label>
              <textarea className="input" rows={3} required
                placeholder="Reason for credit note e.g. defective goods returned"
                value={notes} onChange={e => setNotes(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Refund Method</label>
                <select className="input" value={payment.type}
                  onChange={e => setPayment(p => ({...p, type: e.target.value}))}>
                  {PAYMENT_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Amount</label>
                <input className="input" type="number" step="0.01"
                  value={payment.amount}
                  onChange={e => setPayment(p => ({...p, amount: e.target.value}))} />
              </div>
            </div>
            <button type="submit" disabled={busy || !selected} className="btn-primary w-full py-3">
              {busy ? 'Issuing…' : '↩️ Issue Credit Note'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function CreditNotesPage() {
  return <AppLayout><CreditNotesInner /></AppLayout>;
}
