'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function TaxesInner() {
  const { apiFetch }      = useAuth();
  const [taxes,  setTaxes]  = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load taxes from device config
    apiFetch('/api/devices').then(async res => {
      if (res?.data?.length) {
        const device = res.data[0];
        if (device.applicable_taxes) {
          setTaxes(device.applicable_taxes);
        } else {
          // Fallback — shown before GetConfig has run; taxCodes match ZIMRA v7.2 defaults
          setTaxes([
            { taxID: 1, taxName: 'VAT Standard Rate', taxPercent: 15,   taxCode: 'C', taxValidFrom: '2024-01-01', taxValidTill: null },
            { taxID: 2, taxName: 'VAT Zero Rate',     taxPercent: 0,    taxCode: 'B', taxValidFrom: '2024-01-01', taxValidTill: null },
            { taxID: 3, taxName: 'VAT Exempt',        taxPercent: null, taxCode: 'D', taxValidFrom: '2024-01-01', taxValidTill: null },
          ]);
        }
      }
      setLoading(false);
    });
  }, []);

  const taxBadge = pct => {
    if (pct === null || pct === undefined) return 'bg-gray-100 text-gray-600';
    if (pct === 0)  return 'bg-blue-100 text-blue-700';
    if (pct === 15) return 'bg-green-100 text-green-700';
    return 'bg-yellow-100 text-yellow-700';
  };

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Tax Management</h1>
        <p className="text-gray-500 text-sm mt-1">Applicable tax rates for your device</p>
      </div>

      <div className="card p-0 overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-400">Loading…</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr className="text-left text-gray-500">
                <th className="px-6 py-3 font-medium">Tax ID</th>
                <th className="px-6 py-3 font-medium">Tax Name</th>
                <th className="px-6 py-3 font-medium">Code</th>
                <th className="px-6 py-3 font-medium">Rate</th>
                <th className="px-6 py-3 font-medium">Valid From</th>
                <th className="px-6 py-3 font-medium">Valid Till</th>
                <th className="px-6 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {taxes.map(t => {
                const isActive = !t.taxValidTill || new Date(t.taxValidTill) > new Date();
                return (
                  <tr key={t.taxID} className="hover:bg-gray-50">
                    <td className="px-6 py-4 font-mono text-xs">{t.taxID}</td>
                    <td className="px-6 py-4 font-medium">{t.taxName}</td>
                    <td className="px-6 py-4">
                      <span className="badge bg-gray-100 text-gray-700">{t.taxCode || '—'}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`badge ${taxBadge(t.taxPercent)}`}>
                        {t.taxPercent !== null && t.taxPercent !== undefined ? `${t.taxPercent}%` : 'Exempt'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-500">
                      {t.taxValidFrom ? new Date(t.taxValidFrom).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-6 py-4 text-gray-500">
                      {t.taxValidTill ? new Date(t.taxValidTill).toLocaleDateString() : 'No expiry'}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`badge ${isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {isActive ? 'Active' : 'Expired'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700">
        💡 Tax rates are configured by ZIMRA and loaded automatically when you register your device and call getConfig.
      </div>
    </div>
  );
}

export default function TaxesPage() {
  return <AppLayout><TaxesInner /></AppLayout>;
}
