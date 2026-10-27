'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

// ── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, color = 'brand' }) {
  const colors = {
    brand:  'bg-brand-50  border-brand-200  text-brand-700',
    green:  'bg-green-50  border-green-200  text-green-700',
    red:    'bg-red-50    border-red-200    text-red-700',
    yellow: 'bg-yellow-50 border-yellow-200 text-yellow-700',
    purple: 'bg-purple-50 border-purple-200 text-purple-700',
    blue:   'bg-blue-50   border-blue-200   text-blue-700',
  };
  return (
    <div className={`card border ${colors[color]} flex flex-col gap-1`}>
      <p className="text-xs font-medium opacity-75 uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold mt-0.5">{value}</p>
      {sub && <p className="text-xs mt-0.5 opacity-65">{sub}</p>}
    </div>
  );
}

// ── SVG Trend Chart ──────────────────────────────────────────────────────────
function TrendChart({ data, color = '#3b82f6' }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-28 text-gray-300 text-sm">
        No data yet
      </div>
    );
  }

  const W = 520, H = 110, PAD = { top: 10, right: 10, bottom: 28, left: 48 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const values = data.map(d => parseFloat(d.sales || 0));
  const maxVal = Math.max(...values, 1);

  // Fill missing days in the last 7 days
  const today = new Date();
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const found = data.find(r => r.day?.slice(0, 10) === key);
    days.push({ day: key, sales: found ? parseFloat(found.sales) : 0 });
  }

  const pts = days.map((d, i) => {
    const x = PAD.left + (i / (days.length - 1)) * innerW;
    const y = PAD.top + innerH - (d.sales / maxVal) * innerH;
    return { x, y, ...d };
  });

  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const fillD = `${pathD} L${pts[pts.length-1].x.toFixed(1)},${(PAD.top + innerH).toFixed(1)} L${PAD.left},${(PAD.top + innerH).toFixed(1)} Z`;

  const yLabels = [0, maxVal / 2, maxVal].map(v => ({
    val: v,
    y: PAD.top + innerH - (v / maxVal) * innerH,
    label: v >= 1000 ? `${(v/1000).toFixed(1)}k` : v.toFixed(0),
  }));

  const gradId = `trendGrad-${color.replace('#', '')}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: 110 }}>
      {yLabels.map((l, i) => (
        <g key={i}>
          <line x1={PAD.left} y1={l.y} x2={W - PAD.right} y2={l.y}
            stroke="#e5e7eb" strokeWidth="1" strokeDasharray={i > 0 ? "4,3" : "0"} />
          <text x={PAD.left - 6} y={l.y + 4} textAnchor="end"
            fontSize="9" fill="#9ca3af">{l.label}</text>
        </g>
      ))}
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={fillD} fill={`url(#${gradId})`} />
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => {
        const label = new Date(p.day).toLocaleDateString('en-US', { weekday: 'short' });
        return (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="3.5" fill={color} stroke="white" strokeWidth="1.5" />
            <text x={p.x} y={H - 4} textAnchor="middle" fontSize="9" fill="#9ca3af">{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ── Currency Stats Section ───────────────────────────────────────────────────
function CurrencySection({ currency, stats, recentReceipts, color, chartColor }) {
  const cStats   = stats?.[currency] || {};
  const invoices = recentReceipts.filter(
    r => r.receipt_currency === currency && r.receipt_type === 'FiscalInvoice'
  );
  const todaySales = invoices.reduce((s, r) => s + parseFloat(r.receipt_total || 0), 0);

  const symbol = currency === 'USD' ? '$' : 'ZiG ';

  const borderColor = currency === 'USD'
    ? 'border-blue-200 bg-blue-50'
    : 'border-emerald-200 bg-emerald-50';
  const labelColor = currency === 'USD'
    ? 'bg-blue-100 text-blue-700'
    : 'bg-emerald-100 text-emerald-700';

  return (
    <div className={`rounded-xl border p-5 ${borderColor}`}>
      {/* Section header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${labelColor}`}>
            {currency}
          </span>
          <span className="text-sm font-medium text-gray-700">
            {currency === 'USD' ? 'US Dollar' : 'Zimbabwe Gold (ZiG)'}
          </span>
        </div>
        {cStats.monthTotal != null && (
          <div className="text-right">
            <p className="text-xs text-gray-400">This month</p>
            <p className="text-sm font-semibold text-gray-700">
              {symbol}{parseFloat(cStats.monthTotal || 0).toFixed(2)}
            </p>
          </div>
        )}
      </div>

      {/* Stat cards row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <StatCard
          label="Today's Sales"
          value={`${symbol}${todaySales.toFixed(2)}`}
          sub={`${invoices.length} invoice${invoices.length !== 1 ? 's' : ''}`}
          color={color}
        />
        <StatCard
          label="VAT Today"
          value={`${symbol}${parseFloat(cStats.totalVatToday || 0).toFixed(2)}`}
          sub="VAT collected"
          color="purple"
        />
        <StatCard
          label="Avg Ticket"
          value={`${symbol}${parseFloat(cStats.avgTicket || 0).toFixed(2)}`}
          sub="Per invoice today"
          color="blue"
        />
        <StatCard
          label="Receipts"
          value={invoices.length}
          sub={`${currency} invoices today`}
          color="brand"
        />
      </div>

      {/* Mini trend chart */}
      <div>
        <p className="text-xs text-gray-400 mb-1">Last 7 days</p>
        <TrendChart data={cStats.trend || []} color={chartColor} />
      </div>
    </div>
  );
}

// ── Fiscal Day Banner ────────────────────────────────────────────────────────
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

// ── Main Dashboard ───────────────────────────────────────────────────────────
function DashboardInner() {
  const { apiFetch }               = useAuth();
  const [devices,    setDevices]   = useState([]);
  const [selDevice,  setSelDevice] = useState(null);
  const [day,        setDay]       = useState(null);
  const [recent,     setRecent]    = useState([]);
  const [stats,      setStats]     = useState(null);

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
    const res = await apiFetch('/api/fiscal/receipt?limit=20');
    if (res?.data) setRecent(res.data.receipts || []);
  }

  async function loadStats() {
    const res = await apiFetch('/api/fiscal/stats');
    if (res?.data) setStats(res.data);
  }

  useEffect(() => { loadDevices(); loadRecent(); loadStats(); }, []);
  useEffect(() => { loadDay(); }, [selDevice]);

  return (
    <div className="p-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">
            {new Date().toLocaleDateString('en-ZW', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {devices.length > 1 && (
            <select className="input w-auto" value={selDevice || ''} onChange={e => setSelDevice(e.target.value)}>
              {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
            </select>
          )}
        </div>
      </div>

      {/* Fiscal day banner */}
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

      {/* Shared quick stats row — device + fiscal day */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Active Devices"
          value={devices.filter(d => d.is_active).length}
          sub={`of ${devices.length} total`}
          color="brand"
        />
        <StatCard
          label="Fiscal Day"
          value={day?.fiscal_day_no || '—'}
          color={day?.status === 'FiscalDayOpened' ? 'green' : 'yellow'}
          sub={day?.status?.replace('FiscalDay', '') || 'Not started'}
        />
        <StatCard
          label="Total Receipts"
          value={recent.length}
          sub="Loaded (last 20)"
          color="brand"
        />
        <StatCard
          label="Currencies Active"
          value={[...new Set(recent.map(r => r.receipt_currency))].join(' · ') || '—'}
          sub="In recent receipts"
          color="blue"
        />
      </div>

      {/* ── Dual-currency sections ── */}
      <div className="space-y-6 mb-8">
        <CurrencySection
          currency="USD"
          stats={stats}
          recentReceipts={recent}
          color="green"
          chartColor="#3b82f6"
        />
        <CurrencySection
          currency="ZWG"
          stats={stats}
          recentReceipts={recent}
          color="green"
          chartColor="#10b981"
        />
      </div>

      {/* Recent receipts */}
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
                    <td className="py-3">
                      <span className={`badge text-xs ${
                        r.receipt_currency === 'USD' ? 'bg-blue-100 text-blue-700' :
                        r.receipt_currency === 'ZWG' ? 'bg-emerald-100 text-emerald-700' :
                        'bg-gray-100 text-gray-600'}`}>
                        {r.receipt_currency}
                      </span>
                    </td>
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
