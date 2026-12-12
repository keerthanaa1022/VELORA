import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Clock, ShieldCheck, CheckCircle2, CreditCard } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import { LoadingState, ErrorAlert } from '../../components/ui/Feedback';
import { launchCheckoutAndVerify } from '../../utils/razorpayCheckout';

function offsetDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export default function BookingCheckoutPage() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, refreshUser } = useAuth();
  const { currency, setCurrency } = useCurrency();

  const [property, setProperty] = useState(null);
  const [roomTypeId, setRoomTypeId] = useState(searchParams.get('roomTypeId') || '');
  const [ratePlanId, setRatePlanId] = useState(searchParams.get('ratePlanId') || '');
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || offsetDate(7));
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || offsetDate(9));
  const [roomQuantity, setRoomQuantity] = useState(1);
  const [adultsCount, setAdultsCount] = useState(2);
  const [childrenCount, setChildrenCount] = useState(0);
  const [infantsCount, setInfantsCount] = useState(0);
  const [couponCode, setCouponCode] = useState('');
  const [loyaltyPoints, setLoyaltyPoints] = useState(0);
  const [paymentOption, setPaymentOption] = useState('FULL');
  const [paymentMethod, setPaymentMethod] = useState('CARD');
  const [specialRequests, setSpecialRequests] = useState('');
  const [guestName, setGuestName] = useState({ firstName: user?.firstName || '', lastName: user?.lastName || '', age: 30 });

  const [quote, setQuote] = useState(null);
  const [hold, setHold] = useState(null);
  const [booking, setBooking] = useState(null);
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [paymentRetryNeeded, setPaymentRetryNeeded] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      setGuestName((prev) => ({
        ...prev,
        firstName: prev.firstName || user.firstName,
        lastName: prev.lastName || user.lastName,
      }));
    }
  }, [user]);

  useEffect(() => {
    api
      .get(`/properties/${slug}`)
      .then((res) => {
        const p = res.data.data;
        setProperty(p);
        const rt = p.roomTypes.find((r) => r.id === roomTypeId) || p.roomTypes[0];
        if (rt) {
          setRoomTypeId(rt.id);
          const rp = rt.ratePlans.find((r) => r.ratePlanId === ratePlanId) || rt.ratePlans[0];
          if (rp) setRatePlanId(rp.ratePlanId);
        }
      })
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [slug, roomTypeId, ratePlanId]);

  const fetchQuote = useCallback(async () => {
    if (!property || !roomTypeId || !ratePlanId) return;
    setError('');
    try {
      const guests = [
        { firstName: guestName.firstName || 'Primary', lastName: guestName.lastName || 'Guest', age: Number(guestName.age || 30) },
        ...Array.from({ length: Math.max(0, adultsCount - 1) }, (_, idx) => ({
          firstName: `Adult`,
          lastName: `${idx + 2}`,
          age: 28,
        })),
        ...Array.from({ length: childrenCount }, (_, idx) => ({
          firstName: `Child`,
          lastName: `${idx + 1}`,
          age: 8,
        })),
        ...Array.from({ length: infantsCount }, (_, idx) => ({
          firstName: `Infant`,
          lastName: `${idx + 1}`,
          age: 1,
        })),
      ];

      const res = await api.post('/bookings/quote', {
        propertyId: property.id,
        roomTypeId,
        ratePlanId,
        checkIn,
        checkOut,
        roomQuantity: Number(roomQuantity),
        adultsCount: Number(adultsCount),
        childrenCount: Number(childrenCount),
        infantsCount: Number(infantsCount),
        guests,
        couponCode: couponCode.trim() || null,
        loyaltyPointsToRedeem: Number(loyaltyPoints) || 0,
        currency,
      });
      setQuote(res.data.data);
    } catch (err) {
      setQuote(null);
      setError(extractErrorMessage(err, 'Unable to compute price breakdown'));
    }
  }, [
    property,
    roomTypeId,
    ratePlanId,
    checkIn,
    checkOut,
    roomQuantity,
    adultsCount,
    childrenCount,
    infantsCount,
    couponCode,
    loyaltyPoints,
    currency,
    guestName.firstName,
    guestName.lastName,
    guestName.age,
  ]);

  useEffect(() => {
    fetchQuote();
  }, [fetchQuote]);

  const handleLockHoldAndCreateBooking = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/book/${slug}` } });
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const guests = [
        { firstName: guestName.firstName, lastName: guestName.lastName, age: Number(guestName.age || 30) },
        ...Array.from({ length: childrenCount }, (_, idx) => ({
          firstName: `Child`,
          lastName: `${idx + 1}`,
          age: 8,
        })),
      ];

      const holdRes = await api.post('/bookings/holds', {
        propertyId: property.id,
        roomTypeId,
        ratePlanId,
        checkIn,
        checkOut,
        roomQuantity: Number(roomQuantity),
        adultsCount: Number(adultsCount),
        childrenCount: Number(childrenCount),
        infantsCount: Number(infantsCount),
        guests,
        couponCode: couponCode.trim() || null,
        loyaltyPointsToRedeem: Number(loyaltyPoints) || 0,
        currency,
      });
      const createdHold = holdRes.data.data;
      setHold(createdHold);

      const bookRes = await api.post('/bookings', {
        holdToken: createdHold.holdToken,
        paymentOption,
        specialRequests,
        guests,
      });
      const createdBooking = bookRes.data.data;
      setBooking(createdBooking);

      const orderRes = await api.post('/payments/orders', {
        bookingId: createdBooking.id,
        paymentType: paymentOption === 'PARTIAL_25' ? 'ADVANCE_25' : 'FULL',
        method: paymentMethod,
      });
      setPaymentOrder(orderRes.data.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not initialize reservation hold & payment'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompletePayment = async () => {
    setError('');
    setSubmitting(true);
    try {
      let activeOrder = paymentOrder;
      if (paymentRetryNeeded && booking) {
        const freshOrderRes = await api.post('/payments/orders', {
          bookingId: booking.id,
          paymentType: paymentOption === 'PARTIAL_25' ? 'ADVANCE_25' : 'FULL',
          method: paymentMethod,
        });
        activeOrder = freshOrderRes.data.data;
        setPaymentOrder(activeOrder);
        setPaymentRetryNeeded(false);
      }

      await launchCheckoutAndVerify({
        paymentOrder: activeOrder,
        bookingReference: booking.bookingReference,
        user,
        paymentMethod,
        onSuccess: async (data) => {
          setConfirmedBooking(data.booking);
          await refreshUser();
          setSubmitting(false);
        },
        onError: (msg) => {
          setPaymentRetryNeeded(true);
          setError(msg);
          setSubmitting(false);
        },
        onDismiss: () => {
          setSubmitting(false);
        },
      });
    } catch (err) {
      setPaymentRetryNeeded(true);
      setError(extractErrorMessage(err, 'Payment verification failed'));
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState message="Preparing reservation desk..." />;
  if (!property) return <div className="velora-container py-10"><ErrorAlert message={error || 'Property not found'} /></div>;

  if (confirmedBooking) {
    return (
      <div className="velora-container py-14">
        <div className="card-luxury mx-auto max-w-2xl p-8 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-velora-emerald dark:text-velora-sand" />
          <p className="mt-4 text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Reservation Confirmed</p>
          <h1 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
            We Look Forward to Welcoming You
          </h1>
          <p className="mt-3 text-sm">
            Reference: <strong className="font-mono text-base">{confirmedBooking.bookingReference}</strong>
          </p>
          <p className="mt-1 text-sm text-velora-sage">
            {property.name} · {confirmedBooking.nights} night(s) · Paid {confirmedBooking.currency}{' '}
            {Number(confirmedBooking.paidAmount).toLocaleString()}
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/account/bookings" className="btn-primary">
              View My Reservations
            </Link>
            <a
              href={`/api/bookings/${confirmedBooking.id}/invoice`}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
            >
              Download PDF Receipt
            </a>
          </div>
        </div>
      </div>
    );
  }

  const selectedRoomType = property.roomTypes.find((r) => r.id === roomTypeId);

  return (
    <div className="velora-container py-10">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Direct Reservation</p>
      <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
        {property.name} — {property.city}
      </h1>

      {error && <div className="mt-4"><ErrorAlert message={error} onDismiss={() => setError('')} /></div>}

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {!paymentOrder ? (
            <form onSubmit={handleLockHoldAndCreateBooking} className="card-luxury space-y-6 p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bk-room-type" className="block text-xs font-bold uppercase tracking-wider">Room Category</label>
                  <select
                    id="bk-room-type"
                    value={roomTypeId}
                    onChange={(e) => setRoomTypeId(e.target.value)}
                    className="input-field mt-1"
                  >
                    {property.roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        {rt.displayName} (Max {rt.maxOccupancy} guests)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bk-rate-plan" className="block text-xs font-bold uppercase tracking-wider">Rate Plan</label>
                  <select
                    id="bk-rate-plan"
                    value={ratePlanId}
                    onChange={(e) => setRatePlanId(e.target.value)}
                    className="input-field mt-1"
                  >
                    {(selectedRoomType?.ratePlans || [])
                      .filter((rp) => rp.currency === 'INR')
                      .map((rp) => (
                        <option key={rp.ratePlanId} value={rp.ratePlanId}>
                          {rp.name} (Free cancel: {rp.freeCancellationHours}h)
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="bk-checkin" className="block text-xs font-bold uppercase tracking-wider">Check-in (2 PM)</label>
                  <input
                    id="bk-checkin"
                    type="date"
                    value={checkIn}
                    min={offsetDate(0)}
                    max={offsetDate(90)}
                    onChange={(e) => {
                      const nextIn = e.target.value;
                      setCheckIn(nextIn);
                      if (nextIn && checkOut && nextIn >= checkOut) {
                        const d = new Date(`${nextIn}T00:00:00.000Z`);
                        if (!Number.isNaN(d.getTime())) {
                          d.setUTCDate(d.getUTCDate() + 1);
                          setCheckOut(d.toISOString().slice(0, 10));
                        }
                      }
                    }}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="bk-checkout" className="block text-xs font-bold uppercase tracking-wider">Checkout (11 AM)</label>
                  <input id="bk-checkout" type="date" value={checkOut} min={checkIn} onChange={(e) => setCheckOut(e.target.value)} className="input-field mt-1" />
                </div>
                <div>
                  <label htmlFor="bk-rooms" className="block text-xs font-bold uppercase tracking-wider">Rooms</label>
                  <input id="bk-rooms" type="number" min={1} max={10} value={roomQuantity} onChange={(e) => setRoomQuantity(Number(e.target.value))} className="input-field mt-1" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="bk-adults" className="block text-xs font-bold uppercase tracking-wider">Adults (12+)</label>
                  <input id="bk-adults" type="number" min={1} max={20} value={adultsCount} onChange={(e) => setAdultsCount(Number(e.target.value))} className="input-field mt-1" />
                </div>
                <div>
                  <label htmlFor="bk-children" className="block text-xs font-bold uppercase tracking-wider">Children (3–11)</label>
                  <input id="bk-children" type="number" min={0} max={10} value={childrenCount} onChange={(e) => setChildrenCount(Number(e.target.value))} className="input-field mt-1" />
                </div>
                <div>
                  <label htmlFor="bk-infants" className="block text-xs font-bold uppercase tracking-wider">Infants (0–2)</label>
                  <input id="bk-infants" type="number" min={0} max={5} value={infantsCount} onChange={(e) => setInfantsCount(Number(e.target.value))} className="input-field mt-1" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bk-gfirst" className="block text-xs font-bold uppercase tracking-wider">Primary Guest First Name</label>
                  <input id="bk-gfirst" required value={guestName.firstName} onChange={(e) => setGuestName({ ...guestName, firstName: e.target.value })} className="input-field mt-1" />
                </div>
                <div>
                  <label htmlFor="bk-glast" className="block text-xs font-bold uppercase tracking-wider">Primary Guest Last Name</label>
                  <input id="bk-glast" required value={guestName.lastName} onChange={(e) => setGuestName({ ...guestName, lastName: e.target.value })} className="input-field mt-1" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="bk-coupon" className="block text-xs font-bold uppercase tracking-wider">Coupon Code</label>
                  <input id="bk-coupon" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} placeholder="e.g. VELORA15" className="input-field mt-1 uppercase" />
                </div>
                <div>
                  <label htmlFor="bk-loyalty" className="block text-xs font-bold uppercase tracking-wider">
                    Redeem Points {user?.loyalty ? `(${user.loyalty.pointsBalance} avail)` : ''}
                  </label>
                  <input
                    id="bk-loyalty"
                    type="number"
                    min={0}
                    max={user?.loyalty?.pointsBalance || 0}
                    value={loyaltyPoints}
                    onChange={(e) => setLoyaltyPoints(Number(e.target.value))}
                    className="input-field mt-1"
                    disabled={!isAuthenticated}
                  />
                </div>
                <div>
                  <label htmlFor="bk-curr" className="block text-xs font-bold uppercase tracking-wider">Payment Currency</label>
                  <select id="bk-curr" value={currency} onChange={(e) => setCurrency(e.target.value)} className="input-field mt-1">
                    <option value="INR">INR (₹)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="bk-payopt" className="block text-xs font-bold uppercase tracking-wider">Payment Option</label>
                  <select id="bk-payopt" value={paymentOption} onChange={(e) => setPaymentOption(e.target.value)} className="input-field mt-1">
                    <option value="FULL">Full Payment (100%)</option>
                    <option value="PARTIAL_25">Partial Advance (25% now, 75% at check-in)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="bk-method" className="block text-xs font-bold uppercase tracking-wider">Payment Method</label>
                  <select id="bk-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="input-field mt-1">
                    <option value="UPI">UPI</option>
                    <option value="CARD">Credit / Debit Card</option>
                    <option value="NETBANKING">Net Banking</option>
                    <option value="WALLET">Supported Wallet</option>
                    <option value="INTERNATIONAL_CARD">International Card</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="bk-req" className="block text-xs font-bold uppercase tracking-wider">Special Requests</label>
                <textarea id="bk-req" rows={2} value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} className="input-field mt-1" placeholder="Dietary notes, high floor, bedding preference..." />
              </div>

              <button type="submit" disabled={submitting || !quote} className="btn-primary w-full py-3">
                {!isAuthenticated
                  ? 'Sign In to Lock 15-Minute Room Hold'
                  : submitting
                  ? 'Securing 15-Minute Inventory Hold...'
                  : 'Lock 15-Minute Hold & Proceed to Payment'}
              </button>
            </form>
          ) : (
            <div className="card-luxury space-y-5 p-6">
              <div className="flex items-center justify-between border-b border-velora-soft-sage pb-4 dark:border-velora-charcoal">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-velora-emerald dark:text-velora-sand">
                    <Clock className="h-4 w-4" /> 15-Minute Inventory Hold Active
                  </span>
                  <h2 className="mt-1 font-heading text-2xl">Complete Payment — {booking.bookingReference}</h2>
                </div>
                <span className="rounded-sm bg-velora-soft-sage/60 px-3 py-1 text-xs font-bold uppercase">
                  {paymentOrder.gatewayOrder.mode} mode
                </span>
              </div>

              <p className="text-sm text-velora-charcoal/85 dark:text-velora-soft-sage">
                {paymentOrder.gatewayOrder.mode === 'sandbox'
                  ? 'Razorpay live keys are not supplied in this environment. Completing payment below executes our cryptographic HMAC-SHA256 verified Razorpay Sandbox flow.'
                  : 'Complete payment through Razorpay Standard Checkout. All supported methods (Cards, Netbanking, Wallets, and UPI) remain available inside the checkout modal.'}
              </p>

              {paymentOrder.gatewayOrder.mode === 'razorpay' &&
                paymentOrder.gatewayOrder.keyId?.startsWith('rzp_test_') && (
                  <div className="rounded-sm border border-velora-sand/60 bg-velora-ivory/70 p-3 text-xs text-velora-charcoal dark:bg-white/5 dark:text-velora-soft-sage">
                    <strong>Razorpay Test Mode:</strong> Physical UPI QR codes cannot be scanned in Test Mode. Select{' '}
                    <strong>Cards</strong>, <strong>Netbanking</strong>, <strong>Wallet</strong>, or enter test UPI ID{' '}
                    <code>success@razorpay</code> inside the Razorpay popup to simulate payment.
                  </div>
                )}

              <div className="rounded-sm bg-velora-ivory p-4 text-sm dark:bg-white/5">
                <p><strong>Gateway Order ID:</strong> {paymentOrder.gatewayOrder.orderId}</p>
                <p className="mt-1"><strong>Method:</strong> {paymentMethod}</p>
                <p className="mt-1">
                  <strong>Payable Now:</strong> {paymentOrder.payment.currency}{' '}
                  {Number(paymentOrder.payment.amount).toLocaleString()}
                </p>
              </div>

              <button type="button" onClick={handleCompletePayment} disabled={submitting} className="btn-primary w-full py-3">
                <CreditCard className="h-4 w-4" />
                {submitting
                  ? 'Processing Payment...'
                  : paymentOrder.gatewayOrder.mode === 'razorpay'
                  ? 'Pay with Razorpay Checkout'
                  : 'Authorize & Verify Payment'}
              </button>
              <p className="flex items-center justify-center gap-1.5 text-xs text-velora-sage">
                <ShieldCheck className="h-4 w-4" /> Card numbers &amp; CVVs are never stored on VELORA servers.
              </p>
            </div>
          )}
        </div>

        {/* Price Summary Sidebar */}
        <aside className="card-luxury h-fit p-6 space-y-4">
          <h2 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">Price Breakdown</h2>
          {!quote ? (
            <p className="text-xs text-velora-sage">Select valid dates and options to view itemized pricing.</p>
          ) : (
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span>
                  {quote.currency} {quote.nightlyRate.toLocaleString()} × {quote.nights} night(s) × {quote.roomQuantity} room(s)
                </span>
                <span>{quote.currency} {quote.roomSubtotal.toLocaleString()}</span>
              </div>
              {quote.extraGuestCharges > 0 && (
                <div className="flex justify-between">
                  <span>Extra Adult / Child Charges</span>
                  <span>{quote.currency} {quote.extraGuestCharges.toLocaleString()}</span>
                </div>
              )}
              {quote.couponDiscount > 0 && (
                <div className="flex justify-between text-velora-emerald dark:text-velora-sand font-bold">
                  <span>Coupon ({quote.couponCode})</span>
                  <span>-{quote.currency} {quote.couponDiscount.toLocaleString()}</span>
                </div>
              )}
              {quote.loyaltyDiscount > 0 && (
                <div className="flex justify-between text-velora-emerald dark:text-velora-sand font-bold">
                  <span>VELORA Rewards ({quote.loyaltyPointsRedeemed} pts)</span>
                  <span>-{quote.currency} {quote.loyaltyDiscount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-velora-sage">
                <span>Applicable Indian GST ({quote.gstPercent}% slab)</span>
                <span>{quote.currency} {quote.taxAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-velora-sage">
                <span>Service &amp; Municipal Fees</span>
                <span>{quote.currency} {quote.feesAmount.toLocaleString()}</span>
              </div>

              <div className="border-t border-velora-soft-sage pt-3 dark:border-velora-charcoal">
                <div className="flex justify-between font-heading text-xl font-bold text-velora-emerald dark:text-velora-ivory">
                  <span>Total Payable</span>
                  <span>{quote.currency} {quote.totalAmount.toLocaleString()}</span>
                </div>
                {paymentOption === 'PARTIAL_25' && (
                  <p className="mt-1 text-xs font-bold text-velora-sage">
                    Due now (25%): {quote.currency} {quote.partial25Amount.toLocaleString()} · Remaining 75% at check-in
                  </p>
                )}
                <p className="mt-2 text-xs text-velora-sage">
                  Earn approx. <strong>{quote.eligiblePointsToEarn} VELORA Rewards pts</strong> upon completed stay.
                </p>
              </div>
              {hold && (
                <p className="rounded-sm bg-velora-soft-sage/40 p-2 text-xs font-bold text-velora-emerald">
                  Quote locked until {new Date(hold.expiresAt).toLocaleTimeString()}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
