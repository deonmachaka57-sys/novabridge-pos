'use client';
import { useState, useEffect } from 'react';
import AppLayout from '@/components/AppLayout';
import { useAuth } from '@/components/AuthProvider';

function SubmitFileInner() {
  const { apiFetch }            = useAuth();
  const [devices, setDevices]   = useState([]);
  const [deviceId, setDeviceId] = useState('');
  const [file,    setFile]      = useState(null);
  const [busy,    setBusy]      = useState(false);
  const [result,  setResult]    = useState(null);
  const [error,   setError]     = useState('');
  const [history, setHistory]   = useState([]);

  useEffect(() => {
    apiFetch('/api/devices').then(res => {
      if (res?.data) { setDevices(res.data); if (res.data[0]) setDeviceId(res.data[0].id); }
    });
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!file) return setError('Select a file to upload');
    setBusy(true); setError('');

    try {
      const text = await file.text();
      let fileObject;
      try { fileObject = JSON.parse(text); }
      catch { throw new Error('Invalid file format — must be a valid JSON file'); }

      const res = await apiFetch('/api/fiscal/file', {
        method: 'POST',
        body: JSON.stringify({ deviceId, fileObject }),
      });
      if (!res?.success) throw new Error(res?.message || 'Upload failed');
      setResult(res.data);
      setHistory(h => [{ ...res.data, fileName: file.name, uploadedAt: new Date().toLocaleString() }, ...h]);
      setFile(null);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const statusBadge = s => ({
    FileProcessingIsSuccessful: 'bg-green-100 text-green-700',
    FileProcessingWithErrors:   'bg-red-100 text-red-700',
    FileProcessingInProgress:   'bg-yellow-100 text-yellow-700',
    WaitingForPreviousFile:     'bg-gray-100 text-gray-600',
  }[s] || 'bg-gray-100 text-gray-600');

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Submit File</h1>
        <p className="text-gray-500 text-sm mt-1">Upload offline fiscal day files to ZIMRA</p>
      </div>

      {/* Info box */}
      <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-700 space-y-1">
        <p className="font-medium">📤 Offline Mode File Submission</p>
        <p>Use this when your device operates in offline mode. Export the JSON file from your fiscal device and upload it here.</p>
        <p>Files must be under 3MB and contain data from a single fiscal day only.</p>
      </div>

      <div className="card">
        {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
        {result && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">
            ✅ File submitted — Operation ID: <strong>{result.operationID}</strong>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Device</label>
            <select className="input" value={deviceId} onChange={e => setDeviceId(e.target.value)}>
              {devices.length === 0 && <option>No devices</option>}
              {devices.map(d => <option key={d.id} value={d.id}>{d.serial_no} — {d.operating_mode}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Fiscal Day File (JSON)</label>
            <div className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors
              ${file ? 'border-brand-400 bg-brand-50' : 'border-gray-300 hover:border-gray-400'}`}>
              <input type="file" accept=".json" className="hidden" id="file-input"
                onChange={e => { setFile(e.target.files[0]); setResult(null); }} />
              <label htmlFor="file-input" className="cursor-pointer">
                {file ? (
                  <div>
                    <p className="text-brand-700 font-medium text-lg">📄 {file.name}</p>
                    <p className="text-brand-500 text-sm mt-1">{(file.size / 1024).toFixed(1)} KB</p>
                    <p className="text-xs text-gray-400 mt-2">Click to change file</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-4xl mb-3">📁</p>
                    <p className="text-gray-600 font-medium">Click to select JSON file</p>
                    <p className="text-gray-400 text-sm mt-1">or drag and drop</p>
                    <p className="text-xs text-gray-400 mt-2">Max 3MB · JSON format only</p>
                  </div>
                )}
              </label>
            </div>
          </div>
          <button type="submit" disabled={busy || !file} className="btn-primary w-full py-3">
            {busy ? 'Uploading…' : '📤 Submit File to ZIMRA'}
          </button>
        </form>
      </div>

      {/* Upload history */}
      {history.length > 0 && (
        <div className="card mt-6">
          <h2 className="font-semibold mb-4">Upload History</h2>
          <div className="space-y-3">
            {history.map((h, i) => (
              <div key={i} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg text-sm">
                <div>
                  <p className="font-medium">{h.fileName}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{h.uploadedAt} · ID: {h.operationID}</p>
                </div>
                <span className={`badge ${statusBadge(h.status)}`}>
                  {h.status?.replace('FileProcessing','') || 'Submitted'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SubmitFilePage() {
  return <AppLayout><SubmitFileInner /></AppLayout>;
}
