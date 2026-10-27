'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

// ── Mini horizontal bar chart ─────────────────────────────────────────────────
function HBar({ data, colorFn }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  return (
    <div className="space-y-2 mt-2">
      {data.map((d, i) => (
        <div key={i}>
          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
            <span className="font-medium">{d.label}</span>
            <span>{d.value} · {((d.value / total) * 100).toFixed(0)}%</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2.5">
            <div
              className={`h-2.5 rounded-full transition-all duration-500 ${colorFn(i)}`}
              style={{ width: `${(d.value / total) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function HBarAmount({ data, colorFn }) {
  const max = Math.max(...data.map(d => Math.abs(d.value)), 1);
  return (
    <div className="space-y-2 mt-2">
      {data.map((d, i) => (
        <div key={i}>
          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
            <span className="font-medium">{d.label}</span>
            <span className={d.value < 0 ? 'text-red-500' : ''}>{d.value.toFixed(2)}</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-2.5">
            <div
              className={`h-2.5 rounded-full transition-all duration-500 ${colorFn(i)}`}
              style={{ width: `${(Math.abs(d.value) / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Reports inner ─────────────────────────────────────────────────────────────
function ReportsInner() {
  const { apiFetch }              = useAuth();
  const [devices,  setDevices]    = useState([]);
  const [deviceId, setDeviceId]   = useState('');
  const [day,      setDay]        = useState(null);
  const [receipts, setReceipts]   = useState([]);
  const [loading,  setLoading]    = useState(true);
  const printRef = useRef();

  // ── Filters ────────────────────────────────────────────────────────────────
  const [filterType,       setFilterType]       = useState('all');
  const [filterPayment,    setFilterPayment]    = useState('all');
  const [filterCurrency,   setFilterCurrency]   = useState('all');
  const [filterDateFrom,   setFilterDateFrom]   = useState('');
  const [filterDateTo,     setFilterDateTo]     = useState('');
  const [filterMinAmount,  setFilterMinAmount]  = useState('');
  const [filterMaxAmount,  setFilterMaxAmount]  = useState('');
  const [filterReceiptNo,  setFilterReceiptNo]  = useState('');
  const [showFilters,      setShowFilters]      = useState(false);

  useEffect(() => {
    apiFetch('/api/devices').then(res => {
      if (res?.data?.length) {
        setDevices(res.data);
        setDeviceId(res.data[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!deviceId) return;
    loadReport();
  }, [deviceId]);

  async function loadReport() {
    setLoading(true);
    const [dayRes, recRes] = await Promise.all([
      apiFetch(`/api/fiscal/day?deviceId=${deviceId}`),
      apiFetch(`/api/fiscal/receipt?limit=500`),
    ]);
    if (dayRes?.data) setDay(dayRes.data);
    if (recRes?.data) setReceipts(recRes.data.receipts || []);
    setLoading(false);
  }

  function resetFilters() {
    setFilterType('all');
    setFilterPayment('all');
    setFilterCurrency('all');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterMinAmount('');
    setFilterMaxAmount('');
    setFilterReceiptNo('');
  }

  // ── Filtered receipts ──────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return receipts.filter(r => {
      if (filterType !== 'all' && r.receipt_type !== filterType) return false;
      if (filterCurrency !== 'all' && r.receipt_currency !== filterCurrency) return false;
      if (filterDateFrom && new Date(r.receipt_date) < new Date(filterDateFrom)) return false;
      if (filterDateTo) {
        const to = new Date(filterDateTo); to.setHours(23, 59, 59);
        if (new Date(r.receipt_date) > to) return false;
      }
      if (filterMinAmount !== '' && parseFloat(r.receipt_total) < parseFloat(filterMinAmount)) return false;
      if (filterMaxAmount !== '' && parseFloat(r.receipt_total) > parseFloat(filterMaxAmount)) return false;
      if (filterReceiptNo && !r.invoice_no?.toLowerCase().includes(filterReceiptNo.toLowerCase())) return false;
      if (filterPayment !== 'all') {
        const methods = (r.receipt_payments || []).map(p => p.moneyTypeCode);
        if (!methods.includes(filterPayment)) return false;
      }
      return true;
    });
  }, [receipts, filterType, filterPayment, filterCurrency, filterDateFrom, filterDateTo, filterMinAmount, filterMaxAmount, filterReceiptNo]);

  const isOpen      = day?.status === 'FiscalDayOpened';
  const reportType  = isOpen ? 'X REPORT' : 'Z REPORT';

  const invoices    = filtered.filter(r => r.receipt_type === 'FiscalInvoice');
  const creditNotes = filtered.filter(r => r.receipt_type === 'CreditNote');
  const debitNotes  = filtered.filter(r => r.receipt_type === 'DebitNote');

  const totalSales   = invoices.reduce((s, r)    => s + parseFloat(r.receipt_total || 0), 0);
  const totalCredits = creditNotes.reduce((s, r) => s + parseFloat(r.receipt_total || 0), 0);
  const totalDebits  = debitNotes.reduce((s, r)  => s + parseFloat(r.receipt_total || 0), 0);
  const netTotal     = totalSales + totalCredits + totalDebits;

  // Tax breakdown
  const taxBreakdown = {};
  filtered.forEach(r => {
    (r.receipt_taxes || []).forEach(t => {
      const key = `${t.taxCode || ''}|${t.taxPercent ?? 'Exempt'}|${t.taxID}`;
      if (!taxBreakdown[key]) {
        taxBreakdown[key] = {
          taxCode: t.taxCode,
          taxPercent: t.taxPercent,
          taxName: t.taxPercent !== null && t.taxPercent !== undefined
            ? `VAT ${t.taxPercent}%` : 'Exempt',
          netAmount: 0, taxAmount: 0, grossAmount: 0,
        };
      }
      taxBreakdown[key].grossAmount += parseFloat(t.salesAmountWithTax || 0);
      taxBreakdown[key].taxAmount   += parseFloat(t.taxAmount || 0);
      taxBreakdown[key].netAmount   += parseFloat(t.salesAmountWithTax || 0) - parseFloat(t.taxAmount || 0);
    });
  });

  // Payment breakdown
  const paymentBreakdown = {};
  filtered.forEach(r => {
    (r.receipt_payments || []).forEach(p => {
      const type = p.moneyTypeCode || 'Other';
      if (!paymentBreakdown[type]) paymentBreakdown[type] = 0;
      paymentBreakdown[type] += parseFloat(p.paymentAmount || 0);
    });
  });

  const currencies    = [...new Set(receipts.map(r => r.receipt_currency))];
  const paymentTypes  = [...new Set(receipts.flatMap(r => (r.receipt_payments || []).map(p => p.moneyTypeCode)))].filter(Boolean);
  const barColors     = ['bg-blue-400','bg-green-400','bg-yellow-400','bg-purple-400','bg-red-400','bg-indigo-400'];
  const activeFilters = [filterType !== 'all', filterPayment !== 'all', filterCurrency !== 'all',
    filterDateFrom, filterDateTo, filterMinAmount, filterMaxAmount, filterReceiptNo].filter(Boolean).length;

  if (loading) return <div className="p-8 text-center text-gray-400">Loading report…</div>;

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold">
            {reportType}
            <span className={`ml-3 badge text-sm ${isOpen ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'}`}>
              {isOpen ? 'Mid-day Snapshot' : 'Final Report'}
            </span>
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            Fiscal Day #{day?.fiscal_day_no} ·{' '}
            {day?.opened_at ? `Opened ${new Date(day.opened_at).toLocaleString()}` : 'Not started'}
            {day?.closed_at ? ` · Closed ${new Date(day.closed_at).toLocaleString()}` : ''}
          </p>
        </div>
        <div className="flex gap-3">
          {devices.length > 1 && (
            <select className="input w-auto" value={deviceId} onChange={e => setDeviceId(e.target.value)}>
              {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
            </select>
          )}
          <button onClick={loadReport} className="btn-secondary">↻ Refresh</button>
          <button onClick={() => window.print()} className="btn-primary">🖨️ Print {reportType}</button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="card mb-5 print:hidden">
        <div className="flex items-center justify-between">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2 text-sm font-medium text-gray-700 hover:text-brand-600"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2a1 1 0 01-.293.707L13 13.414V19a1 1 0 01-.553.894l-4 2A1 1 0 017 21v-7.586L3.293 6.707A1 1 0 013 6V4z" />
            </svg>
            Filters
            {activeFilters > 0 && (
              <span className="ml-1 px-1.5 py-0.5 bg-brand-100 text-brand-700 rounded-full text-xs">
                {activeFilters}
              </span>
            )}
          </button>
          <div className="flex items-center gap-3 text-sm text-gray-500">
            <span>Showing <strong>{filtered.length}</strong> of <strong>{receipts.length}</strong> receipts</span>
            {activeFilters > 0 && (
              <button onClick={resetFilters} className="text-red-500 hover:underline text-xs">
                Clear filters
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="mt-4 pt-4 border-t grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Receipt Type</label>
              <select className="input w-full text-sm" value={filterType} onChange={e => setFilterType(e.target.value)}>
                <option value="all">All Types</option>
                <option value="FiscalInvoice">Invoices</option>
                <option value="CreditNote">Credit Notes</option>
                <option value="DebitNote">Debit Notes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Payment Method</label>
              <select className="input w-full text-sm" value={filterPayment} onChange={e => setFilterPayment(e.target.value)}>
                <option value="all">All Methods</option>
                {paymentTypes.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Currency</label>
              <select className="input w-full text-sm" value={filterCurrency} onChange={e => setFilterCurrency(e.target.value)}>
                <option value="all">All Currencies</option>
                {currencies.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Invoice / Receipt No</label>
              <input className="input w-full text-sm" placeholder="Search…"
                value={filterReceiptNo} onChange={e => setFilterReceiptNo(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date From</label>
              <input type="date" className="input w-full text-sm"
                value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date To</label>
              <input type="date" className="input w-full text-sm"
                value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Min Amount</label>
              <input type="number" className="input w-full text-sm" placeholder="0.00"
                value={filterMinAmount} onChange={e => setFilterMinAmount(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Max Amount</label>
              <input type="number" className="input w-full text-sm" placeholder="Any"
                value={filterMaxAmount} onChange={e => setFilterMaxAmount(e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {/* Report content */}
      <div ref={printRef} className="space-y-4 print:space-y-6">

        {/* Summary cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Invoices</p>
            <p className="text-3xl font-bold text-green-600">{invoices.length}</p>
            <p className="text-sm text-gray-500 mt-1">{receipts[0]?.receipt_currency || 'USD'} {totalSales.toFixed(2)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Credit Notes</p>
            <p className="text-3xl font-bold text-red-500">{creditNotes.length}</p>
            <p className="text-sm text-gray-500 mt-1">{receipts[0]?.receipt_currency || 'USD'} {totalCredits.toFixed(2)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Debit Notes</p>
            <p className="text-3xl font-bold text-yellow-600">{debitNotes.length}</p>
            <p className="text-sm text-gray-500 mt-1">{receipts[0]?.receipt_currency || 'USD'} {totalDebits.toFixed(2)}</p>
          </div>
          <div className="card text-center border-2 border-brand-200">
            <p className="text-xs text-gray-500 mb-1">Net Total</p>
            <p className="text-3xl font-bold text-brand-600">{filtered.length}</p>
            <p className="text-sm font-semibold text-brand-700 mt-1">{receipts[0]?.receipt_currency || 'USD'} {netTotal.toFixed(2)}</p>
          </div>
        </div>

        {/* Distribution charts row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card">
            <h2 className="font-semibold mb-2 text-gray-900 text-sm">Receipt Types Distribution</h2>
            <HBar
              data={[
                { label: 'Fiscal Invoices', value: invoices.length },
                { label: 'Credit Notes',    value: creditNotes.length },
                { label: 'Debit Notes',     value: debitNotes.length },
              ]}
              colorFn={i => ['bg-green-400','bg-red-400','bg-yellow-400'][i]}
            />
          </div>
          <div className="card">
            <h2 className="font-semibold mb-2 text-gray-900 text-sm">Payment Methods Distribution</h2>
            {Object.keys(paymentBreakdown).length === 0 ? (
              <p className="text-gray-400 text-xs mt-4">No payment data</p>
            ) : (
              <HBarAmount
                data={Object.entries(paymentBreakdown).map(([label, value]) => ({ label, value }))}
                colorFn={i => barColors[i % barColors.length]}
              />
            )}
          </div>
        </div>

        {/* Tax breakdown */}
        <div className="card">
          <h2 className="font-semibold mb-4 text-gray-900">Daily Totals by Tax</h2>
          {Object.keys(taxBreakdown).length === 0 ? (
            <p className="text-gray-400 text-sm">No tax data</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="pb-3 font-medium">Tax</th>
                  <th className="pb-3 font-medium">Code</th>
                  <th className="pb-3 font-medium text-right">Net Amount</th>
                  <th className="pb-3 font-medium text-right">Tax Amount</th>
                  <th className="pb-3 font-medium text-right">Gross Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Object.values(taxBreakdown).map((t, i) => (
                  <tr key={i} className="hover:bg-gray-50">
                    <td className="py-3 font-medium">{t.taxName}</td>
                    <td className="py-3">
                      <span className="badge bg-gray-100 text-gray-600">{t.taxCode || '—'}</span>
                    </td>
                    <td className="py-3 text-right">{t.netAmount.toFixed(2)}</td>
                    <td className="py-3 text-right font-medium text-brand-600">{t.taxAmount.toFixed(2)}</td>
                    <td className="py-3 text-right font-bold">{t.grossAmount.toFixed(2)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold bg-gray-50">
                  <td className="py-3" colSpan={2}>Total</td>
                  <td className="py-3 text-right">{Object.values(taxBreakdown).reduce((s,t)=>s+t.netAmount,0).toFixed(2)}</td>
                  <td className="py-3 text-right text-brand-600">{Object.values(taxBreakdown).reduce((s,t)=>s+t.taxAmount,0).toFixed(2)}</td>
                  <td className="py-3 text-right">{Object.values(taxBreakdown).reduce((s,t)=>s+t.grossAmount,0).toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Payment breakdown */}
        <div className="card">
          <h2 className="font-semibold mb-4 text-gray-900">Payment Methods</h2>
          {Object.keys(paymentBreakdown).length === 0 ? (
            <p className="text-gray-400 text-sm">No payment data</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="pb-3 font-medium">Payment Method</th>
                  <th className="pb-3 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {Object.entries(paymentBreakdown).map(([type, amount]) => (
                  <tr key={type} className="hover:bg-gray-50">
                    <td className="py-3 font-medium">{type}</td>
                    <td className="py-3 text-right font-medium">
                      <span className={amount < 0 ? 'text-red-500' : ''}>{amount.toFixed(2)}</span>
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold bg-gray-50">
                  <td className="py-3">Total</td>
                  <td className="py-3 text-right">
                    {Object.values(paymentBreakdown).reduce((s,a)=>s+a,0).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Transaction list */}
        <div className="card">
          <h2 className="font-semibold mb-4 text-gray-900">All Transactions</h2>
          {filtered.length === 0 ? (
            <p className="text-gray-400 text-sm text-center py-8">No transactions match the current filters</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="pb-3 font-medium">#</th>
                  <th className="pb-3 font-medium">Invoice No</th>
                  <th className="pb-3 font-medium">Type</th>
                  <th className="pb-3 font-medium">Currency</th>
                  <th className="pb-3 font-medium text-right">Total</th>
                  <th className="pb-3 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((r, i) => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="py-2 text-gray-400">{i + 1}</td>
                    <td className="py-2 font-mono text-xs">{r.invoice_no}</td>
                    <td className="py-2">
                      <span className={`badge ${
                        r.receipt_type === 'FiscalInvoice' ? 'bg-green-100 text-green-700' :
                        r.receipt_type === 'CreditNote'    ? 'bg-red-100 text-red-700' :
                        'bg-yellow-100 text-yellow-700'}`}>
                        {r.receipt_type === 'FiscalInvoice' ? 'Invoice' :
                         r.receipt_type === 'CreditNote'    ? 'Credit'  : 'Debit'}
                      </span>
                    </td>
                    <td className="py-2">{r.receipt_currency}</td>
                    <td className={`py-2 text-right font-medium ${parseFloat(r.receipt_total) < 0 ? 'text-red-500' : ''}`}>
                      {parseFloat(r.receipt_total).toFixed(2)}
                    </td>
                    <td className="py-2 text-gray-400">{new Date(r.receipt_date).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Report footer */}
        <div className="card bg-gray-50 text-center text-xs text-gray-400 space-y-1">
          <p className="font-semibold text-gray-600">{reportType} — Fiscal Day #{day?.fiscal_day_no}</p>
          {activeFilters > 0 && <p className="text-yellow-600">⚠ Filters active — showing {filtered.length} of {receipts.length} receipts</p>}
          <p>Generated: {new Date().toLocaleString()}</p>
          <p>Novabridge POS · ZIMRA Compliant Fiscalisation System</p>
        </div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  return <AppLayout><ReportsInner /></AppLayout>;
}
