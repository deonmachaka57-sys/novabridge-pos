'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

// Admin can create manager or cashier only
const CREATABLE_ROLES = ['cashier', 'manager'];

function UsersInner() {
  const { apiFetch, user: me } = useAuth();
  const isAdmin = me?.role === 'admin';

  const [users,   setUsers]   = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form,    setForm]    = useState({ email:'', password:'', firstName:'', lastName:'', role:'cashier' });
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState('');

  async function load() {
    const res = await apiFetch('/api/users');
    if (res?.data) setUsers(res.data);
  }
  useEffect(() => { load(); }, []);

  async function handleCreate(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const res = await apiFetch('/api/users', { method:'POST', body: JSON.stringify(form) });
      if (!res?.success) throw new Error(res?.message);
      setShowAdd(false);
      setForm({ email:'', password:'', firstName:'', lastName:'', role:'cashier' });
      load();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  async function toggleActive(userId, current) {
    if (!isAdmin) return;
    await apiFetch('/api/users', { method:'PATCH', body: JSON.stringify({ userId, isActive: !current }) });
    load();
  }

  const roleBadge = r => ({
    superadmin: 'bg-purple-100 text-purple-700',
    admin:      'bg-blue-100 text-blue-700',
    manager:    'bg-indigo-100 text-indigo-700',
    cashier:    'bg-gray-100 text-gray-600',
  }[r] ?? 'bg-gray-100 text-gray-600');

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Users</h1>
          <p className="text-gray-500 text-sm">{users.length} team member{users.length !== 1 ? 's' : ''}</p>
        </div>
        {isAdmin && (
          <button onClick={() => setShowAdd(true)} className="btn-primary">+ Add User</button>
        )}
      </div>

      <div className="card p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b">
            <tr className="text-left text-gray-500">
              <th className="px-6 py-3 font-medium">Name</th>
              <th className="px-6 py-3 font-medium">Email</th>
              <th className="px-6 py-3 font-medium">Role</th>
              <th className="px-6 py-3 font-medium">Last Login</th>
              <th className="px-6 py-3 font-medium">Status</th>
              {isAdmin && <th className="px-6 py-3 font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {users.map(u => (
              <tr key={u.id} className={`hover:bg-gray-50 ${!u.is_active ? 'opacity-50' : ''}`}>
                <td className="px-6 py-4 font-medium">{u.first_name} {u.last_name}</td>
                <td className="px-6 py-4 text-gray-500">{u.email}</td>
                <td className="px-6 py-4"><span className={`badge ${roleBadge(u.role)}`}>{u.role}</span></td>
                <td className="px-6 py-4 text-gray-400 text-xs">{u.last_login ? new Date(u.last_login).toLocaleString() : 'Never'}</td>
                <td className="px-6 py-4">
                  <span className={`badge ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                    {u.is_active ? 'Active' : 'Blocked'}
                  </span>
                </td>
                {isAdmin && (
                  <td className="px-6 py-4">
                    {u.id !== me?.id && u.role !== 'admin' && (
                      <button
                        onClick={() => toggleActive(u.id, u.is_active)}
                        className={`text-xs ${u.is_active ? 'text-red-500 hover:underline' : 'text-green-600 hover:underline'}`}
                      >
                        {u.is_active ? 'Block' : 'Unblock'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="px-6 py-10 text-center text-gray-400">
                  No users yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add User modal — admin only */}
      {isAdmin && showAdd && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-bold text-lg">Add User</h3>
              <button onClick={() => setShowAdd(false)} className="text-gray-400 text-2xl">&times;</button>
            </div>
            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>
            )}
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">First Name</label>
                  <input className="input" required value={form.firstName}
                    onChange={e => setForm(f => ({...f, firstName:e.target.value}))} />
                </div>
                <div>
                  <label className="label">Last Name</label>
                  <input className="input" required value={form.lastName}
                    onChange={e => setForm(f => ({...f, lastName:e.target.value}))} />
                </div>
              </div>
              <div>
                <label className="label">Email</label>
                <input className="input" type="email" required value={form.email}
                  onChange={e => setForm(f => ({...f, email:e.target.value}))} />
              </div>
              <div>
                <label className="label">Password</label>
                <input className="input" type="password" required minLength={8} value={form.password}
                  onChange={e => setForm(f => ({...f, password:e.target.value}))} />
              </div>
              <div>
                <label className="label">Role</label>
                <select className="input" value={form.role}
                  onChange={e => setForm(f => ({...f, role:e.target.value}))}>
                  {CREATABLE_ROLES.map(r => <option key={r} value={r} className="capitalize">{r}</option>)}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={busy} className="btn-primary flex-1">
                  {busy ? 'Creating…' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function UsersPage() {
  return (
    <AppLayout>
      <UsersInner />
    </AppLayout>
  );
}
