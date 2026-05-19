'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function DevicesInner() {
  const { apiFetch }          = useAuth();
  const [devices, setDevices] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form,    setForm]    = useState({ zimraDeviceId:'', activationKey:'', serialNo:'', modelName:'NovabridgePOS', modelVersion:'1.0.0' });
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState('');

  async function load() {
    const res = await apiFetch('/api/devices');
    if (res?.data) setDevices(res.data);
  }
  useEffect(() => { load(); }, []);

  async function handleAdd(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await apiFetch('/api/devices', { method:'POST', body: JSON.stringify(form) });
      if (!res?.success) throw new Error(res?.message);
      setShowAdd(false); load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const dayStatusBadge = s => ({
    FiscalDayOpened:         'bg-green-100 text-green-700',
    FiscalDayClosed:         'bg-gray-100 text-gray-600',
    FiscalDayCloseInitiated: 'bg-yellow-100 text-yellow-700',
    FiscalDayCloseFailed:    'bg-red-100 text-red-700',
  }[s] || 'bg-gray-100 text-gray-500');

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Devices</h1>
          <p className="text-gray-500 text-sm">{devices.length} registered devices</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="btn-primary">+ Add Device</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {devices.map(d => (
          <div key={d.id} className="card space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <p className="font-semibold">{d.serial_no}</p>
                <p className="text-xs text-gray-400 mt-0.5">ZIMRA ID: {d.zimra_device_id}</p>
              </div>
              <span className={`badge ${d.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                {d.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <div className="text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-500">Mode</span>
                <span className="font-medium">{d.operating_mode || 'Online'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Model</span>
                <span className="font-medium">{d.model_name} v{d.model_version}</span>
              </div>
              {d.branch_name && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Branch</span>
                  <span className="font-medium">{d.branch_name}</span>
                </div>
              )}
            </div>
            <div className="border-t pt-3">
              <div className="flex justify-between items-center">
                <span className="text-xs text-gray-500">Fiscal Day</span>
                {d.fiscal_day_status ? (
                  <span className={`badge text-xs ${dayStatusBadge(d.fiscal_day_status)}`}>
                    #{d.fiscal_day_no} — {d.fiscal_day_status?.replace('FiscalDay','')}
                  </span>
                ) : (
                  <span className="text-xs text-gray-400">Not started</span>
                )}
              </div>
              {d.fiscal_day_status === 'FiscalDayOpened' && (
                <p className="text-xs text-gray-400 mt-1">
                  {d.receipt_counter || 0} receipts · opened {d.day_opened_at ? new Date(d.day_opened_at).toLocaleTimeString() : '—'}
                </p>
              )}
            </div>
            {d.cert_valid_till && new Date(d.cert_valid_till) - Date.now() < 30 * 86400000 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-2 text-xs text-yellow-700">
                ⚠️ Certificate expires {new Date(d.cert_valid_till).toLocaleDateString()}
              </div>
            )}
          </div>
        ))}
        {devices.length === 0 && (
          <div className="col-span-3 text-center py-16 text-gray-400">
            No devices registered yet. Add your first device.
          </div>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-bold text-lg">Add Device</h3>
              <button onClick={() => setShowAdd(false)} className="text-gray-400 text-2xl">×</button>
            </div>
            {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="label">ZIMRA Device ID</label>
                <input className="input" type="number" required value={form.zimraDeviceId}
                  onChange={e => setForm(f=>({...f,zimraDeviceId:e.target.value}))} />
              </div>
              <div>
                <label className="label">Activation Key</label>
                <input className="input" required maxLength={8} value={form.activationKey}
                  onChange={e => setForm(f=>({...f,activationKey:e.target.value.toUpperCase()}))}
                  placeholder="8-character key from ZIMRA" />
              </div>
              <div>
                <label className="label">Serial Number</label>
                <input className="input" required value={form.serialNo}
                  onChange={e => setForm(f=>({...f,serialNo:e.target.value}))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Model Name</label>
                  <input className="input" required value={form.modelName}
                    onChange={e => setForm(f=>({...f,modelName:e.target.value}))} />
                </div>
                <div>
                  <label className="label">Version</label>
                  <input className="input" required value={form.modelVersion}
                    onChange={e => setForm(f=>({...f,modelVersion:e.target.value}))} />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={busy} className="btn-primary flex-1">
                  {busy ? 'Registering…' : 'Add Device'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DevicesPage() {
  return (
    <AppLayout>
      <DevicesInner />
    </AppLayout>
  );
}
