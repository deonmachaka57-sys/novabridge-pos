'use client';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function SettingsInner() {
  const { user } = useAuth();
  return (
    <div className="p-8 max-w-2xl">
      <h1 className="text-2xl font-bold mb-6">Settings</h1>
      <div className="card space-y-4">
        <h2 className="font-semibold">Account</h2>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-gray-500">Name:</span> {user?.firstName} {user?.lastName}</div>
          <div><span className="text-gray-500">Email:</span> {user?.email}</div>
          <div><span className="text-gray-500">Role:</span> {user?.role}</div>
          <div><span className="text-gray-500">Business:</span> {user?.businessName || '—'}</div>
        </div>
      </div>
      <div className="card mt-4 space-y-2">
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
