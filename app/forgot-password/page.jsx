'use client';
import { useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail]   = useState('');
  const [busy, setBusy]     = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError]   = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      const res  = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
      setResult(data.data);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="bg-white rounded-2xl shadow-lg w-full max-w-md p-8">
        <h1 className="text-2xl font-bold mb-2">Reset Password</h1>
        <p className="text-gray-500 text-sm mb-6">
          Enter your email and a reset link will be generated for you.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">
            {error}
          </div>
        )}

        {result ? (
          <div className="space-y-4">
            <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
              {result.message}
            </div>
            {result.resetLink && (
              <div>
                <p className="text-xs text-gray-500 mb-1">Your reset link (expires in 2 hours):</p>
                <div className="p-3 bg-gray-50 border rounded-lg text-xs break-all text-gray-700 select-all">
                  {result.resetLink}
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  Copy this link and open it in your browser to set a new password.
                </p>
              </div>
            )}
            <a href="/login" className="block text-center text-sm text-brand-600 hover:underline mt-2">
              Back to login
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Email Address</label>
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Generating…' : 'Get Reset Link'}
            </button>
            <p className="text-center text-sm text-gray-500">
              <a href="/login" className="text-brand-600 hover:underline">Back to login</a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
