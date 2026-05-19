'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function StatCard({ label, value, sub, color = 'brand' }) {
  const colors = {
    brand:  'bg-brand-50  border-brand-200  text-brand-700',
    green:  'bg-green-50  border-green-200  text-green-700',
    red:    'bg-red-50    border-red-200    text-red-700',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700',
  };
  return (
    <div className={`card border ${colors[color]}`}>
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="text-3xl font-bold mt-1">{value}</p>
      {sub && <p className="text-xs mt-1 opacity-70">{sub}</p>}
    </div>
  );
}

function FiscalDayBanner({ day, deviceId, onAction }) {
  const [busy, setBusy] = useState(false);
  const { apiFetch }    = useAuth();

  async function action(act) {
    setBusy(true);
    try {
      await apiFetch('/api/fiscal/day', {
        method: 'POST',
        body: JSON.stringify({ action: act, deviceId }),
      });
      onAction();
    } finally {
      setBusy(false);
    }
  }

  const isOpen   = day?.status === 'FiscalDayOpened';
  const isClosed = !day || day.status === 'FiscalDayClosed';

  return (
    <div className={`rounded-xl p-5 flex items-center justify-between
      ${isOpen ? 'bg-green-50 border border-green-200' : 'bg-gray-50 border border-gray-200'}`}>
      <div>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${isOpen ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
          <span className="font-semibold text-gray-900">
            {isOpen ? `Fiscal Day ${day.fiscal_day_no} — Open` : 'Fiscal Day Closed'}
          </span>
        </div>
        {day && (
          <p className="text-xs text-gray-500 mt-1 ml-4">
            {isOpen
              ? `Opened ${new Date(day.opened_at).toLocaleTimeString()} · ${day.receipt_count || 0} receipts`
              : `Last day: #${day.fiscal_day_no}`}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        {isClosed && (
          <button disabled={busy} onClick={() => action('open')} className="btn-primary">
            {busy ? '…' : 'Open Day'}
          </button>
        )}
        {isOpen && (
          <button disabled={busy} onClick={() => action('close')} className="btn-danger">
            {busy ? '…' : 'Close Day'}
          </button>
        )}
        <button disabled={busy} onClick={() => action('sync')} className="btn-secondary text-sm">
          Sync
        </button>
      </div>
    </div>
  );
}

function DashboardInner() {
  const { apiFetch }          = useAuth();
  const [devices, setDevices] = useState([]);
  const [selDevice, setSelDevice] = useState(null);
  const [day,     setDay]     = useState(null);
  const [recent,  setRecent]  = useState([]);

  async function loadDevices() {
    const res = await apiFetch('/api/devices');
    if (res?.data) {
      setDevices(res.data);
      if (!selDevice && res.data[0]) setSelDevice(res.data[0].id);
    }
  }

  async function loadDay() {
    if (!selDevice) return;
    const res = await apiFetch(`/api/fiscal/day?deviceId=${selDevice}`);
    if (res?.data) setDay(res.data);
  }

  async function loadRecent() {
    const res = await apiFetch('/api/fiscal/receipt?limit=5');
    if (res?.data) setRecent(res.data.receipts || []);
  }

  useEffect(() => { loadDevices(); loadRecent(); }, []);
  useEffect(() => { loadDay(); }, [selDevice]);

  const totalSales    = recent
    .filter(r => r.receipt_type === 'FiscalInvoice')
    .reduce((s, r) => s + parseFloat(r.receipt_total || 0), 0);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">
            {new Date().toLocaleDateString('en-ZW', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}
          </p>
        </div>
        {devices.length > 1 && (
          <select className="input w-auto" value={selDevice || ''} onChange={e => setSelDevice(e.target.value)}>
            {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
          </select>
        )}
      </div>

      {selDevice && (
        <div className="mb-6">
          <FiscalDayBanner day={day} deviceId={selDevice} onAction={loadDay} />
        </div>
      )}

      {devices.length === 0 && (
        <div className="mb-6 p-5 bg-yellow-50 border border-yellow-200 rounded-xl text-yellow-800 text-sm">
          No devices registered yet. <a href="/devices" className="underline font-medium">Add a device →</a>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard label="Today's Sales"   value={`$${totalSales.toFixed(2)}`}          color="green"  />
        <StatCard label="Receipts Issued" value={recent.length}                         color="brand"  />
        <StatCard label="Active Devices"  value={devices.filter(d => d.is_active).length} color="brand" />
        <StatCard
          label="Fiscal Day"
          value={day?.fiscal_day_no || '—'}
          color={day?.status === 'FiscalDayOpened' ? 'green' : 'yellow'}
          sub={day?.status?.replace('FiscalDay','') || 'Not started'}
        />
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-gray-900">Recent Receipts</h2>
          <a href="/receipts" className="text-sm text-brand-500 hover:underline">View all →</a>
        </div>
        {recent.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-8">No receipts yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="pb-3 font-medium">Invoice No</th>
                  <th className="pb-3 font-medium">Type</th>
                  <th className="pb-3 font-medium">Currency</th>
                  <th className="pb-3 font-medium text-right">Total</th>
                  <th className="pb-3 font-medium">Time</th>
                  <th className="pb-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recent.map(r => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="py-3 font-mono text-xs">{r.invoice_no}</td>
                    <td className="py-3">
                      <span className={`badge ${
                        r.receipt_type === 'FiscalInvoice' ? 'bg-green-100 text-green-700' :
                        r.receipt_type === 'CreditNote'    ? 'bg-red-100 text-red-700' :
                        'bg-yellow-100 text-yellow-700'}`}>
                        {r.receipt_type === 'FiscalInvoice' ? 'Invoice' :
                         r.receipt_type === 'CreditNote'    ? 'Credit'  : 'Debit'}
                      </span>
                    </td>
                    <td className="py-3">{r.receipt_currency}</td>
                    <td className="py-3 text-right font-medium">{parseFloat(r.receipt_total).toFixed(2)}</td>
                    <td className="py-3 text-gray-400">{new Date(r.receipt_date).toLocaleTimeString()}</td>
                    <td className="py-3">
                      <span className={`badge ${r.status === 'submitted' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppLayout>
      <DashboardInner />
    </AppLayout>
  );
}
