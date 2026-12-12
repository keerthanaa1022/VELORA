import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert } from '../../components/ui/Feedback';

export default function AdminImportsPage() {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/imports')
      .then((res) => setBatches(res.data.data || []))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState />;
  if (error) return <ErrorAlert message={error} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Messy Data Import &amp; Quarantine Pipeline
        </h1>
        <p className="text-xs text-velora-sage">
          Preserves original raw imported payloads, normalizes valid labels/currencies, flags duplicates, and quarantines invalid dates/records without silent modification.
        </p>
      </div>

      {batches.map((b) => (
        <div key={b.id} className="card-luxury p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-xl">{b.batchName} ({b.sourceType})</h2>
              <p className="text-xs text-velora-sage">
                Total: {b.totalRecords} · Valid Normalized: {b.validRecords} · Quarantined: {b.quarantinedRecords} · Duplicates Flagged: {b.duplicateRecords}
              </p>
            </div>
            <span className="rounded bg-velora-soft-sage/60 px-2.5 py-1 text-xs font-bold">{b.status}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-velora-soft-sage text-velora-sage dark:border-velora-charcoal">
                <tr>
                  <th className="p-2">Row</th>
                  <th className="p-2">Source Ref</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Validation Errors / Normalization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-soft-sage/40 dark:divide-velora-charcoal">
                {b.records.map((r) => (
                  <tr key={r.id}>
                    <td className="p-2">{r.sourceRowNumber}</td>
                    <td className="p-2 font-mono">{r.sourceIdentifier || '—'}</td>
                    <td className="p-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-bold ${
                          r.status === 'VALID_NORMALIZED'
                            ? 'bg-green-100 text-green-800'
                            : r.status === 'QUARANTINED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="p-2">
                      {r.validationErrorsJson ? (
                        <span className="text-red-700 dark:text-red-300">{r.validationErrorsJson.join('; ')}</span>
                      ) : (
                        <span className="text-velora-sage">
                          Normalized: {r.normalizedPayloadJson?.roomCategory || r.normalizedPayloadJson?.propertyCode}{' '}
                          {r.normalizedPayloadJson?.reportingAmountInr ? `(₹${r.normalizedPayloadJson.reportingAmountInr})` : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
