import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminMaintenancePage() {
  const [requests, setRequests] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    propertyId: '',
    roomId: '',
    title: '',
    description: '',
    severity: 'HIGH',
    confirmImmediately: true,
  });

  const load = async () => {
    setLoading(true);
    try {
      const [mRes, rRes] = await Promise.all([api.get('/admin/maintenance'), api.get('/admin/rooms')]);
      setRequests(mRes.data.data || []);
      const rList = rRes.data.data || [];
      setRooms(rList);
      if (rList[0] && !form.roomId) {
        setForm((prev) => ({ ...prev, propertyId: rList[0].propertyId, roomId: rList[0].id }));
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      const selectedRoom = rooms.find((r) => r.id === form.roomId);
      await api.post('/admin/maintenance', {
        ...form,
        propertyId: selectedRoom?.propertyId || form.propertyId,
      });
      setSuccess('Maintenance issue logged. Confirmed issues automatically block the room from bookings.');
      setForm((prev) => ({ ...prev, title: '', description: '' }));
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await api.patch(`/admin/maintenance/${id}`, { status });
      setSuccess(`Maintenance updated to ${status}. Closed repairs require housekeeping inspection before re-listing.`);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Maintenance &amp; Engineering</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <form onSubmit={handleCreate} className="card-luxury grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="sm:col-span-2 font-heading text-xl">Report / Confirm Maintenance Issue</h2>
        <select value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })} className="input-field">
          {rooms.slice(0, 60).map((r) => (
            <option key={r.id} value={r.id}>{r.property?.name} — Room {r.roomNumber}</option>
          ))}
        </select>
        <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="input-field">
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="CRITICAL">Critical</option>
        </select>
        <input required placeholder="Issue Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field sm:col-span-2" />
        <textarea required rows={2} placeholder="Description..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field sm:col-span-2" />
        <label className="flex items-center gap-2 text-xs sm:col-span-2">
          <input type="checkbox" checked={form.confirmImmediately} onChange={(e) => setForm({ ...form, confirmImmediately: e.target.checked })} />
          Confirm immediately (automatically blocks room from booking inventory)
        </label>
        <button type="submit" className="btn-primary sm:col-span-2">Log Maintenance Request</button>
      </form>

      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Property / Room</th>
              <th className="p-3">Issue</th>
              <th className="p-3">Severity</th>
              <th className="p-3">Status</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {requests.map((m) => (
              <tr key={m.id}>
                <td className="p-3"><strong>{m.property?.name}</strong> · Rm {m.room?.roomNumber}</td>
                <td className="p-3"><strong>{m.title}</strong><div className="text-velora-sage">{m.description}</div></td>
                <td className="p-3">{m.severity}</td>
                <td className="p-3 font-bold">{m.status}</td>
                <td className="p-3">
                  {m.status !== 'CLOSED' && (
                    <button type="button" onClick={() => updateStatus(m.id, 'CLOSED')} className="rounded bg-velora-emerald px-2 py-1 font-bold text-white">
                      Mark Repaired &amp; Send to HK Inspection
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
