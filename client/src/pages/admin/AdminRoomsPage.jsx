import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminRoomsPage() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/rooms');
      setRooms(res.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const blockRoom = async (room) => {
    const reason = window.prompt(`Reason for blocking Room ${room.roomNumber}:`);
    if (!reason) return;
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    try {
      await api.post('/admin/room-blocks', {
        propertyId: room.propertyId,
        roomId: room.id,
        blockType: 'OPERATIONAL',
        reason,
        startDate: today,
        endDate: nextWeek,
      });
      setSuccess(`Room ${room.roomNumber} blocked.`);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const releaseBlock = async (blockId) => {
    try {
      await api.post(`/admin/room-blocks/${blockId}/release`);
      setSuccess('Room block released.');
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Rooms &amp; Inventory Control</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Property</th>
              <th className="p-3">Room #</th>
              <th className="p-3">Category</th>
              <th className="p-3">Housekeeping</th>
              <th className="p-3">Bookable</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {rooms.slice(0, 100).map((r) => (
              <tr key={r.id}>
                <td className="p-3 font-bold">{r.property?.name}</td>
                <td className="p-3 font-mono">{r.roomNumber} (Fl {r.floor})</td>
                <td className="p-3">{r.roomType?.displayName}</td>
                <td className="p-3">{r.housekeepingStatus}</td>
                <td className="p-3">
                  <span className={`rounded px-2 py-0.5 font-bold ${r.isBookable ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {r.isBookable ? 'Bookable' : 'Blocked'}
                  </span>
                </td>
                <td className="p-3">
                  {r.roomBlocks?.length > 0 ? (
                    <button type="button" onClick={() => releaseBlock(r.roomBlocks[0].id)} className="rounded bg-velora-emerald px-2 py-1 font-bold text-white">
                      Release Block
                    </button>
                  ) : (
                    <button type="button" onClick={() => blockRoom(r)} className="rounded border border-velora-soft-sage px-2 py-1">
                      Block Room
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
