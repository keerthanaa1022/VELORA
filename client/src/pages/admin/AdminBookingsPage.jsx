import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Search } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

function offsetDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export default function AdminBookingsPage() {
  const { hasPermission } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [properties, setProperties] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState({
    propertyId: '',
    roomTypeId: '',
    ratePlanId: '',
    checkIn: offsetDate(0),
    checkOut: offsetDate(2),
    adultsCount: 2,
    guestEmail: '',
    guestFirstName: '',
    guestLastName: '',
    collectImmediatePayment: true,
    paymentMethod: 'POS_CARD',
  });
  const [propDetail, setPropDetail] = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      const res = await api.get(`/admin/bookings?${params.toString()}`);
      setBookings(res.data.data.items || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadBookings();
    api.get('/admin/properties').then((res) => {
      const list = res.data.data || [];
      setProperties(list);
      if (list[0]) setWalkInForm((prev) => ({ ...prev, propertyId: list[0].id }));
    }).catch(() => {});
  }, [loadBookings]);

  useEffect(() => {
    if (!walkInForm.propertyId) return;
    api.get(`/properties/${walkInForm.propertyId}`).then((res) => {
      const p = res.data.data;
      setPropDetail(p);
      if (p.roomTypes[0]) {
        setWalkInForm((prev) => ({
          ...prev,
          roomTypeId: p.roomTypes[0].id,
          ratePlanId: p.roomTypes[0].ratePlans?.[0]?.ratePlanId || '',
        }));
      }
    }).catch(() => {});
  }, [walkInForm.propertyId]);

  const handleAction = async (fn, msg) => {
    setError('');
    setSuccess('');
    try {
      await fn();
      setSuccess(msg);
      loadBookings();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleWalkInSubmit = async (e) => {
    e.preventDefault();
    await handleAction(async () => {
      await api.post('/admin/bookings/walk-in', walkInForm);
      setWalkInOpen(false);
    }, 'Walk-in reservation created.');
  };

  const handlePriceOverrideRequest = async (booking) => {
    const revised = window.prompt(
      `Current total: ${booking.currency} ${booking.totalAmount}. Enter revised amount:`,
      String(booking.totalAmount)
    );
    if (!revised) return;
    const reason = window.prompt('Enter justification reason for override:');
    if (!reason) return;
    await handleAction(
      () => api.post(`/admin/bookings/${booking.id}/price-override`, { revisedAmount: Number(revised), reason }),
      'Price override request submitted for Property Manager approval.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Booking Administration &amp; Front Desk
        </h1>
        {hasPermission('bookings:walkin') && (
          <button type="button" onClick={() => setWalkInOpen(true)} className="btn-primary text-xs">
            <Plus className="h-4 w-4" /> New Walk-in Booking
          </button>
        )}
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-3 h-4 w-4 text-velora-sage" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search reference, guest name or email..."
            className="input-field pl-9"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field w-48">
          <option value="">All Statuses</option>
          <option value="PENDING_PAYMENT">Pending Payment</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="CHECKED_IN">Checked In</option>
          <option value="CHECKED_OUT">Checked Out</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="NO_SHOW">No Show</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <div className="card-luxury overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
              <tr>
                <th className="p-3">Reference</th>
                <th className="p-3">Property</th>
                <th className="p-3">Guest</th>
                <th className="p-3">Dates</th>
                <th className="p-3">Status / Payment</th>
                <th className="p-3">Total / Paid</th>
                <th className="p-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
              {bookings.map((b) => {
                const pendingOverride = b.priceOverrides?.find((o) => o.status === 'PENDING');
                return (
                  <tr key={b.id}>
                    <td className="p-3 font-mono font-bold">{b.bookingReference}</td>
                    <td className="p-3">{b.property?.name}</td>
                    <td className="p-3">
                      <div className="font-bold">{b.guest?.firstName} {b.guest?.lastName}</div>
                      <div className="text-velora-sage">{b.guest?.email}</div>
                    </td>
                    <td className="p-3">
                      {b.checkInDate.slice(0, 10)} → {b.checkOutDate.slice(0, 10)} ({b.nights}n)
                    </td>
                    <td className="p-3">
                      <span className="rounded bg-velora-soft-sage/60 px-1.5 py-0.5 font-bold">{b.status}</span>
                      <div className="mt-1 text-velora-sage">{b.paymentStatus}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold">{b.currency} {Number(b.totalAmount).toLocaleString()}</div>
                      <div className="text-velora-sage">Paid: {Number(b.paidAmount).toLocaleString()}</div>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {b.status === 'CONFIRMED' && hasPermission('bookings:write') && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(
                                  () =>
                                    api.post(`/admin/bookings/${b.id}/check-in`, {
                                      verifyAllAdults: true,
                                      collectBalanceAmount: Math.max(0, Number(b.totalAmount) - Number(b.paidAmount)),
                                    }),
                                  `Checked in ${b.bookingReference}`
                                )
                              }
                              className="rounded bg-velora-emerald px-2 py-1 font-bold text-white"
                            >
                              Check-In
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAction(() => api.post(`/admin/bookings/${b.id}/no-show`), 'Marked as NO_SHOW')
                              }
                              className="rounded border border-velora-soft-sage px-2 py-1 font-bold"
                            >
                              No-Show
                            </button>
                          </>
                        )}
                        {b.status === 'CHECKED_IN' && hasPermission('bookings:write') && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAction(() => api.post(`/admin/bookings/${b.id}/check-out`), `Checked out ${b.bookingReference}`)
                            }
                            className="rounded bg-velora-sand px-2 py-1 font-bold text-velora-emerald-dark"
                          >
                            Check-Out
                          </button>
                        )}
                        {hasPermission('bookings:override_request') && ['CONFIRMED', 'PENDING_PAYMENT'].includes(b.status) && (
                          <button
                            type="button"
                            onClick={() => handlePriceOverrideRequest(b)}
                            className="rounded border border-velora-soft-sage px-2 py-1"
                          >
                            Override ₹
                          </button>
                        )}
                        {pendingOverride && hasPermission('bookings:override_approve') && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAction(
                                () =>
                                  api.post(`/admin/price-overrides/${pendingOverride.id}/review`, {
                                    status: 'APPROVED',
                                    reviewNotes: 'Approved via Admin Portal',
                                  }),
                                'Price override approved'
                              )
                            }
                            className="rounded bg-amber-600 px-2 py-1 font-bold text-white"
                          >
                            Approve ₹{Number(pendingOverride.revisedAmount)}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Walk-in Modal */}
      {walkInOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleWalkInSubmit} className="card-luxury w-full max-w-lg space-y-3 p-6">
            <h2 className="font-heading text-2xl">Front Desk Walk-in Booking</h2>
            <select
              value={walkInForm.propertyId}
              onChange={(e) => setWalkInForm({ ...walkInForm, propertyId: e.target.value })}
              className="input-field"
            >
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {propDetail && (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={walkInForm.roomTypeId}
                  onChange={(e) => setWalkInForm({ ...walkInForm, roomTypeId: e.target.value })}
                  className="input-field"
                >
                  {propDetail.roomTypes.map((rt) => <option key={rt.id} value={rt.id}>{rt.displayName}</option>)}
                </select>
                <select
                  value={walkInForm.ratePlanId}
                  onChange={(e) => setWalkInForm({ ...walkInForm, ratePlanId: e.target.value })}
                  className="input-field"
                >
                  {(propDetail.roomTypes.find((r) => r.id === walkInForm.roomTypeId)?.ratePlans || [])
                    .filter((rp) => rp.currency === 'INR')
                    .map((rp) => <option key={rp.ratePlanId} value={rp.ratePlanId}>{rp.name}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={walkInForm.checkIn} onChange={(e) => setWalkInForm({ ...walkInForm, checkIn: e.target.value })} className="input-field" />
              <input type="date" value={walkInForm.checkOut} onChange={(e) => setWalkInForm({ ...walkInForm, checkOut: e.target.value })} className="input-field" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Guest First Name" value={walkInForm.guestFirstName} onChange={(e) => setWalkInForm({ ...walkInForm, guestFirstName: e.target.value })} className="input-field" />
              <input required placeholder="Guest Last Name" value={walkInForm.guestLastName} onChange={(e) => setWalkInForm({ ...walkInForm, guestLastName: e.target.value })} className="input-field" />
            </div>
            <input required type="email" placeholder="Guest Email" value={walkInForm.guestEmail} onChange={(e) => setWalkInForm({ ...walkInForm, guestEmail: e.target.value })} className="input-field" />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={walkInForm.collectImmediatePayment} onChange={(e) => setWalkInForm({ ...walkInForm, collectImmediatePayment: e.target.checked })} />
              Collect full payment immediately at Front Desk (POS/Cash)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setWalkInOpen(false)} className="btn-ghost">Cancel</button>
              <button type="submit" className="btn-primary">Create Walk-in Booking</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
