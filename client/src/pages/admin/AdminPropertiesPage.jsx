import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminPropertiesPage() {
  const { hasPermission } = useAuth();
  const [properties, setProperties] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const pRes = await api.get('/admin/properties');
      setProperties(pRes.data.data || []);
      if (hasPermission('properties:approve')) {
        const aRes = await api.get('/admin/content-approvals');
        setApprovals(aRes.data.data || []);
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

  const editTagline = async (prop) => {
    const tagline = window.prompt(`Update tagline for ${prop.name}:`, prop.tagline);
    if (!tagline || tagline === prop.tagline) return;
    try {
      const res = await api.patch(`/admin/properties/${prop.id}`, { tagline });
      setSuccess(
        res.data.data.requiresApproval
          ? 'Update submitted to Central Management for content approval.'
          : 'Property updated successfully.'
      );
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const reviewApproval = async (id, status) => {
    try {
      await api.post(`/admin/content-approvals/${id}/review`, { status, reviewNotes: `Reviewed: ${status}` });
      setSuccess(`Content approval ${status}.`);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Property &amp; Content Management</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {approvals.length > 0 && (
        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">Pending Content Approvals (Central Management)</h2>
          <div className="mt-3 space-y-2 text-xs">
            {approvals.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
                <div>
                  <strong>{a.property?.name}</strong> · {a.changeSummary} (by {a.submittedBy?.firstName}) · <strong>{a.status}</strong>
                </div>
                {a.status === 'PENDING_REVIEW' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => reviewApproval(a.id, 'APPROVED')} className="rounded bg-velora-emerald px-2 py-1 font-bold text-white">Approve</button>
                    <button type="button" onClick={() => reviewApproval(a.id, 'REJECTED')} className="rounded bg-red-600 px-2 py-1 font-bold text-white">Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {properties.map((p) => (
          <div key={p.id} className="card-luxury p-5 space-y-2">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-mono text-velora-sage">{p.code}</span>
                <h2 className="font-heading text-xl">{p.name} — {p.city}</h2>
              </div>
              {hasPermission('properties:write') && (
                <button type="button" onClick={() => editTagline(p)} className="btn-secondary px-3 py-1 text-xs">
                  Edit Content
                </button>
              )}
            </div>
            <p className="text-xs text-velora-sage">{p.tagline}</p>
            <p className="text-xs">
              Rooms: <strong>{p._count?.rooms}</strong> · Bookings: <strong>{p._count?.bookings}</strong> · Check-in {p.checkInTime} / Out {p.checkOutTime}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
