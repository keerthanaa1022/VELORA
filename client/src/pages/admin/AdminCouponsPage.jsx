import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AdminCouponsPage() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [form, setForm] = useState({
    name: '',
    description: '',
    code: '',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    maxDiscountInr: 4000,
    minBookingAmountInr: 10000,
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
  });

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/coupons');
      setCampaigns(res.data.data || []);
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
      await api.post('/admin/coupons', {
        ...form,
        discountValue: Number(form.discountValue),
        maxDiscountInr: Number(form.maxDiscountInr),
        minBookingAmountInr: Number(form.minBookingAmountInr),
      });
      setSuccess(`Coupon campaign "${form.code.toUpperCase()}" created.`);
      setForm((prev) => ({ ...prev, name: '', description: '', code: '' }));
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Coupons &amp; Promotional Campaigns</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <form onSubmit={handleCreate} className="card-luxury grid gap-3 p-5 sm:grid-cols-3">
        <h2 className="sm:col-span-3 font-heading text-xl">Create New Promotional Campaign</h2>
        <input required placeholder="Campaign Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" />
        <input required placeholder="Promo Code (e.g. MONSOON20)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="input-field uppercase" />
        <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })} className="input-field">
          <option value="PERCENTAGE">Percentage (%)</option>
          <option value="FIXED_INR">Fixed Amount (INR)</option>
        </select>
        <input type="number" required placeholder="Discount Value" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} className="input-field" />
        <input type="number" placeholder="Min Booking INR" value={form.minBookingAmountInr} onChange={(e) => setForm({ ...form, minBookingAmountInr: e.target.value })} className="input-field" />
        <input type="number" placeholder="Max Discount INR" value={form.maxDiscountInr} onChange={(e) => setForm({ ...form, maxDiscountInr: e.target.value })} className="input-field" />
        <input required placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field sm:col-span-3" />
        <button type="submit" className="btn-primary sm:col-span-3">Launch Campaign</button>
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        {campaigns.map((c) => (
          <div key={c.id} className="card-luxury p-5 text-sm">
            <h3 className="font-heading text-xl">{c.name}</h3>
            <p className="text-xs text-velora-sage">{c.description}</p>
            <p className="mt-2 font-mono text-xs font-bold">
              Codes: {c.coupons.map((cp) => `${cp.code} (${cp.usageCount} uses)`).join(', ')}
            </p>
            <p className="mt-1 text-xs">
              {c.discountType === 'PERCENTAGE' ? `${c.discountValue}% off` : `₹${c.discountValue} off`} · Min ₹{c.minBookingAmountInr}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
