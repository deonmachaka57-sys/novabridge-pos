'use client';
import { useState } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function ChangePasswordForm({ apiFetch }) {
  const [form, setForm]     = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy]     = useState(false);
  const [error, setError]   = useState('');
  const [success, setSuccess] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError(''); setSuccess('');
    if (form.newPassword !== form.confirmPassword) {
      return setError('New passwords do not match');
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });
      if (!res?.success) throw new Error(res?.message || 'Failed');
      setSuccess('Password changed successfully.');
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>
      )}
      {success && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">{success}</div>
      )}
      <div>
        <label className="label">Current Password</label>
        <input
          className="input"
          type="password"
          required
          value={form.currentPassword}
          onChange={e => setForm(f => ({ ...f, currentPassword: e.target.value }))}
        />
      </div>
      <div>
        <label className="label">New Password</label>
        <input
          className="input"
          type="password"
          required
          minLength={8}
          value={form.newPassword}
          onChange={e => setForm(f => ({ ...f, newPassword: e.target.value }))}
        />
      </div>
      <div>
        <label className="label">Confirm New Password</label>
        <input
          className="input"
          type="password"
          required
          minLength={8}
          value={form.confirmPassword}
          onChange={e => setForm(f => ({ ...f, confirmPassword: e.target.value }))}
        />
      </div>
      <button type="submit" disabled={busy} className="btn-primary">
        {busy ? 'Saving…' : 'Change Password'}
      </button>
    </form>
  );
}

function SettingsInner() {
  const { user, apiFetch } = useAuth();

  return (
    <div className="p-8 max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>

      {/* Account info */}
      <div className="card space-y-4">
        <h2 className="font-semibold">Account</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-gray-500">Name:</span> {user?.firstName} {user?.lastName}</div>
          <div><span className="text-gray-500">Email:</span> {user?.email}</div>
          <div><span className="text-gray-500">Role:</span> <span className="capitalize">{user?.role}</span></div>
          <div><span className="text-gray-500">Business:</span> {user?.businessName || '—'}</div>
        </div>
      </div>

      {/* Change Password */}
      <div className="card space-y-4">
        <div>
          <h2 className="font-semibold">Change Password</h2>
          <p className="text-sm text-gray-500 mt-0.5">Update your login password. Minimum 8 characters.</p>
        </div>
        <ChangePasswordForm apiFetch={apiFetch} />
      </div>

      {/* ZIMRA env */}
      <div className="card space-y-2">
        <h2 className="font-semibold">ZIMRA Environment</h2>
        <p className="text-sm text-gray-500">
          Set <code className="bg-gray-100 px-1 rounded">ZIMRA_ENV=production</code> in{' '}
          <code className="bg-gray-100 px-1 rounded">.env.local</code> to switch to the live ZIMRA API.
        </p>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-700">
          ⚠️ Currently using: <strong>Test environment</strong>
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppLayout>
      <SettingsInner />
    </AppLayout>
  );
}
