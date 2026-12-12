import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminFinancePage() {
  const { hasPermission } = useAuth();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/payments');
      setPayments(res.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRefund = async (payment) => {
    const amountStr = window.prompt(`Captured: ${payment.currency} ${payment.amount}. Enter refund amount:`);
    if (!amountStr) return;
    const reason = window.prompt('Enter refund reason:');
    if (!reason) return;
    try {
      await api.post('/admin/refunds', {
        paymentId: payment.id,
        amount: Number(amountStr),
        reason,
      });
      setSuccess('Refund initiated (processing within 3 business days).');
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Finance, Payments &amp; Refunds</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Booking</th>
              <th className="p-3">Gateway / Method</th>
              <th className="p-3">Amount (INR Rep.)</th>
              <th className="p-3">Status / Refunds</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="p-3">{p.createdAt.slice(0, 10)}</td>
                <td className="p-3 font-mono font-bold">{p.booking?.bookingReference}</td>
                <td className="p-3">{p.gateway} ({p.method || p.paymentType})</td>
                <td className="p-3">
                  <strong>{p.currency} {Number(p.amount).toLocaleString()}</strong>
                  <div className="text-velora-sage">₹{Number(p.reportingAmountInr).toLocaleString()}</div>
                </td>
                <td className="p-3">
                  <span className="font-bold">{p.status}</span>
                  {p.refunds?.length > 0 && (
                    <div className="text-velora-sage">
                      Refunded: {p.refunds.map((r) => `${r.currency} ${r.amount} (${r.status})`).join(', ')}
                    </div>
                  )}
                </td>
                <td className="p-3">
                  {hasPermission('refunds:process') && ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(p.status) && (
                    <button type="button" onClick={() => handleRefund(p)} className="rounded bg-velora-emerald px-2 py-1 font-bold text-white">
                      Process Refund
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
