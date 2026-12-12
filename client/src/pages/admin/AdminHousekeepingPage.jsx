import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

const HK_STATUSES = [
  'CLEAN',
  'DIRTY',
  'CLEANING_IN_PROGRESS',
  'INSPECTED',
  'READY_FOR_OCCUPANCY',
  'UNDER_MAINTENANCE',
];

export default function AdminHousekeepingPage() {
  const [rooms, setRooms] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, tRes] = await Promise.all([api.get('/admin/rooms'), api.get('/admin/housekeeping/tasks')]);
      setRooms(rRes.data.data || []);
      setTasks(tRes.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateStatus = async (roomId, housekeepingStatus) => {
    setError('');
    setSuccess('');
    try {
      await api.patch(`/admin/rooms/${roomId}/housekeeping`, { housekeepingStatus });
      setSuccess(`Updated room status to ${housekeepingStatus}.`);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Housekeeping Operations</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {tasks.length > 0 && (
        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">Active Housekeeping Tasks</h2>
          <ul className="mt-3 space-y-2 text-xs">
            {tasks.slice(0, 10).map((t) => (
              <li key={t.id} className="flex justify-between border-b border-velora-soft-sage/50 pb-1.5 dark:border-velora-charcoal">
                <span>
                  <strong>{t.property?.name}</strong> · Room {t.room?.roomNumber} · {t.taskType} — {t.notes}
                </span>
                <span className="font-bold">{t.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Property</th>
              <th className="p-3">Room #</th>
              <th className="p-3">Current Status</th>
              <th className="p-3">Bookable</th>
              <th className="p-3">Update Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {rooms.slice(0, 80).map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-bold">{r.property?.name}</td>
                <td className="p-3 font-mono">{r.roomNumber}</td>
                <td className="p-3 font-bold">{r.housekeepingStatus}</td>
                <td className="p-3">{r.isBookable ? 'Yes' : 'No'}</td>
                <td className="p-3">
                  <select
                    aria-label={`Housekeeping status for room ${r.roomNumber}`}
                    value={r.housekeepingStatus}
                    onChange={(e) => updateStatus(r.id, e.target.value)}
                    className="input-field py-1 text-xs"
                  >
                    {HK_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
