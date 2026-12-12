import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, FileDown, Star, Sparkles, XCircle, CreditCard } from 'lucide-react';
import api, { extractErrorMessage, getAccessToken } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, EmptyState, ErrorAlert, SuccessBanner, ConfirmDialog } from '../../components/ui/Feedback';
import { launchCheckoutAndVerify } from '../../utils/razorpayCheckout';

export default function MyBookingsPage() {
  const { user, refreshUser } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [payingBookingId, setPayingBookingId] = useState(null);
  const [waitlists, setWaitlists] = useState([]);
  const [serviceRequests, setServiceRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [cancelTarget, setCancelTarget] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewForm, setReviewForm] = useState({ overallRating: 5, title: '', comment: '' });
  const [serviceTarget, setServiceTarget] = useState(null);
  const [propertyServices, setPropertyServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [bRes, wRes, sRes] = await Promise.all([
        api.get('/bookings/my'),
        api.get('/waitlists/my'),
        api.get('/services/requests/my'),
      ]);
      setBookings(bRes.data.data || []);
      setWaitlists(wRes.data.data || []);
      setServiceRequests(sRes.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleDownloadInvoice = async (booking) => {
    try {
      const res = await fetch(`/api/bookings/${booking.id}/invoice`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      if (!res.ok) throw new Error('Could not generate PDF invoice');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `VELORA-Invoice-${booking.bookingReference}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCancelBooking = async () => {
    if (!cancelTarget) return;
    setError('');
    try {
      const res = await api.post(`/bookings/${cancelTarget.id}/cancel`, { reason: 'Cancelled by guest' });
      setSuccess(
        `Reservation ${cancelTarget.bookingReference} cancelled.${
          res.data.data.refund ? ` Refund of ${cancelTarget.currency} ${res.data.data.refund.amount} initiated.` : ''
        }`
      );
      setCancelTarget(null);
      loadAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/reviews', {
        bookingId: reviewTarget.id,
        overallRating: Number(reviewForm.overallRating),
        cleanlinessRating: Number(reviewForm.overallRating),
        serviceRating: Number(reviewForm.overallRating),
        locationRating: Number(reviewForm.overallRating),
        valueRating: Number(reviewForm.overallRating),
        title: reviewForm.title,
        comment: reviewForm.comment,
      });
      setSuccess('Thank you! Your verified stay review has been published.');
      setReviewTarget(null);
      setReviewForm({ overallRating: 5, title: '', comment: '' });
      loadAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const openServiceModal = async (booking) => {
    setServiceTarget(booking);
    try {
      const res = await api.get(`/services/property/${booking.property.id}`);
      const list = res.data.data || [];
      setPropertyServices(list);
      if (list[0]) setSelectedServiceId(list[0].id);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleRequestService = async (e) => {
    e.preventDefault();
    try {
      await api.post('/services/requests', {
        bookingId: serviceTarget.id,
        hotelServiceId: selectedServiceId,
        quantity: 1,
        paymentMode: 'ROOM_CHARGE',
      });
      setSuccess('Hotel service request submitted and charged to your room folio.');
      setServiceTarget(null);
      loadAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleCancelService = async (id) => {
    try {
      await api.post(`/services/requests/${id}/cancel`);
      setSuccess('Service request cancelled.');
      loadAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handlePayBookingBalance = async (b) => {
    setError('');
    setSuccess('');
    setPayingBookingId(b.id);
    try {
      const paymentType = Number(b.paidAmount) > 0 ? 'BALANCE_75' : b.paymentOption === 'PARTIAL_25' ? 'ADVANCE_25' : 'FULL';
      const orderRes = await api.post('/payments/orders', {
        bookingId: b.id,
        paymentType,
        method: 'CARD',
      });
      await launchCheckoutAndVerify({
        paymentOrder: orderRes.data.data,
        bookingReference: b.bookingReference,
        user,
        paymentMethod: 'CARD',
        onSuccess: async () => {
          setSuccess(`Payment verified for ${b.bookingReference}.`);
          setPayingBookingId(null);
          await refreshUser();
          loadAll();
        },
        onError: (msg) => {
          setError(msg);
          setPayingBookingId(null);
        },
        onDismiss: () => {
          setPayingBookingId(null);
        },
      });
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to initiate payment'));
      setPayingBookingId(null);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="velora-container py-10 space-y-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Guest Reservations</p>
        <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">My Stays &amp; Services</h1>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {bookings.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No reservations yet"
          description="Explore our 14 luxury properties across India to reserve your next stay."
          action={<Link to="/properties" className="btn-primary">Explore Properties</Link>}
        />
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => (
            <div key={b.id} className="card-luxury p-6">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-velora-sage">{b.bookingReference}</span>
                    <span className="rounded-sm bg-velora-soft-sage/60 px-2 py-0.5 text-[11px] font-bold uppercase text-velora-emerald">
                      {b.status}
                    </span>
                    <span className="rounded-sm border border-velora-soft-sage px-2 py-0.5 text-[11px] font-bold uppercase">
                      {b.paymentStatus}
                    </span>
                  </div>
                  <h2 className="mt-1 font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
                    <Link to={`/properties/${b.property.slug}`} className="hover:underline">{b.property.name}</Link> — {b.property.city}
                  </h2>
                  <p className="mt-1 text-sm text-velora-sage">
                    {b.checkInDate.slice(0, 10)} → {b.checkOutDate.slice(0, 10)} ({b.nights} night(s)) ·{' '}
                    {b.bookingRooms?.[0]?.roomType?.displayName} ({b.bookingRooms?.[0]?.ratePlan?.name})
                  </p>
                </div>
                <div className="text-left md:text-right">
                  <p className="font-heading text-xl font-bold text-velora-emerald dark:text-velora-sand">
                    {b.currency} {Number(b.totalAmount).toLocaleString()}
                  </p>
                  <p className="text-xs text-velora-sage">
                    Paid: {b.currency} {Number(b.paidAmount).toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-velora-soft-sage/60 pt-4 dark:border-velora-charcoal">
                {['PENDING_PAYMENT', 'CONFIRMED'].includes(b.status) &&
                  Number(b.totalAmount) - Number(b.paidAmount) > 0.01 && (
                    <button
                      type="button"
                      disabled={payingBookingId === b.id}
                      onClick={() => handlePayBookingBalance(b)}
                      className="btn-primary px-3 py-1.5 text-xs"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      {payingBookingId === b.id
                        ? 'Opening Checkout...'
                        : Number(b.paidAmount) > 0
                        ? 'Pay Remaining Balance'
                        : 'Complete Payment'}
                    </button>
                  )}
                <button type="button" onClick={() => handleDownloadInvoice(b)} className="btn-secondary px-3 py-1.5 text-xs">
                  <FileDown className="h-3.5 w-3.5" /> PDF Receipt
                </button>
                {['CONFIRMED', 'CHECKED_IN'].includes(b.status) && (
                  <button type="button" onClick={() => openServiceModal(b)} className="btn-secondary px-3 py-1.5 text-xs">
                    <Sparkles className="h-3.5 w-3.5" /> Request Hotel Service
                  </button>
                )}
                {['PENDING_PAYMENT', 'CONFIRMED'].includes(b.status) && (
                  <button type="button" onClick={() => setCancelTarget(b)} className="btn-ghost px-3 py-1.5 text-xs text-red-700 dark:text-red-400">
                    <XCircle className="h-3.5 w-3.5" /> Cancel Booking
                  </button>
                )}
                {b.status === 'CHECKED_OUT' && !b.review && (
                  <button type="button" onClick={() => setReviewTarget(b)} className="btn-primary px-3 py-1.5 text-xs">
                    <Star className="h-3.5 w-3.5" /> Write Review
                  </button>
                )}
                {b.review && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-velora-sage">
                    <Star className="h-3.5 w-3.5 fill-velora-sand text-velora-sand" /> Reviewed ({b.review.overallRating}/5)
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Service Requests */}
      {serviceRequests.length > 0 && (
        <div className="card-luxury p-6">
          <h2 className="font-heading text-2xl">My Hotel Service Requests</h2>
          <div className="mt-4 space-y-2 text-sm">
            {serviceRequests.map((sr) => (
              <div key={sr.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
                <div>
                  <span className="font-mono text-xs font-bold text-velora-sage">{sr.requestNumber}</span> ·{' '}
                  <strong>{sr.hotelService?.name}</strong> ({sr.booking?.bookingReference}) ·{' '}
                  <span className="text-xs font-bold">{sr.status}</span>
                </div>
                {sr.status === 'REQUESTED' && (
                  <button type="button" onClick={() => handleCancelService(sr.id)} className="text-xs font-bold text-red-700 underline">
                    Cancel Request
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Waitlist */}
      {waitlists.length > 0 && (
        <div className="card-luxury p-6">
          <h2 className="font-heading text-2xl">Active Waitlist Entries</h2>
          <div className="mt-4 space-y-2 text-sm">
            {waitlists.map((w) => (
              <div key={w.id} className="flex justify-between border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
                <span>
                  {w.property.name} — {w.roomType.displayName} ({w.checkInDate.slice(0, 10)} → {w.checkOutDate.slice(0, 10)})
                </span>
                <span className="text-xs font-bold">Queue #{w.queuePosition} · {w.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSubmitReview} className="card-luxury w-full max-w-md space-y-4 p-6">
            <h3 className="font-heading text-2xl">Review Your Stay at {reviewTarget.property.name}</h3>
            <div>
              <label htmlFor="rev-rating" className="block text-xs font-bold uppercase">Overall Rating (1–5)</label>
              <select id="rev-rating" value={reviewForm.overallRating} onChange={(e) => setReviewForm({ ...reviewForm, overallRating: Number(e.target.value) })} className="input-field mt-1">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
              </select>
            </div>
            <input required placeholder="Headline" value={reviewForm.title} onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })} className="input-field" />
            <textarea required rows={4} placeholder="Share your experience..." value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} className="input-field" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewTarget(null)} className="btn-ghost">Cancel</button>
              <button type="submit" className="btn-primary">Publish Review</button>
            </div>
          </form>
        </div>
      )}

      {/* Service Modal */}
      {serviceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleRequestService} className="card-luxury w-full max-w-md space-y-4 p-6">
            <h3 className="font-heading text-2xl">Request Hotel Service</h3>
            <select value={selectedServiceId} onChange={(e) => setSelectedServiceId(e.target.value)} className="input-field">
              {propertyServices.map((s) => (
                <option key={s.id} value={s.id}>{s.name} — ₹{s.priceInr}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setServiceTarget(null)} className="btn-ghost">Cancel</button>
              <button type="submit" className="btn-primary">Submit Request</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Reservation"
        message={
          cancelTarget
            ? `Are you sure you want to cancel ${cancelTarget.bookingReference}? Refunds follow the selected rate plan cancellation window.`
            : ''
        }
        confirmLabel="Confirm Cancellation"
        onConfirm={handleCancelBooking}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}
