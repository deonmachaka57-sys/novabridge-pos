'use client';
import { useState, useEffect, useCallback } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

/* ─────────── tiny helpers ─────────── */
const fmt = (n) => Number(n ?? 0).toLocaleString();
const fmtDate = (d) => d ? new Date(d).toLocaleDateString() : '—';
const fmtDateTime = (d) => d ? new Date(d).toLocaleString() : '—';

function StatTile({ label, value, sub, color = 'brand' }) {
  const colors = {
    brand:  'bg-brand-50  text-brand-700  border-brand-200',
    green:  'bg-green-50  text-green-700  border-green-200',
    amber:  'bg-amber-50  text-amber-700  border-amber-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
  };
  return (
    <div className={`rounded-xl border p-5 ${colors[color]}`}>
      <p className="text-xs font-medium uppercase tracking-wide opacity-70">{label}</p>
      <p className="text-3xl font-bold mt-1">{value}</p>
      {sub && <p className="text-xs mt-1 opacity-70">{sub}</p>}
    </div>
  );
}

function Badge({ active }) {
  return active
    ? <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">Active</span>
    : <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">Inactive</span>;
}

/* ─────────── Add Business Modal ─────────── */
function AddBusinessModal({ onClose, onCreated, apiFetch }) {
  const [form, setForm] = useState({
    businessName: '', tin: '', vatNumber: '', email: '', phone: '',
    firstName: '', lastName: '', adminEmail: '', password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await apiFetch('/api/superadmin/businesses', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      onCreated(form.businessName, form.adminEmail);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalWrap title="New Business" onClose={onClose}>
      {error && <ErrBox msg={error} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <Row label="Business Name *">
          <input className="input" required value={form.businessName}
            onChange={e => setForm(f => ({ ...f, businessName: e.target.value }))} />
        </Row>
        <div className="grid grid-cols-2 gap-3">
          <Row label="TIN *">
            <input className="input" required value={form.tin}
              onChange={e => setForm(f => ({ ...f, tin: e.target.value }))} />
          </Row>
          <Row label="VAT Number">
            <input className="input" value={form.vatNumber}
              onChange={e => setForm(f => ({ ...f, vatNumber: e.target.value }))} />
          </Row>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Business Email">
            <input className="input" type="email" value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </Row>
          <Row label="Phone">
            <input className="input" value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          </Row>
        </div>
        <div className="border-t pt-3 mt-1">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Admin Account</p>
          <div className="grid grid-cols-2 gap-3">
            <Row label="First Name *">
              <input className="input" required value={form.firstName}
                onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} />
            </Row>
            <Row label="Last Name *">
              <input className="input" required value={form.lastName}
                onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} />
            </Row>
          </div>
          <Row label="Admin Email *">
            <input className="input" type="email" required value={form.adminEmail}
              onChange={e => setForm(f => ({ ...f, adminEmail: e.target.value }))} />
          </Row>
          <Row label="Temporary Password *">
            <input className="input" type="password" required minLength={8} value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))} />
          </Row>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary flex-1">
            {busy ? 'Creating…' : 'Create Business'}
          </button>
        </div>
      </form>
    </ModalWrap>
  );
}

/* ─────────── Edit Business Modal ─────────── */
function EditBusinessModal({ biz, onClose, onSaved, apiFetch }) {
  const [form, setForm] = useState({
    name: biz.name, tin: biz.tin || '', vatNumber: biz.vat_number || '',
    email: biz.email || '', phone: biz.phone || '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await apiFetch(`/api/superadmin/businesses/${biz.id}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalWrap title={`Edit: ${biz.name}`} onClose={onClose}>
      {error && <ErrBox msg={error} />}
      <form onSubmit={handleSubmit} className="space-y-3">
        <Row label="Business Name *">
          <input className="input" required value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        </Row>
        <div className="grid grid-cols-2 gap-3">
          <Row label="TIN *">
            <input className="input" required value={form.tin}
              onChange={e => setForm(f => ({ ...f, tin: e.target.value }))} />
          </Row>
          <Row label="VAT Number">
            <input className="input" value={form.vatNumber}
              onChange={e => setForm(f => ({ ...f, vatNumber: e.target.value }))} />
          </Row>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Row label="Business Email">
            <input className="input" type="email" value={form.email}
              onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </Row>
          <Row label="Phone">
            <input className="input" value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          </Row>
        </div>
        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary flex-1">
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </ModalWrap>
  );
}

/* ─────────── Reset Link Modal ─────────── */
function ResetLinkModal({ user, onClose, apiFetch }) {
  const [busy, setBusy]     = useState(false);
  const [link, setLink]     = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError]   = useState('');

  async function generate() {
    setBusy(true); setError('');
    try {
      const res = await apiFetch(`/api/superadmin/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'reset-password' }),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      setLink(res.data.resetLink);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function copy() {
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <ModalWrap title={`Reset Password — ${user.first_name} ${user.last_name}`} onClose={onClose}>
      {error && <ErrBox msg={error} />}
      {!link ? (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Generate a password reset link for <strong>{user.email}</strong>.
            The link is valid for 2 hours.
          </p>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button onClick={generate} disabled={busy} className="btn-primary flex-1">
              {busy ? 'Generating…' : 'Generate Link'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
            Link generated. Copy it and send to the user — it expires in 2 hours.
          </div>
          <div className="p-3 bg-gray-50 border rounded-lg text-xs break-all text-gray-700 select-all font-mono">
            {link}
          </div>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-secondary flex-1">Close</button>
            <button onClick={copy} className="btn-primary flex-1">
              {copied ? '✓ Copied!' : 'Copy Link'}
            </button>
          </div>
        </div>
      )}
    </ModalWrap>
  );
}

/* ─────────── shared layout helpers ─────────── */
function ModalWrap({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center mb-5">
          <h3 className="font-bold text-lg">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">&times;</button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Row({ label, children }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
function ErrBox({ msg }) {
  return (
    <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{msg}</div>
  );
}

/* ─────────── Businesses Tab ─────────── */
function BusinessesTab({ apiFetch }) {
  const [businesses, setBusinesses] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [showAdd, setShowAdd]       = useState(false);
  const [editBiz, setEditBiz]       = useState(null);
  const [toast, setToast]           = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch('/api/superadmin/businesses');
    if (res?.data) setBusinesses(res.data);
    setLoading(false);
  }, [apiFetch]);

  useEffect(() => { load(); }, [load]);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  async function toggleActive(biz) {
    const res = await apiFetch(`/api/superadmin/businesses/${biz.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !biz.is_active }),
    });
    if (res?.success) { showToast(res.data.message); load(); }
  }

  return (
    <div>
      {toast && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">{toast}</div>
      )}
      <div className="flex justify-end mb-4">
        <button onClick={() => setShowAdd(true)} className="btn-primary">+ New Business</button>
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr className="text-left text-gray-500">
              <th className="px-6 py-3 font-medium">Business</th>
              <th className="px-6 py-3 font-medium">TIN</th>
              <th className="px-6 py-3 font-medium">Users</th>
              <th className="px-6 py-3 font-medium">Devices</th>
              <th className="px-6 py-3 font-medium">Status</th>
              <th className="px-6 py-3 font-medium">Created</th>
              <th className="px-6 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">Loading…</td></tr>
            ) : businesses.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">No businesses yet.</td></tr>
            ) : businesses.map(b => (
              <tr key={b.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 font-medium">{b.name}</td>
                <td className="px-6 py-4 text-gray-500 font-mono text-xs">{b.tin || '—'}</td>
                <td className="px-6 py-4 text-gray-500">{b.user_count}</td>
                <td className="px-6 py-4 text-gray-500">{b.device_count}</td>
                <td className="px-6 py-4"><Badge active={b.is_active !== false} /></td>
                <td className="px-6 py-4 text-gray-500">{fmtDate(b.created_at)}</td>
                <td className="px-6 py-4">
                  <div className="flex gap-2">
                    <button
                      onClick={() => setEditBiz(b)}
                      className="text-xs px-3 py-1 rounded-lg border border-gray-300 hover:bg-gray-100 text-gray-700"
                    >Edit</button>
                    <button
                      onClick={() => toggleActive(b)}
                      className={`text-xs px-3 py-1 rounded-lg border ${
                        b.is_active !== false
                          ? 'border-red-200 text-red-600 hover:bg-red-50'
                          : 'border-green-200 text-green-600 hover:bg-green-50'
                      }`}
                    >{b.is_active !== false ? 'Deactivate' : 'Activate'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <AddBusinessModal
          apiFetch={apiFetch}
          onClose={() => setShowAdd(false)}
          onCreated={(name, email) => {
            setShowAdd(false);
            showToast(`Business "${name}" created. Admin: ${email}`);
            load();
          }}
        />
      )}
      {editBiz && (
        <EditBusinessModal
          biz={editBiz}
          apiFetch={apiFetch}
          onClose={() => setEditBiz(null)}
          onSaved={() => { setEditBiz(null); showToast('Business updated.'); load(); }}
        />
      )}
    </div>
  );
}

/* ─────────── Users Tab ─────────── */
function UsersTab({ apiFetch }) {
  const [users, setUsers]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [resetUser, setResetUser] = useState(null);
  const [toast, setToast]     = useState('');
  const [search, setSearch]   = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch('/api/superadmin/users');
    if (res?.data) setUsers(res.data);
    setLoading(false);
  }, [apiFetch]);

  useEffect(() => { load(); }, [load]);

  function showToast(msg) { setToast(msg); setTimeout(() => setToast(''), 3500); }

  async function toggleActive(u) {
    const res = await apiFetch(`/api/superadmin/users/${u.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'toggle' }),
    });
    if (res?.success) { showToast(res.data.message); load(); }
  }

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    return !q || u.email?.toLowerCase().includes(q) ||
      u.first_name?.toLowerCase().includes(q) ||
      u.last_name?.toLowerCase().includes(q) ||
      u.business_name?.toLowerCase().includes(q);
  });

  return (
    <div>
      {toast && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">{toast}</div>
      )}
      <div className="mb-4">
        <input
          className="input max-w-sm"
          placeholder="Search by name, email or business…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr className="text-left text-gray-500">
              <th className="px-6 py-3 font-medium">Name</th>
              <th className="px-6 py-3 font-medium">Email</th>
              <th className="px-6 py-3 font-medium">Role</th>
              <th className="px-6 py-3 font-medium">Business</th>
              <th className="px-6 py-3 font-medium">Status</th>
              <th className="px-6 py-3 font-medium">Last Login</th>
              <th className="px-6 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">No users found.</td></tr>
            ) : filtered.map(u => (
              <tr key={u.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 font-medium">{u.first_name} {u.last_name}</td>
                <td className="px-6 py-4 text-gray-500">{u.email}</td>
                <td className="px-6 py-4">
                  <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 capitalize">
                    {u.role}
                  </span>
                </td>
                <td className="px-6 py-4 text-gray-500">{u.business_name || '—'}</td>
                <td className="px-6 py-4"><Badge active={u.is_active} /></td>
                <td className="px-6 py-4 text-gray-500 text-xs">{fmtDateTime(u.last_login)}</td>
                <td className="px-6 py-4">
                  <div className="flex gap-2">
                    <button
                      onClick={() => setResetUser(u)}
                      className="text-xs px-3 py-1 rounded-lg border border-blue-200 text-blue-600 hover:bg-blue-50"
                    >Reset Password</button>
                    <button
                      onClick={() => toggleActive(u)}
                      className={`text-xs px-3 py-1 rounded-lg border ${
                        u.is_active
                          ? 'border-red-200 text-red-600 hover:bg-red-50'
                          : 'border-green-200 text-green-600 hover:bg-green-50'
                      }`}
                    >{u.is_active ? 'Deactivate' : 'Activate'}</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {resetUser && (
        <ResetLinkModal
          user={resetUser}
          apiFetch={apiFetch}
          onClose={() => setResetUser(null)}
        />
      )}
    </div>
  );
}

/* ─────────── Devices Tab ─────────── */
function DevicesTab({ apiFetch }) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await apiFetch('/api/superadmin/devices');
      if (res?.data) setDevices(res.data);
      setLoading(false);
    })();
  }, [apiFetch]);

  const filtered = devices.filter(d => {
    const q = search.toLowerCase();
    return !q || d.name?.toLowerCase().includes(q) ||
      d.device_id?.toLowerCase().includes(q) ||
      d.serial_number?.toLowerCase().includes(q) ||
      d.business_name?.toLowerCase().includes(q);
  });

  return (
    <div>
      <div className="mb-4">
        <input
          className="input max-w-sm"
          placeholder="Search by name, device ID or business…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>
      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr className="text-left text-gray-500">
              <th className="px-6 py-3 font-medium">Device Name</th>
              <th className="px-6 py-3 font-medium">Device ID</th>
              <th className="px-6 py-3 font-medium">Serial No.</th>
              <th className="px-6 py-3 font-medium">Business</th>
              <th className="px-6 py-3 font-medium">Status</th>
              <th className="px-6 py-3 font-medium">Last Seen</th>
              <th className="px-6 py-3 font-medium">Registered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-gray-400">No devices found.</td></tr>
            ) : filtered.map(d => (
              <tr key={d.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 font-medium">{d.name || '—'}</td>
                <td className="px-6 py-4 text-gray-500 font-mono text-xs">{d.device_id}</td>
                <td className="px-6 py-4 text-gray-500 text-xs">{d.serial_number || '—'}</td>
                <td className="px-6 py-4 text-gray-500">{d.business_name || '—'}</td>
                <td className="px-6 py-4"><Badge active={d.is_active} /></td>
                <td className="px-6 py-4 text-gray-500 text-xs">{fmtDateTime(d.last_seen)}</td>
                <td className="px-6 py-4 text-gray-500">{fmtDate(d.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ─────────── Stats Overview ─────────── */
function StatsOverview({ apiFetch }) {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    (async () => {
      const res = await apiFetch('/api/superadmin/stats');
      if (res?.data) setStats(res.data);
    })();
  }, [apiFetch]);

  if (!stats) return <div className="text-gray-400 text-sm py-4">Loading stats…</div>;

  return (
    <div className="mb-8 space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatTile
          label="Businesses"
          value={fmt(stats.businesses.total)}
          sub={`${fmt(stats.businesses.active)} active`}
          color="brand"
        />
        <StatTile
          label="Users"
          value={fmt(stats.users.total)}
          sub={`${fmt(stats.users.active)} active`}
          color="green"
        />
        <StatTile
          label="Devices"
          value={fmt(stats.devices.total)}
          sub={`${fmt(stats.devices.active)} active`}
          color="amber"
        />
        <StatTile
          label="Receipts Issued"
          value={fmt(stats.receipts.total)}
          sub={`$${Number(stats.receipts.volume ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} total`}
          color="purple"
        />
      </div>

      {stats.topBusinesses?.length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-sm text-gray-700 mb-3">Recent Activity by Business</h3>
          <div className="divide-y divide-gray-100">
            {stats.topBusinesses.map((b, i) => (
              <div key={i} className="flex justify-between items-center py-2 text-sm">
                <span className="font-medium">{b.business}</span>
                <div className="flex items-center gap-4 text-gray-500">
                  <span>{fmt(b.receipts)} receipts</span>
                  <span className="text-xs">{b.last_receipt ? fmtDate(b.last_receipt) : 'No activity'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Main Page ─────────── */
const TABS = ['Businesses', 'Users', 'Devices'];

function SuperAdminInner() {
  const { apiFetch, user } = useAuth();
  const [tab, setTab]      = useState('Businesses');

  if (user?.role !== 'superadmin') {
    return (
      <div className="p-8">
        <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-600 font-medium">
          Access denied. This page requires platform admin privileges.
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Platform Admin</h1>
        <p className="text-gray-500 text-sm mt-0.5">Novabridge platform management</p>
      </div>

      <StatsOverview apiFetch={apiFetch} />

      {/* Tab bar */}
      <div className="flex gap-1 mb-6 border-b">
        {TABS.map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-5 py-2.5 text-sm font-medium rounded-t-lg transition-colors ${
              tab === t
                ? 'bg-white border border-b-white -mb-px text-brand-700'
                : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
            }`}
          >{t}</button>
        ))}
      </div>

      {tab === 'Businesses' && <BusinessesTab apiFetch={apiFetch} />}
      {tab === 'Users'      && <UsersTab apiFetch={apiFetch} />}
      {tab === 'Devices'    && <DevicesTab apiFetch={apiFetch} />}
    </div>
  );
}

export default function SuperAdminPage() {
  return <AppLayout><SuperAdminInner /></AppLayout>;
}
