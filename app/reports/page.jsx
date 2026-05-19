'use client';
import { useState, useEffect, useRef } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function ReportsInner() {
  const { apiFetch }              = useAuth();
  const [devices,  setDevices]    = useState([]);
  const [deviceId, setDeviceId]   = useState('');
  const [day,      setDay]        = useState(null);
  const [receipts, setReceipts]   = useState([]);
  const [loading,  setLoading]    = useState(true);
  const printRef = useRef();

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
      apiFetch(`/api/fiscal/receipt?limit=200`),
    ]);
    if (dayRes?.data) setDay(dayRes.data);
    if (recRes?.data) setReceipts(recRes.data.receipts || []);
    setLoading(false);
  }

  const isOpen   = day?.status === 'FiscalDayOpened';
  const reportType = isOpen ? 'X REPORT' : 'Z REPORT';

  // ── Calculations ────────────────────────────────────────────────────────────
  const invoices    = receipts.filter(r => r.receipt_type === 'FiscalInvoice');
  const creditNotes = receipts.filter(r => r.receipt_type === 'CreditNote');
  const debitNotes  = receipts.filter(r => r.receipt_type === 'DebitNote');

  const totalSales   = invoices.reduce((s, r)    => s + parseFloat(r.receipt_total || 0), 0);
  const totalCredits = creditNotes.reduce((s, r) => s + parseFloat(r.receipt_total || 0), 0);
  const totalDebits  = debitNotes.reduce((s, r)  => s + parseFloat(r.receipt_total || 0), 0);
  const netTotal     = totalSales + totalCredits + totalDebits;

  // Tax breakdown
  const taxBreakdown = {};
  receipts.forEach(r => {
    (r.receipt_taxes || []).forEach(t => {
      const key = `${t.taxCode || ''}|${t.taxPercent ?? 'Exempt'}|${t.taxID}`;
      if (!taxBreakdown[key]) {
        taxBreakdown[key] = {
          taxCode:    t.taxCode,
          taxPercent: t.taxPercent,
          taxName:    t.taxPercent !== null && t.taxPercent !== undefined
                      ? `VAT ${t.taxPercent}%`
                      : 'Exempt',
          netAmount:  0,
          taxAmount:  0,
          grossAmount: 0,
        };
      }
      taxBreakdown[key].grossAmount += parseFloat(t.salesAmountWithTax || 0);
      taxBreakdown[key].taxAmount   += parseFloat(t.taxAmount || 0);
      taxBreakdown[key].netAmount   += parseFloat(t.salesAmountWithTax || 0) - parseFloat(t.taxAmount || 0);
    });
  });

  // Payment breakdown
  const paymentBreakdown = {};
  receipts.forEach(r => {
    (r.receipt_payments || []).forEach(p => {
      const type = p.moneyTypeCode || 'Other';
      if (!paymentBreakdown[type]) paymentBreakdown[type] = 0;
      paymentBreakdown[type] += parseFloat(p.paymentAmount || 0);
    });
  });

  // Currency breakdown
  const currencies = [...new Set(receipts.map(r => r.receipt_currency))];

  function handlePrint() {
    window.print();
  }

  if (loading) return (
    <div className="p-8 text-center text-gray-400">Loading report…</div>
  );

  return (
    <div className="p-8">
      {/* Controls */}
      <div className="flex items-center justify-between mb-6">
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
          <button onClick={handlePrint} className="btn-primary">🖨️ Print {reportType}</button>
        </div>
      </div>

      {/* Report content */}
      <div ref={printRef} className="space-y-4 print:space-y-6">

        {/* Document counts */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Invoices</p>
            <p className="text-3xl font-bold text-green-600">{invoices.length}</p>
            <p className="text-sm text-gray-500 mt-1">USD {totalSales.toFixed(2)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Credit Notes</p>
            <p className="text-3xl font-bold text-red-500">{creditNotes.length}</p>
            <p className="text-sm text-gray-500 mt-1">USD {totalCredits.toFixed(2)}</p>
          </div>
          <div className="card text-center">
            <p className="text-xs text-gray-500 mb-1">Debit Notes</p>
            <p className="text-3xl font-bold text-yellow-600">{debitNotes.length}</p>
            <p className="text-sm text-gray-500 mt-1">USD {totalDebits.toFixed(2)}</p>
          </div>
          <div className="card text-center border-2 border-brand-200">
            <p className="text-xs text-gray-500 mb-1">Net Total</p>
            <p className="text-3xl font-bold text-brand-600">{receipts.length}</p>
            <p className="text-sm font-semibold text-brand-700 mt-1">USD {netTotal.toFixed(2)}</p>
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
                  <td className="py-3 text-right">
                    {Object.values(taxBreakdown).reduce((s,t) => s + t.netAmount, 0).toFixed(2)}
                  </td>
                  <td className="py-3 text-right text-brand-600">
                    {Object.values(taxBreakdown).reduce((s,t) => s + t.taxAmount, 0).toFixed(2)}
                  </td>
                  <td className="py-3 text-right">
                    {Object.values(taxBreakdown).reduce((s,t) => s + t.grossAmount, 0).toFixed(2)}
                  </td>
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
                      <span className={amount < 0 ? 'text-red-500' : 'text-gray-900'}>
                        {amount.toFixed(2)}
                      </span>
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold bg-gray-50">
                  <td className="py-3">Total</td>
                  <td className="py-3 text-right">
                    {Object.values(paymentBreakdown).reduce((s,a) => s + a, 0).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Receipt list */}
        <div className="card">
          <h2 className="font-semibold mb-4 text-gray-900">All Transactions</h2>
          {receipts.length === 0 ? (
            <p className="text-gray-400 text-sm text-center py-8">No transactions this fiscal day</p>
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
                {receipts.map((r, i) => (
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
