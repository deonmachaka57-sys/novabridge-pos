'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

const PAYMENT_TYPES = ['Cash','Card','MobileWallet','BankTransfer','Credit','Other'];

// Fallback tax presets — replaced with device's applicable_taxes once loaded
const FALLBACK_TAX_PRESETS = [
  { label: '15% VAT', taxID: 1, taxPercent: 15,   taxCode: 'C' },
  { label: '0% VAT',  taxID: 2, taxPercent: 0,    taxCode: 'B' },
  { label: 'Exempt',  taxID: 3, taxPercent: null,  taxCode: 'D' },
];

function taxEntryToPreset(t) {
  const pct = t.taxPercent ?? t.taxRate ?? null;
  const label = pct === null || pct === 0
    ? (pct === 0 ? `0% ${t.taxCode}` : `Exempt (${t.taxCode})`)
    : `${pct}% ${t.taxCode}`;
  return { label, taxID: t.taxID ?? t.id, taxPercent: pct, taxCode: t.taxCode ?? t.code };
}

function emptyLine(presets) {
  const p = (presets || FALLBACK_TAX_PRESETS)[0];
  return { name:'', amount:'', taxID: p.taxID, taxPercent: p.taxPercent, taxCode: p.taxCode, taxLabel: p.label };
}

function DebitNotesInner() {
  const { apiFetch }              = useAuth();
  const [receipts, setReceipts]   = useState([]);
  const [selected, setSelected]   = useState(null);
  const [devices,  setDevices]    = useState([]);
  const [deviceId, setDeviceId]   = useState('');
  const [notes,    setNotes]      = useState('');
  const [taxPresets, setTaxPresets] = useState(FALLBACK_TAX_PRESETS);
  const [lines,    setLines]      = useState([emptyLine(FALLBACK_TAX_PRESETS)]);
  const [payment,  setPayment]    = useState({ type:'Cash', amount:'' });
  const [busy,     setBusy]       = useState(false);
  const [error,    setError]      = useState('');
  const [result,   setResult]     = useState(null);
  const [search,   setSearch]     = useState('');
  const [loading,  setLoading]    = useState(true);

  useEffect(() => {
    apiFetch('/api/devices').then(res => {
      if (res?.data) {
        setDevices(res.data);
        if (res.data[0]) {
          setDeviceId(res.data[0].id);
          applyDeviceTaxPresets(res.data[0]);
        }
      }
    });
    loadReceipts();
  }, []);

  useEffect(() => {
    if (!deviceId) return;
    const dev = devices.find(d => d.id === deviceId);
    if (dev) applyDeviceTaxPresets(dev);
  }, [deviceId]);

  function applyDeviceTaxPresets(dev) {
    const raw = dev?.applicable_taxes;
    if (Array.isArray(raw) && raw.length > 0) {
      const presets = raw.map(taxEntryToPreset);
      setTaxPresets(presets);
      setLines([emptyLine(presets)]);
    } else {
      setTaxPresets(FALLBACK_TAX_PRESETS);
    }
  }

  async function loadReceipts() {
    setLoading(true);
    const res = await apiFetch('/api/fiscal/receipt?limit=50');
    if (res?.data) setReceipts(res.data.receipts?.filter(r => r.receipt_type === 'FiscalInvoice') || []);
    setLoading(false);
  }

  const filtered = receipts.filter(r =>
    r.invoice_no.toLowerCase().includes(search.toLowerCase())
  );

  const totalAmount = lines.reduce((s, l) => s + (parseFloat(l.amount) || 0), 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selected) return setError('Select an invoice to debit');
    if (!notes)    return setError('Notes are required for debit notes');
    setBusy(true); setError('');

    try {
      const receiptLines = lines.map((l, i) => ({
        receiptLineType:     'Sale',
        receiptLineNo:       i + 1,
        receiptLineName:     l.name,
        receiptLineQuantity: 1,
        receiptLineTotal:    parseFloat(l.amount),
        taxID:               l.taxID,
        taxPercent:          l.taxPercent,
        taxCode:             l.taxCode,
      }));

      // Group taxes
      const taxMap = {};
      lines.forEach(l => {
        const key = `${l.taxCode}|${l.taxPercent}|${l.taxID}`;
        if (!taxMap[key]) taxMap[key] = { taxID: l.taxID, taxCode: l.taxCode, taxPercent: l.taxPercent, salesTotal: 0 };
        taxMap[key].salesTotal += parseFloat(l.amount) || 0;
      });

      const receiptTaxes = Object.values(taxMap).map(t => {
        const tax = t.taxPercent ? Math.round(t.salesTotal * t.taxPercent / (100 + t.taxPercent) * 100) / 100 : 0;
        return { taxID: t.taxID, taxCode: t.taxCode, taxPercent: t.taxPercent, taxAmount: tax, salesAmountWithTax: t.salesTotal };
      });

      const receipt = {
        receiptType:              'DebitNote',
        receiptCurrency:          selected.receipt_currency,
        receiptDate:              (() => { const d = new Date(); d.setMinutes(d.getMinutes() + d.getTimezoneOffset() + 120); return d.toISOString().slice(0,19); })(),
        // invoiceNo assigned sequentially by server — not sent from client
        receiptNotes:             notes,
        creditDebitNote:          { receiptID: selected.id },
        receiptLinesTaxInclusive: true,
        receiptLines,
        receiptTaxes,
        receiptPayments: [{ moneyTypeCode: payment.type, paymentAmount: parseFloat(payment.amount) || totalAmount }],
        receiptTotal:    totalAmount,
      };

      const res = await apiFetch('/api/fiscal/receipt', {
        method: 'POST',
        body: JSON.stringify({ deviceId, receipt }),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      setResult(res.data);
      setSelected(null);
      setNotes('');
      setLines([emptyLine(taxPresets)]);
      loadReceipts();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  if (result) return (
    <div className="p-8 max-w-lg mx-auto">
      <div className="card text-center">
        <div className="text-5xl mb-3">✅</div>
        <h2 className="text-xl font-bold text-green-700">Debit Note Issued!</h2>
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
        <h1 className="text-2xl font-bold">Debit Notes</h1>
        <p className="text-gray-500 text-sm mt-1">Issue a debit note against an existing invoice</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: select invoice */}
        <div className="card">
          <h2 className="font-semibold mb-4">Select Original Invoice</h2>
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
                  onClick={() => setSelected(r)}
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

        {/* Right: debit note form */}
        <div className="card">
          <h2 className="font-semibold mb-4">Debit Note Details</h2>
          {selected ? (
            <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm">
              <p className="text-yellow-700 font-medium">Debiting: {selected.invoice_no}</p>
              <p className="text-yellow-500 text-xs mt-0.5">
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
              <textarea className="input" rows={2} required
                placeholder="Reason for debit note"
                value={notes} onChange={e => setNotes(e.target.value)} />
            </div>

            {/* Additional charge lines */}
            <div>
              <label className="label">Additional Charges</label>
              {lines.map((l, i) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input className="input flex-1" placeholder="Description" required
                    value={l.name} onChange={e => setLines(ls => ls.map((x,j) => j===i ? {...x,name:e.target.value} : x))} />
                  <input className="input w-24" type="number" step="0.01" placeholder="Amount" required
                    value={l.amount} onChange={e => setLines(ls => ls.map((x,j) => j===i ? {...x,amount:e.target.value} : x))} />
                  <select className="input w-32"
                    value={l.taxLabel || taxPresets[0]?.label}
                    onChange={e => {
                      const preset = taxPresets.find(t => t.label === e.target.value) || taxPresets[0];
                      setLines(ls => ls.map((x,j) => j===i
                        ? {...x, taxLabel: preset.label, taxID: preset.taxID, taxPercent: preset.taxPercent, taxCode: preset.taxCode}
                        : x));
                    }}>
                    {taxPresets.map(t => <option key={t.label}>{t.label}</option>)}
                  </select>
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines(ls => ls.filter((_,j) => j!==i))}
                      className="text-red-400 hover:text-red-600 text-xl">×</button>
                  )}
                </div>
              ))}
              <button type="button" onClick={() => setLines(ls => [...ls, emptyLine(taxPresets)])}
                className="text-sm text-brand-500 hover:text-brand-700 font-medium">+ Add line</button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Payment Method</label>
                <select className="input" value={payment.type}
                  onChange={e => setPayment(p => ({...p, type: e.target.value}))}>
                  {PAYMENT_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Total: {totalAmount.toFixed(2)}</label>
                <input className="input" type="number" step="0.01" placeholder={totalAmount.toFixed(2)}
                  value={payment.amount}
                  onChange={e => setPayment(p => ({...p, amount: e.target.value}))} />
              </div>
            </div>

            <button type="submit" disabled={busy || !selected} className="btn-primary w-full py-3">
              {busy ? 'Issuing…' : '↪️ Issue Debit Note'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function DebitNotesPage() {
  return <AppLayout><DebitNotesInner /></AppLayout>;
}
