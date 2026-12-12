import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  MapPin,
  Star,
  Clock,
  Check,
  Calendar,
  Sparkles,
  ThumbsUp,
  BellPlus,
  Heart,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import ImageWithFallback from '../../components/ui/ImageWithFallback';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

function offsetDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export default function PropertyDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, isStaff } = useAuth();
  const { formatPrice } = useCurrency();

  const [property, setProperty] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewSort, setReviewSort] = useState('helpful');
  const [calendarData, setCalendarData] = useState(null);
  const [selectedRoomTypeId, setSelectedRoomTypeId] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(offsetDate(7).slice(0, 7));
  const [dates, setDates] = useState({ checkIn: offsetDate(7), checkOut: offsetDate(9) });
  const [isWishlisted, setIsWishlisted] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [waitlistMsg, setWaitlistMsg] = useState('');

  const loadProperty = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(
        `/properties/${slug}?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`
      );
      const data = res.data.data;
      setProperty(data);
      setReviews(data.reviews || []);
      if (data.roomTypes?.length > 0 && !selectedRoomTypeId) {
        setSelectedRoomTypeId(data.roomTypes[0].id);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load property details'));
    } finally {
      setLoading(false);
    }
  }, [slug, dates.checkIn, dates.checkOut, selectedRoomTypeId]);

  useEffect(() => {
    loadProperty();
  }, [loadProperty]);

  useEffect(() => {
    if (!property || !selectedRoomTypeId) return;
    api
      .get(`/properties/${property.slug}/calendar?roomTypeId=${selectedRoomTypeId}&month=${selectedMonth}`)
      .then((r) => setCalendarData(r.data.data))
      .catch(() => {});
  }, [property, selectedRoomTypeId, selectedMonth]);

  useEffect(() => {
    if (isAuthenticated && !isStaff && property) {
      api
        .get('/wishlists')
        .then((r) => setIsWishlisted((r.data.data || []).some((w) => w.propertyId === property.id)))
        .catch(() => {});
    }
  }, [isAuthenticated, isStaff, property]);

  const handleSortReviews = async (sort) => {
    setReviewSort(sort);
    if (!property) return;
    try {
      const res = await api.get(`/reviews/property/${property.id}?sort=${sort}`);
      setReviews(res.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleHelpfulVote = async (reviewId) => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/properties/${slug}` } });
      return;
    }
    try {
      const res = await api.post(`/reviews/${reviewId}/helpful`, { isHelpful: true });
      setReviews((prev) =>
        prev.map((r) => (r.id === reviewId ? { ...r, helpfulCount: res.data.data.helpfulCount } : r))
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleToggleWishlist = async () => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/properties/${slug}` } });
      return;
    }
    try {
      if (isWishlisted) {
        await api.delete(`/wishlists/${property.id}`);
        setIsWishlisted(false);
      } else {
        await api.post('/wishlists', { propertyId: property.id });
        setIsWishlisted(true);
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleJoinWaitlist = async (roomTypeId) => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/properties/${slug}` } });
      return;
    }
    setError('');
    setWaitlistMsg('');
    try {
      const res = await api.post('/waitlists', {
        propertyId: property.id,
        roomTypeId,
        checkIn: dates.checkIn,
        checkOut: dates.checkOut,
        roomsRequested: 1,
        adultsCount: 2,
      });
      setWaitlistMsg(
        `Joined waitlist at queue position #${res.data.data.queuePosition}. We will notify you first if a room opens.`
      );
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not join waitlist'));
    }
  };

  if (loading) return <LoadingState message="Loading sanctuary details..." />;
  if (error && !property) return <div className="velora-container py-10"><ErrorAlert message={error} /></div>;
  if (!property) return null;

  return (
    <div className="velora-container py-10 space-y-12">
      {/* Header & Gallery */}
      <div>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-velora-sage">
              <MapPin className="h-3.5 w-3.5" /> {property.city}, {property.state} · {property.themeCategory}
            </p>
            <h1 className="mt-1 font-heading text-3xl text-velora-emerald sm:text-5xl dark:text-velora-ivory">
              {property.name}
            </h1>
            <p className="mt-2 text-base text-velora-charcoal/80 dark:text-velora-soft-sage">{property.tagline}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-sm border border-velora-soft-sage bg-white px-3 py-2 text-sm font-bold dark:border-velora-charcoal dark:bg-[#132924]">
              <Star className="h-4 w-4 fill-velora-sand text-velora-sand" />
              <span>{Number(property.ratingAvg || 4.8).toFixed(1)}</span>
              <span className="text-xs font-normal text-velora-sage">({property.reviewCount} reviews)</span>
            </div>
            <button type="button" onClick={handleToggleWishlist} className="btn-secondary px-3 py-2 text-xs">
              <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
              {isWishlisted ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <div className="aspect-[16/10] overflow-hidden rounded-sm md:col-span-2">
            <ImageWithFallback
              src={property.images?.[0]?.url}
              alt={property.name}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="grid gap-4">
            {(property.images?.slice(1, 3) || []).map((img) => (
              <div key={img.id} className="aspect-[16/10] overflow-hidden rounded-sm">
                <ImageWithFallback src={img.url} alt={img.altText} className="h-full w-full object-cover" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {error && <ErrorAlert message={error} onDismiss={() => setError('')} />}
      {waitlistMsg && <SuccessBanner message={waitlistMsg} onDismiss={() => setWaitlistMsg('')} />}

      {/* Story, Policies, Amenities & Facilities */}
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card-luxury p-6">
            <h2 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">The Sanctuary</h2>
            <p className="mt-3 text-sm leading-relaxed text-velora-charcoal/90 dark:text-velora-soft-sage">
              {property.description}
            </p>
            <div className="mt-5 grid gap-4 border-t border-velora-soft-sage pt-4 text-xs sm:grid-cols-3 dark:border-velora-charcoal">
              <div>
                <p className="font-bold uppercase tracking-wider text-velora-sage">Check-in / Checkout</p>
                <p className="mt-1">Check-in 2:00 PM · Checkout 11:00 AM</p>
                <p className="text-velora-sage">Reception open {property.receptionHours}</p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wider text-velora-sage">Early / Late Policy</p>
                <p className="mt-1">{property.earlyCheckInPolicy}</p>
              </div>
              <div>
                <p className="font-bold uppercase tracking-wider text-velora-sage">Child Policy</p>
                <p className="mt-1">
                  Children up to age {property.complimentaryChildMaxAge} stay complimentary; extra child{' '}
                  {formatPrice(property.extraChildChargeInr)}/night.
                </p>
              </div>
            </div>
          </div>

          {/* Amenities & Facilities */}
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="card-luxury p-6">
              <h3 className="font-heading text-xl text-velora-emerald dark:text-velora-ivory">Amenities</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {(property.amenities || []).map((am) => (
                  <li key={am.code} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-velora-sage" /> {am.name}
                    </span>
                    <span className="text-xs text-velora-sage">{am.openingHours || 'Available'}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card-luxury p-6">
              <h3 className="font-heading text-xl text-velora-emerald dark:text-velora-ivory">Facilities &amp; Hours</h3>
              <ul className="mt-3 space-y-2.5 text-sm">
                {(property.facilitiesJson || []).map((fac, idx) => (
                  <li key={idx} className="flex items-center justify-between border-b border-velora-soft-sage/50 pb-1.5 last:border-none dark:border-velora-charcoal">
                    <div>
                      <p className="font-medium">{fac.name}</p>
                      <p className="text-xs text-velora-sage">{fac.category}</p>
                    </div>
                    <span className="flex items-center gap-1 text-xs font-bold text-velora-emerald dark:text-velora-sand">
                      <Clock className="h-3.5 w-3.5" /> {fac.hours}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Date Selector & Quick Concierge */}
        <div className="space-y-6">
          <div className="card-luxury p-6">
            <h3 className="font-heading text-xl text-velora-emerald dark:text-velora-ivory">Check Stay Dates</h3>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="detail-checkin" className="block text-xs font-bold uppercase tracking-wider">Check-in</label>
                <input
                  id="detail-checkin"
                  type="date"
                  value={dates.checkIn}
                  min={offsetDate(0)}
                  max={offsetDate(90)}
                  onChange={(e) => setDates({ ...dates, checkIn: e.target.value })}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label htmlFor="detail-checkout" className="block text-xs font-bold uppercase tracking-wider">Checkout</label>
                <input
                  id="detail-checkout"
                  type="date"
                  value={dates.checkOut}
                  min={dates.checkIn}
                  onChange={(e) => setDates({ ...dates, checkOut: e.target.value })}
                  className="input-field mt-1"
                />
              </div>
              <p className="text-xs text-velora-sage">
                Advance booking window: up to 90 days. Stay: 1–30 nights.
              </p>
            </div>
          </div>

          <div className="card-luxury p-6">
            <h3 className="flex items-center gap-2 font-heading text-xl text-velora-emerald dark:text-velora-ivory">
              <Sparkles className="h-4 w-4 text-velora-sand" /> Signature Services
            </h3>
            <ul className="mt-3 space-y-2.5 text-xs">
              {(property.hotelServices || []).map((svc) => (
                <li key={svc.id} className="flex justify-between gap-2">
                  <span>{svc.name}</span>
                  <span className="font-bold shrink-0">{formatPrice(svc.priceInr)}</span>
                </li>
              ))}
            </ul>
            <Link to="/support" className="mt-4 block text-xs font-bold text-velora-emerald underline dark:text-velora-sand">
              Request Airport Transfer or Group Enquiry →
            </Link>
          </div>
        </div>
      </div>

      {/* Room Categories & Rate Plans */}
      <section id="rooms">
        <h2 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Accommodations &amp; Rate Plans
        </h2>
        <div className="mt-6 space-y-6">
          {(property.roomTypes || []).map((rt) => (
            <div key={rt.id} className="card-luxury p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-velora-soft-sage pb-4 md:flex-row md:items-center dark:border-velora-charcoal">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-widest text-velora-sage">
                    {rt.category.replace('_', ' ')} · {rt.baseAreaSqFt} sq ft · {rt.bedConfiguration}
                  </span>
                  <h3 className="mt-1 font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
                    {rt.displayName}
                  </h3>
                  <p className="mt-1 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">{rt.description}</p>
                  <p className="mt-2 text-xs text-velora-sage">
                    Max {rt.maxAdults} Adults, {rt.maxChildren} Children (Max Occupancy {rt.maxOccupancy})
                  </p>
                </div>
                <div className="text-left md:text-right">
                  <span
                    className={`inline-block rounded-sm px-2.5 py-1 text-xs font-bold ${
                      rt.availabilityStatus === 'SOLD_OUT'
                        ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200'
                        : rt.availabilityStatus === 'LIMITED'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                        : 'bg-velora-soft-sage/60 text-velora-emerald dark:bg-velora-emerald dark:text-velora-ivory'
                    }`}
                  >
                    {rt.availabilityStatus === 'SOLD_OUT'
                      ? 'Sold Out on Selected Dates'
                      : rt.availabilityStatus === 'LIMITED'
                      ? `Limited — Only ${rt.availableCount} left`
                      : `${rt.availableCount} Rooms Available`}
                  </span>
                  {rt.availabilityStatus === 'SOLD_OUT' && (
                    <div className="mt-2">
                      <button
                        type="button"
                        onClick={() => handleJoinWaitlist(rt.id)}
                        className="btn-secondary px-3 py-1.5 text-xs"
                      >
                        <BellPlus className="h-3.5 w-3.5" /> Join Waitlist
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                {(rt.ratePlans || [])
                  .filter((rp) => rp.currency === 'INR')
                  .map((rp) => (
                    <div
                      key={rp.ratePlanId}
                      className="flex flex-col justify-between rounded-sm border border-velora-soft-sage p-4 dark:border-velora-charcoal"
                    >
                      <div>
                        <p className="text-sm font-bold text-velora-emerald dark:text-velora-ivory">{rp.name}</p>
                        <p className="mt-1 text-xs text-velora-sage">{rp.description}</p>
                      </div>
                      <div className="mt-4 flex items-center justify-between">
                        <div>
                          <p className="font-heading text-lg font-bold text-velora-emerald dark:text-velora-sand">
                            {formatPrice(rp.nightlyRate)}
                          </p>
                          <span className="text-[11px] text-velora-sage">per night excl. taxes</span>
                        </div>
                        <button
                          type="button"
                          disabled={rt.availableCount === 0}
                          onClick={() =>
                            navigate(
                              `/book/${property.slug}?roomTypeId=${rt.id}&ratePlanId=${rp.ratePlanId}&checkIn=${dates.checkIn}&checkOut=${dates.checkOut}`
                            )
                          }
                          className="btn-primary px-4 py-2 text-xs"
                        >
                          Reserve
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Availability Calendar */}
      <section className="card-luxury p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
              <Calendar className="h-5 w-5 text-velora-sand" /> Interactive Availability Calendar
            </h2>
            <p className="mt-1 text-xs text-velora-sage">
              Live inventory reflecting confirmed reservations, room blocks, and active 15-minute checkout holds. Limited = 3 or fewer rooms left.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Room category for calendar"
              value={selectedRoomTypeId}
              onChange={(e) => setSelectedRoomTypeId(e.target.value)}
              className="input-field w-48"
            >
              {(property.roomTypes || []).map((rt) => (
                <option key={rt.id} value={rt.id}>{rt.displayName}</option>
              ))}
            </select>
            <input
              type="month"
              aria-label="Calendar month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="input-field w-40"
            />
          </div>
        </div>

        {calendarData && (
          <>
            <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-7">
              {calendarData.days.map((d) => {
                const bg =
                  d.status === 'SOLD_OUT'
                    ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200'
                    : d.status === 'LIMITED'
                    ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'border-velora-soft-sage bg-velora-ivory/50 text-velora-emerald dark:border-velora-charcoal dark:bg-white/5 dark:text-velora-ivory';
                return (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => {
                      const nextDay = new Date(new Date(`${d.date}T00:00:00.000Z`).getTime() + 86400000)
                        .toISOString()
                        .slice(0, 10);
                      setDates({ checkIn: d.date, checkOut: nextDay });
                    }}
                    className={`rounded-sm border p-2 text-left transition hover:ring-1 hover:ring-velora-sand ${bg}`}
                  >
                    <p className="text-xs font-bold">{d.date.slice(8)}</p>
                    <p className="text-[10px]">
                      {d.status === 'SOLD_OUT' ? 'Sold Out' : `${d.availableCount} left`}
                    </p>
                  </button>
                );
              })}
            </div>

            {calendarData.alternatives && (
              <div className="mt-5 rounded-sm border border-velora-sand/60 bg-velora-ivory/70 p-4 text-xs dark:bg-white/5">
                <p className="font-bold text-velora-emerald dark:text-velora-sand">
                  Sold-out dates detected — Suggested Alternatives:
                </p>
                <p className="mt-1">
                  <strong>Alternative Dates:</strong> {calendarData.alternatives.alternativeDates.join(', ')}
                </p>
                <p className="mt-1">
                  <strong>Other Sanctuaries:</strong>{' '}
                  {calendarData.alternatives.otherProperties.map((op) => (
                    <Link key={op.id} to={`/properties/${op.slug}`} className="mr-3 underline">
                      {op.name} ({op.city})
                    </Link>
                  ))}
                </p>
              </div>
            )}
          </>
        )}
      </section>

      {/* Guest Reviews */}
      <section>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
            Verified Guest Reviews
          </h2>
          <select
            aria-label="Sort reviews"
            value={reviewSort}
            onChange={(e) => handleSortReviews(e.target.value)}
            className="input-field w-44"
          >
            <option value="helpful">Most Helpful</option>
            <option value="newest">Newest First</option>
            <option value="highest">Highest Rated</option>
          </select>
        </div>

        {reviews.length === 0 ? (
          <p className="mt-4 text-sm text-velora-sage">
            No published reviews yet for this sanctuary. Verified guests can share a review after checkout.
          </p>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {reviews.map((rev) => (
              <div key={rev.id} className="card-luxury p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1 text-velora-sand">
                    {[...Array(rev.overallRating)].map((_, i) => (
                      <Star key={i} className="h-3.5 w-3.5 fill-current" />
                    ))}
                  </div>
                  <span className="text-xs text-velora-sage">{rev.createdAt.slice(0, 10)}</span>
                </div>
                <h3 className="mt-2 font-heading text-lg text-velora-emerald dark:text-velora-ivory">{rev.title}</h3>
                <p className="mt-1 text-sm text-velora-charcoal/85 dark:text-velora-soft-sage">{rev.comment}</p>
                <div className="mt-4 flex items-center justify-between text-xs text-velora-sage">
                  <span>— {rev.user?.firstName} {rev.user?.lastName?.[0]}.</span>
                  <button
                    type="button"
                    onClick={() => handleHelpfulVote(rev.id)}
                    className="inline-flex items-center gap-1 font-bold hover:text-velora-emerald dark:hover:text-velora-sand"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" /> Helpful ({rev.helpfulCount})
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
