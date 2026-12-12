import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert } from '../../components/ui/Feedback';

export default function AdminAuditPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/audit-logs')
      .then((res) => setLogs(res.data.data || []))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState />;
  if (error) return <ErrorAlert message={error} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Audit Trail (7-Year Retention)</h1>
        <p className="text-xs text-velora-sage">Immutable log of authentication, reservations, payments, refunds, maintenance, overrides, and admin actions.</p>
      </div>
      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Timestamp</th>
              <th className="p-3">Actor</th>
              <th className="p-3">Action</th>
              <th className="p-3">Entity</th>
              <th className="p-3">Property</th>
              <th className="p-3">Changes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-3 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="p-3">{l.actor?.email || l.actorRole || 'SYSTEM'}</td>
                <td className="p-3 font-mono font-bold">{l.action}</td>
                <td className="p-3">{l.entityType}</td>
                <td className="p-3">{l.property?.name || 'Global'}</td>
                <td className="p-3 max-w-xs truncate font-mono text-[11px]">{l.changesJson ? JSON.stringify(l.changesJson) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
