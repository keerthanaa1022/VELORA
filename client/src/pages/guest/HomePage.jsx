import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Sparkles, Award, ShieldCheck, Compass, Star, ArrowRight } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import PropertyCard from '../../components/ui/PropertyCard';
import ImageWithFallback from '../../components/ui/ImageWithFallback';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

function offsetDate(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export default function HomePage() {
  const navigate = useNavigate();
  const [featured, setFeatured] = useState([]);
  const [cities, setCities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchForm, setSearchForm] = useState({
    city: '',
    checkIn: offsetDate(7),
    checkOut: offsetDate(10),
    adults: 2,
    children: 0,
    rooms: 1,
  });

  const [enquiry, setEnquiry] = useState({ name: '', email: '', subject: '', message: '' });
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  const [enquirySuccess, setEnquirySuccess] = useState('');
  const [enquiryError, setEnquiryError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [propRes, cityRes] = await Promise.all([
          api.get('/properties?limit=6&sort=recommended'),
          api.get('/properties/cities'),
        ]);
        if (!active) return;
        setFeatured(propRes.data.data.items || []);
        setCities(cityRes.data.data || []);
      } catch (err) {
        if (active) setError(extractErrorMessage(err, 'Could not load featured properties'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchForm.city) params.set('city', searchForm.city);
    if (searchForm.checkIn) params.set('checkIn', searchForm.checkIn);
    if (searchForm.checkOut) params.set('checkOut', searchForm.checkOut);
    params.set('adults', String(searchForm.adults));
    params.set('children', String(searchForm.children));
    params.set('rooms', String(searchForm.rooms));
    navigate(`/properties?${params.toString()}`);
  };

  const handleEnquirySubmit = async (e) => {
    e.preventDefault();
    setEnquiryError('');
    setEnquirySuccess('');
    setEnquiryBusy(true);
    try {
      const res = await api.post('/support/enquiries', {
        ...enquiry,
        enquiryType: 'GENERAL',
      });
      setEnquirySuccess(
        `Thank you. Concierge reference ${res.data.data.enquiryNumber} has been logged; we respond within 24 hours.`
      );
      setEnquiry({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setEnquiryError(extractErrorMessage(err, 'Unable to submit enquiry'));
    } finally {
      setEnquiryBusy(false);
    }
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-velora-emerald text-velora-ivory">
        <div className="absolute inset-0">
          <ImageWithFallback
            src="https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1800&q=85"
            alt="VELORA Marine luxury courtyard and infinity pool overlooking the sea"
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-velora-emerald/70 via-velora-emerald/60 to-velora-emerald" />
        </div>

        <div className="velora-container relative py-20 lg:py-28">
          <p className="text-xs font-bold uppercase tracking-[0.35em] text-velora-sand">
            14 Sanctuaries Across India
          </p>
          <h1 className="mt-4 max-w-3xl font-heading text-4xl leading-tight sm:text-5xl lg:text-6xl">
            Where Every Stay Becomes a Story.
          </h1>
          <p className="mt-5 max-w-2xl text-base text-velora-soft-sage sm:text-lg">
            Curated coastal palaces, Lutyens heritage estates, backwater retreats, and contemporary urban sanctuaries crafted for unhurried luxury.
          </p>

          {/* Search Bar */}
          <form
            onSubmit={handleSearch}
            aria-label="Search VELORA properties"
            className="mt-10 grid gap-3 rounded-sm border border-white/15 bg-white p-4 text-velora-charcoal shadow-elevated sm:grid-cols-2 lg:grid-cols-6 dark:border-velora-charcoal dark:bg-[#132924] dark:text-velora-ivory"
          >
            <div className="lg:col-span-2">
              <label htmlFor="hero-city" className="block text-[11px] font-bold uppercase tracking-wider text-velora-sage">
                Destination
              </label>
              <select
                id="hero-city"
                value={searchForm.city}
                onChange={(e) => setSearchForm({ ...searchForm, city: e.target.value })}
                className="input-field mt-1"
              >
                <option value="">All 14 VELORA Destinations</option>
                {cities.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}, {c.state}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hero-checkin" className="block text-[11px] font-bold uppercase tracking-wider text-velora-sage">
                Check-in (2 PM)
              </label>
              <input
                id="hero-checkin"
                type="date"
                value={searchForm.checkIn}
                min={offsetDate(0)}
                max={offsetDate(90)}
                onChange={(e) => setSearchForm({ ...searchForm, checkIn: e.target.value })}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label htmlFor="hero-checkout" className="block text-[11px] font-bold uppercase tracking-wider text-velora-sage">
                Checkout (11 AM)
              </label>
              <input
                id="hero-checkout"
                type="date"
                value={searchForm.checkOut}
                min={searchForm.checkIn}
                onChange={(e) => setSearchForm({ ...searchForm, checkOut: e.target.value })}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label htmlFor="hero-guests" className="block text-[11px] font-bold uppercase tracking-wider text-velora-sage">
                Adults / Rooms
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="hero-guests"
                  type="number"
                  min={1}
                  max={12}
                  aria-label="Adults"
                  value={searchForm.adults}
                  onChange={(e) => setSearchForm({ ...searchForm, adults: Number(e.target.value) })}
                  className="input-field"
                />
                <input
                  type="number"
                  min={1}
                  max={5}
                  aria-label="Rooms"
                  value={searchForm.rooms}
                  onChange={(e) => setSearchForm({ ...searchForm, rooms: Number(e.target.value) })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary h-[42px] w-full">
                <Search className="h-4 w-4" aria-hidden="true" />
                Explore Stays
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Featured Properties */}
      <section className="velora-container py-16">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Signature Collection</p>
            <h2 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
              Featured Sanctuaries
            </h2>
          </div>
          <Link to="/properties" className="inline-flex items-center gap-2 text-sm font-bold text-velora-emerald hover:underline dark:text-velora-sand">
            View all 14 properties <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {error && <div className="mt-6"><ErrorAlert message={error} /></div>}

        {loading ? (
          <LoadingState />
        ) : (
          <div className="mt-8 grid gap-7 md:grid-cols-2 lg:grid-cols-3">
            {featured.map((prop) => (
              <PropertyCard key={prop.id} property={prop} />
            ))}
          </div>
        )}
      </section>

      {/* Experiences & Amenities */}
      <section className="border-y border-velora-soft-sage bg-white py-16 dark:border-velora-charcoal dark:bg-[#132924]">
        <div className="velora-container">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">The VELORA Standard</p>
            <h2 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
              Crafted Experiences &amp; Quiet Assurance
            </h2>
          </div>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            <div className="p-4">
              <Sparkles className="h-7 w-7 text-velora-sand" aria-hidden="true" />
              <h3 className="mt-4 font-heading text-xl text-velora-emerald dark:text-velora-ivory">Ayurveda &amp; Coastal Calm</h3>
              <p className="mt-2 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">
                Authentic Vaidya therapies, sunset yoga shalas, and regional farm-to-table kitchens tailored to every property’s landscape.
              </p>
            </div>
            <div className="p-4">
              <Award className="h-7 w-7 text-velora-sand" aria-hidden="true" />
              <h3 className="mt-4 font-heading text-xl text-velora-emerald dark:text-velora-ivory">VELORA Rewards</h3>
              <p className="mt-2 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">
                Earn 1 non-expiring point per ₹200 of eligible spend. Redeem seamlessly up to 25% of your booking value alongside seasonal offers.
              </p>
            </div>
            <div className="p-4">
              <ShieldCheck className="h-7 w-7 text-velora-sand" aria-hidden="true" />
              <h3 className="mt-4 font-heading text-xl text-velora-emerald dark:text-velora-ivory">Transparent Flexibility</h3>
              <p className="mt-2 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">
                Choose Flexible (48h free cancellation), Standard (24h), or Advance Purchase, with 25% partial advance and 24/7 reception support.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Special Offers */}
      <section className="velora-container py-16">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-luxury flex flex-col justify-between bg-velora-emerald p-8 text-velora-ivory">
            <div>
              <span className="inline-block rounded-sm bg-velora-sand px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-velora-emerald-dark">
                Seasonal Privilege
              </span>
              <h3 className="mt-4 font-heading text-2xl">Winter Coastal Escape — 15% Savings</h3>
              <p className="mt-2 text-sm text-velora-soft-sage">
                Apply code <strong className="text-velora-sand">VELORA15</strong> at checkout for 15% off (up to ₹5,000) across all 14 properties, combinable with VELORA Rewards.
              </p>
            </div>
            <Link to="/properties" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-velora-sand hover:underline">
              Book with VELORA15 <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="card-luxury flex flex-col justify-between p-8">
            <div>
              <span className="inline-block rounded-sm bg-velora-soft-sage px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-velora-emerald">
                Heritage Collection
              </span>
              <h3 className="mt-4 font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
                Royal Palaces &amp; Havelis — ₹2,500 Privilege
              </h3>
              <p className="mt-2 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">
                Use code <strong className="text-velora-emerald dark:text-velora-sand">HERITAGE2500</strong> at VELORA Haveli (Jaipur), VELORA Aravalli (Udaipur), or VELORA Imperial (New Delhi).
              </p>
            </div>
            <Link to="/properties?city=Jaipur" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-velora-emerald hover:underline dark:text-velora-sand">
              Explore Heritage Stays <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* About & Guest Reflections + Enquiry */}
      <section className="border-t border-velora-soft-sage bg-white py-16 dark:border-velora-charcoal dark:bg-[#132924]">
        <div className="velora-container grid gap-12 lg:grid-cols-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">
              <Compass className="h-4 w-4" /> About VELORA
            </div>
            <h2 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
              Rooted in Place, Guided by Warmth
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-velora-charcoal/85 dark:text-velora-soft-sage">
              Headquartered in Mumbai, VELORA Hotels &amp; Resorts unites 14 distinct architectural properties across India’s coastlines, historic capitals, and serene lakefronts. Every sanctuary preserves regional craft while upholding one calm standard of hospitality.
            </p>
            <blockquote className="mt-6 border-l-2 border-velora-sand pl-4">
              <div className="flex gap-1 text-velora-sand">
                {[...Array(5)].map((_, i) => <Star key={i} className="h-3.5 w-3.5 fill-current" />)}
              </div>
              <p className="mt-2 text-sm italic text-velora-charcoal dark:text-velora-ivory">
                “Every detail from check-in to the sunset veranda tea service felt calm, unhurried, and genuinely thoughtful.”
              </p>
              <footer className="mt-1 text-xs font-bold text-velora-sage">— Aarav M., Verified Guest at VELORA Marine</footer>
            </blockquote>
          </div>

          <div className="card-luxury p-6 sm:p-8">
            <h3 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
              Private Concierge Enquiry
            </h3>
            <p className="mt-1 text-xs text-velora-sage">
              Questions about group gatherings, bespoke celebrations, or airport transfers? We reply within 24 hours.
            </p>
            <div className="mt-4 space-y-2">
              <ErrorAlert message={enquiryError} onDismiss={() => setEnquiryError('')} />
              <SuccessBanner message={enquirySuccess} onDismiss={() => setEnquirySuccess('')} />
            </div>
            <form onSubmit={handleEnquirySubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Your Name"
                  aria-label="Your Name"
                  value={enquiry.name}
                  onChange={(e) => setEnquiry({ ...enquiry, name: e.target.value })}
                  className="input-field"
                />
                <input
                  required
                  type="email"
                  placeholder="Email Address"
                  aria-label="Email Address"
                  value={enquiry.email}
                  onChange={(e) => setEnquiry({ ...enquiry, email: e.target.value })}
                  className="input-field"
                />
              </div>
              <input
                required
                placeholder="Subject (e.g. Private Dining or Group Retreat)"
                aria-label="Subject"
                value={enquiry.subject}
                onChange={(e) => setEnquiry({ ...enquiry, subject: e.target.value })}
                className="input-field"
              />
              <textarea
                required
                rows={3}
                placeholder="Tell us how our concierge can assist..."
                aria-label="Message"
                value={enquiry.message}
                onChange={(e) => setEnquiry({ ...enquiry, message: e.target.value })}
                className="input-field"
              />
              <button type="submit" disabled={enquiryBusy} className="btn-primary w-full">
                {enquiryBusy ? 'Sending...' : 'Send Concierge Enquiry'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
