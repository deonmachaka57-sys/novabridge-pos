'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

const CURRENCIES = ['USD','ZWG'];
const PAYMENT_TYPES = ['Cash','Card','MobileWallet','BankTransfer','Credit','Other'];

// Fallback used only when the device has no applicable_taxes from ZIMRA yet
const FALLBACK_TAX_PRESETS = [
  { label: '15% VAT', taxID: 1, taxPercent: 15,   taxCode: 'C' },
  { label: '0% VAT',  taxID: 2, taxPercent: 0,    taxCode: 'B' },
  { label: 'Exempt',  taxID: 3, taxPercent: null,  taxCode: 'D' },
];

/** Convert a raw ZIMRA applicableTaxes entry into a UI-friendly preset object */
function taxEntryToPreset(t) {
  const pct = t.taxPercent ?? t.taxRate ?? null;
  const label = pct === null || pct === 0
    ? (pct === 0 ? `0% ${t.taxCode}` : `Exempt (${t.taxCode})`)
    : `${pct}% ${t.taxCode}`;
  return {
    label,
    taxID:      t.taxID      ?? t.id,
    taxPercent: pct,
    taxCode:    t.taxCode    ?? t.code,
  };
}

function newLine(taxPresets) {
  const preset = (taxPresets || FALLBACK_TAX_PRESETS)[0];
  return { id: Date.now(), name:'', qty:1, price:'', taxPreset: preset, hsCode:'' };
}
function calcLine(line) {
  return Math.round((parseFloat(line.price)||0) * (parseFloat(line.qty)||0) * 100) / 100;
}
function calcTax(total, taxPercent) {
  if (!taxPercent) return 0;
  return Math.round(total * taxPercent / (100 + taxPercent) * 100) / 100;
}

function POSInner() {
  const { apiFetch }              = useAuth();
  const [devices, setDevices]     = useState([]);
  const [deviceId, setDeviceId]   = useState('');
  const [currency, setCurrency]   = useState('USD');
  const [taxPresets, setTaxPresets] = useState(FALLBACK_TAX_PRESETS);
  // invoiceNo is assigned server-side — sequential per device, persisted in DB
  const [lines, setLines]         = useState([newLine(FALLBACK_TAX_PRESETS)]);
  const [payments, setPayments]   = useState([{ type:'Cash', amount:'' }]);
  const [busy, setBusy]           = useState(false);
  const [result, setResult]       = useState(null);
  const [error, setError]         = useState('');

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
  }, []);

  // When the user switches device, reload that device's tax presets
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
      // Reset lines so existing lines use the new first preset
      setLines([newLine(presets)]);
    } else {
      setTaxPresets(FALLBACK_TAX_PRESETS);
    }
  }

  function updateLine(id, field, value) {
    setLines(ls => ls.map(l => l.id === id ? { ...l, [field]: value } : l));
  }
  function removeLine(id) { setLines(ls => ls.filter(l => l.id !== id)); }

  const lineData = lines.map(l => ({
    ...l, total: calcLine(l),
    taxAmount: calcTax(calcLine(l), l.taxPreset.taxPercent),
  }));

  const taxMap = {};
  lineData.forEach(l => {
    const key = `${l.taxPreset.taxCode}|${l.taxPreset.taxPercent ?? ''}|${l.taxPreset.taxID}`;
    if (!taxMap[key]) taxMap[key] = { ...l.taxPreset, salesTotal: 0, taxTotal: 0 };
    taxMap[key].salesTotal += l.total;
    taxMap[key].taxTotal   += l.taxAmount;
  });

  const receiptTotal = lineData.reduce((s, l) => s + l.total, 0);
  const totalTax     = lineData.reduce((s, l) => s + l.taxAmount, 0);
  const paymentTotal = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);

  async function handleSubmit() {
    setError(''); setBusy(true);
    try {
      if (!deviceId) throw new Error('Select a device first');
      if (lines.some(l => !l.name || !l.price)) throw new Error('Fill in all line items');
      if (Math.abs(paymentTotal - receiptTotal) > 0.01) throw new Error('Payment does not match total');

      const receipt = {
        receiptType:              'FiscalInvoice',
        receiptCurrency:          currency,
        receiptDate:              (() => { const d = new Date(); d.setMinutes(d.getMinutes() + d.getTimezoneOffset() + 120); return d.toISOString().slice(0,19); })(),
        // invoiceNo assigned sequentially by server — not sent from client
        receiptLinesTaxInclusive: true,
        receiptLines: lineData.map((l, i) => ({
          receiptLineType:     'Sale',
          receiptLineNo:       i + 1,
          receiptLineName:     l.name,
          receiptLinePrice:    parseFloat(l.price),
          receiptLineQuantity: parseFloat(l.qty),
          receiptLineTotal:    l.total,
          taxID:               l.taxPreset.taxID,
          taxPercent:          l.taxPreset.taxPercent,
          taxCode:             l.taxPreset.taxCode,
          ...(l.hsCode ? { receiptLineHSCode: l.hsCode } : {}),
        })),
        receiptTaxes: Object.values(taxMap).map(t => ({
          taxID:              t.taxID,
          taxCode:            t.taxCode,
          taxPercent:         t.taxPercent,
          taxAmount:          Math.round(t.taxTotal * 100) / 100,
          salesAmountWithTax: Math.round(t.salesTotal * 100) / 100,
        })),
        receiptPayments: payments
          .filter(p => parseFloat(p.amount) > 0)
          .map(p => ({ moneyTypeCode: p.type, paymentAmount: parseFloat(p.amount) })),
        receiptTotal: Math.round(receiptTotal * 100) / 100,
      };

      const res = await apiFetch('/api/fiscal/receipt', {
        method: 'POST',
        body: JSON.stringify({ deviceId, receipt }),
      });
      if (!res?.success) throw new Error(res?.message || 'Submission failed');
      setResult(res.data);
      setLines([newLine(taxPresets)]);
      setPayments([{ type:'Cash', amount:'' }]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (result) return (
    <div className="p-8 max-w-lg mx-auto">
      <div className="card text-center">
        <div className="text-5xl mb-3">✅</div>
        <h2 className="text-xl font-bold text-green-700">Receipt Submitted!</h2>
        <p className="text-gray-500 text-sm mt-1">Invoice No: <strong>{result.invoiceNo}</strong></p>
        <p className="text-gray-500 text-sm">ZIMRA Receipt ID: <strong>{result.receiptID ?? 'Pending'}</strong></p>
        {result.qrCode && (
          <div className="mt-4 p-4 bg-gray-50 rounded-lg text-left">
            <p className="text-xs text-gray-500 mb-1">Verification Code</p>
            <p className="font-mono font-bold text-lg tracking-widest text-brand-700">
              {result.qrCode?.slice(-19).match(/.{1,4}/g)?.join('-')}
            </p>
            <p className="text-xs text-gray-400 mt-2 break-all">{result.qrCode}</p>
          </div>
        )}
        <div className="flex gap-3 mt-6">
          <button onClick={() => window.print()} className="btn-secondary flex-1">🖨️ Print</button>
          <button onClick={() => setResult(null)} className="btn-primary flex-1">New Receipt</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Point of Sale</h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="card space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="label">Device</label>
                <select className="input" value={deviceId} onChange={e => setDeviceId(e.target.value)}>
                  {devices.length === 0 && <option value="">No devices</option>}
                  {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Invoice No</label>
                <div className="input bg-gray-50 text-gray-400 text-sm">Auto-assigned</div>
              </div>
              <div>
                <label className="label">Currency</label>
                <select className="input" value={currency} onChange={e => setCurrency(e.target.value)}>
                  {CURRENCIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 className="font-semibold mb-4">Line Items</h2>
            <div className="space-y-3">
              {lines.map(line => (
                <div key={line.id} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-4">
                    <label className="label text-xs">Description</label>
                    <input className="input" placeholder="Item name"
                      value={line.name} onChange={e => updateLine(line.id,'name',e.target.value)} />
                  </div>
                  <div className="col-span-2">
                    <label className="label text-xs">Qty</label>
                    <input className="input" type="number" min="0.001" step="any"
                      value={line.qty} onChange={e => updateLine(line.id,'qty',e.target.value)} />
                  </div>
                  <div className="col-span-2">
                    <label className="label text-xs">Price</label>
                    <input className="input" type="number" min="0" step="0.01" placeholder="0.00"
                      value={line.price} onChange={e => updateLine(line.id,'price',e.target.value)} />
                  </div>
                  <div className="col-span-2">
                    <label className="label text-xs">Tax</label>
                    <select className="input" value={line.taxPreset.label}
                      onChange={e => updateLine(line.id,'taxPreset', taxPresets.find(t => t.label === e.target.value))}>
                      {taxPresets.map(t => <option key={t.label}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="col-span-1 text-right">
                    <p className="text-xs text-gray-400 mb-1">Total</p>
                    <p className="font-medium text-sm">{calcLine(line).toFixed(2)}</p>
                  </div>
                  <div className="col-span-1 flex justify-end pb-1">
                    <button onClick={() => removeLine(line.id)}
                      className="text-red-400 hover:text-red-600 text-lg">×</button>
                  </div>
                </div>
              ))}
            </div>
            <button onClick={() => setLines(ls => [...ls, newLine(taxPresets)])}
              className="mt-4 text-sm text-brand-500 hover:text-brand-700 font-medium">
              + Add line
            </button>
          </div>

          <div className="card">
            <h2 className="font-semibold mb-4">Payment</h2>
            {payments.map((p, i) => (
              <div key={i} className="flex gap-3 mb-3">
                <select className="input" value={p.type}
                  onChange={e => setPayments(ps => ps.map((x,j) => j===i ? {...x,type:e.target.value} : x))}>
                  {PAYMENT_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
                <input className="input" type="number" min="0" step="0.01" placeholder="0.00"
                  value={p.amount}
                  onChange={e => setPayments(ps => ps.map((x,j) => j===i ? {...x,amount:e.target.value} : x))} />
                {payments.length > 1 && (
                  <button onClick={() => setPayments(ps => ps.filter((_,j) => j!==i))}
                    className="text-red-400 hover:text-red-600 text-xl">×</button>
                )}
              </div>
            ))}
            <button onClick={() => setPayments(ps => [...ps, { type:'Cash', amount:'' }])}
              className="text-sm text-brand-500 hover:text-brand-700 font-medium">
              + Add payment method
            </button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card sticky top-6">
            <h2 className="font-semibold mb-4">Summary</h2>
            {Object.values(taxMap).map(t => (
              <div key={`${t.taxCode}${t.taxPercent}`} className="flex justify-between text-sm mb-1">
                <span className="text-gray-500">{t.label}</span>
                <span>{t.salesTotal.toFixed(2)}</span>
              </div>
            ))}
            <div className="border-t my-3" />
            <div className="flex justify-between text-sm mb-1">
              <span className="text-gray-500">VAT</span>
              <span>{totalTax.toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold text-lg mt-2">
              <span>Total {currency}</span>
              <span>{receiptTotal.toFixed(2)}</span>
            </div>
            <div className={`flex justify-between text-sm mt-1 ${Math.abs(paymentTotal - receiptTotal) > 0.01 ? 'text-red-500' : 'text-green-600'}`}>
              <span>Paid</span>
              <span>{paymentTotal.toFixed(2)}</span>
            </div>
            {error && (
              <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-xs">{error}</div>
            )}
            <button
              onClick={handleSubmit}
              disabled={busy || Math.abs(paymentTotal - receiptTotal) > 0.01}
              className="btn-primary w-full mt-6 py-3 text-base">
              {busy ? 'Submitting to ZIMRA…' : '🧾 Issue Receipt'}
            </button>
            <p className="text-center text-xs text-gray-400 mt-3">Receipt will be signed & submitted to ZIMRA</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function POSPage() {
  return (
    <AppLayout>
      <POSInner />
    </AppLayout>
  );
}
