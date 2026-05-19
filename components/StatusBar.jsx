'use client';
import { useState, useEffect } from 'react';
import { useAuth } from '@/components/AuthProvider';

export default function StatusBar() {
  const { apiFetch }        = useAuth();
  const [devices, setDevices] = useState([]);
  const [day,     setDay]     = useState(null);
  const [selDevice, setSelDevice] = useState(null);
  const [receipts, setReceipts]   = useState(0);

  useEffect(() => {
    apiFetch('/api/devices').then(res => {
      if (res?.data?.length) {
        setDevices(res.data);
        setSelDevice(res.data[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selDevice) return;
    apiFetch(`/api/fiscal/day?deviceId=${selDevice}`).then(res => {
      if (res?.data) {
        setDay(res.data);
        setReceipts(res.data.receipt_count || 0);
      }
    });
  }, [selDevice]);

  const isRegistered = devices.length > 0;
  const isOpen       = day?.status === 'FiscalDayOpened';

  const pills = [
    {
      label: 'Configuration',
      value: isRegistered ? 'Active' : 'Inactive',
      color: isRegistered ? 'bg-green-100 text-green-700 border-green-200' : 'bg-red-100 text-red-700 border-red-200',
      dot:   isRegistered ? 'bg-green-500' : 'bg-red-500',
    },
    {
      label: 'Device',
      value: isRegistered ? 'Registered' : 'Not Registered',
      color: isRegistered ? 'bg-green-100 text-green-700 border-green-200' : 'bg-yellow-100 text-yellow-700 border-yellow-200',
      dot:   isRegistered ? 'bg-green-500' : 'bg-yellow-500',
    },
    {
      label: 'Fiscal Day',
      value: isOpen ? `Open #${day.fiscal_day_no}` : (day ? `Closed #${day.fiscal_day_no}` : 'Not Started'),
      color: isOpen ? 'bg-green-100 text-green-700 border-green-200' : 'bg-gray-100 text-gray-600 border-gray-200',
      dot:   isOpen ? 'bg-green-500 animate-pulse' : 'bg-gray-400',
    },
    {
      label  : "Today's Receipts",
      value  : receipts,
      color  : 'bg-brand-50 text-brand-700 border-brand-200',
      dot    : 'bg-brand-500',
    },
  ];

  return (
    <div className="bg-white border-b border-gray-200 px-8 py-3">
      <div className="flex items-center gap-3 flex-wrap">
        {pills.map(p => (
          <div key={p.label}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium ${p.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${p.dot}`} />
            <span className="text-gray-500">{p.label}:</span>
            <span className="font-semibold">{p.value}</span>
          </div>
        ))}

        {devices.length > 1 && (
          <select
            className="ml-auto text-xs border border-gray-200 rounded-full px-3 py-1.5 bg-white text-gray-600"
            value={selDevice || ''}
            onChange={e => setSelDevice(e.target.value)}>
            {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}
