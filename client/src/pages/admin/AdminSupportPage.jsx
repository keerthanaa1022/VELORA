import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminSupportPage() {
  const [data, setData] = useState({ enquiries: [], complaints: [], serviceRequests: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/operations/support');
      setData(res.data.data || { enquiries: [], complaints: [], serviceRequests: [] });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const act = async (fn, msg) => {
    setError('');
    setSuccess('');
    try {
      await fn();
      setSuccess(msg);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-8">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
        Hotel Services, Enquiries &amp; Complaints
      </h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {/* Service Requests */}
      <div className="card-luxury p-5">
        <h2 className="font-heading text-xl">Guest Hotel Service Requests</h2>
        <div className="mt-3 space-y-2 text-xs">
          {data.serviceRequests.map((sr) => (
            <div key={sr.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
              <div>
                <strong>{sr.requestNumber}</strong> · {sr.hotelService?.name} ({sr.booking?.bookingReference}) · <strong>{sr.status}</strong>
              </div>
              <div className="flex gap-2">
                {sr.status === 'REQUESTED' && (
                  <button type="button" onClick={() => act(() => api.patch(`/services/requests/${sr.id}/status`, { status: 'ACCEPTED' }), 'Service accepted')} className="rounded bg-velora-emerald px-2 py-1 text-white">Accept</button>
                )}
                {sr.status === 'ACCEPTED' && (
                  <button type="button" onClick={() => act(() => api.patch(`/services/requests/${sr.id}/status`, { status: 'COMPLETED' }), 'Service completed')} className="rounded bg-velora-sand px-2 py-1 font-bold text-velora-emerald-dark">Complete</button>
                )}
              </div>
            </div>
          ))}
          {data.serviceRequests.length === 0 && <p className="text-velora-sage">No active service requests.</p>}
        </div>
      </div>

      {/* Enquiries (including transport) */}
      <div className="card-luxury p-5">
        <h2 className="font-heading text-xl">Transport, Group &amp; Concierge Enquiries</h2>
        <div className="mt-3 space-y-2 text-xs">
          {data.enquiries.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
              <div>
                <strong>{e.enquiryNumber}</strong> · {e.enquiryType} · {e.name} ({e.email}) — {e.subject} · <strong>{e.status}</strong>
              </div>
              {e.status !== 'RESOLVED' && (
                <button type="button" onClick={() => act(() => api.patch(`/support/enquiries/${e.id}`, { status: 'COORDINATED', staffNotes: 'Coordinated by staff' }), 'Enquiry updated')} className="rounded border border-velora-soft-sage px-2 py-1">Mark Coordinated</button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Complaint Tickets */}
      <div className="card-luxury p-5">
        <h2 className="font-heading text-xl">Complaint Tickets &amp; Escalations</h2>
        <div className="mt-3 space-y-2 text-xs">
          {data.complaints.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
              <div>
                <strong>{c.ticketNumber}</strong> · Priority: <strong>{c.priority}</strong> · Esc Lvl {c.escalationLevel} · {c.subject} · <strong>{c.status}</strong>
              </div>
              <div className="flex gap-2">
                {c.status !== 'RESOLVED' && (
                  <>
                    <button type="button" onClick={() => act(() => api.post(`/support/complaints/${c.id}/escalate`, { reason: 'Escalated to senior management' }), 'Complaint escalated')} className="rounded bg-amber-600 px-2 py-1 font-bold text-white">Escalate</button>
                    <button type="button" onClick={() => act(() => api.patch(`/support/complaints/${c.id}`, { status: 'RESOLVED', resolutionNotes: 'Resolved by hospitality leadership' }), 'Complaint resolved')} className="rounded bg-velora-emerald px-2 py-1 font-bold text-white">Resolve</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
