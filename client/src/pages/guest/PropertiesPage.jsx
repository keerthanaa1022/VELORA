import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { SlidersHorizontal, Scale, Building2 } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import PropertyCard from '../../components/ui/PropertyCard';
import { LoadingState, EmptyState, ErrorAlert } from '../../components/ui/Feedback';

export default function PropertiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, isStaff } = useAuth();

  const [properties, setProperties] = useState([]);
  const [amenitiesList, setAmenitiesList] = useState([]);
  const [cities, setCities] = useState([]);
  const [wishlistIds, setWishlistIds] = useState(new Set());
  const [compareList, setCompareList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    city: searchParams.get('city') || '',
    checkIn: searchParams.get('checkIn') || '',
    checkOut: searchParams.get('checkOut') || '',
    adults: searchParams.get('adults') || '2',
    children: searchParams.get('children') || '0',
    rooms: searchParams.get('rooms') || '1',
    minPrice: searchParams.get('minPrice') || '',
    maxPrice: searchParams.get('maxPrice') || '',
    roomCategory: searchParams.get('roomCategory') || '',
    minRating: searchParams.get('minRating') || '',
    amenities: searchParams.get('amenities') ? searchParams.get('amenities').split(',') : [],
    availableOnly: searchParams.get('availableOnly') === 'true',
    sort: searchParams.get('sort') || 'recommended',
  });

  const fetchProperties = useCallback(async (activeFilters) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (activeFilters.search) params.set('search', activeFilters.search);
      if (activeFilters.city) params.set('city', activeFilters.city);
      if (activeFilters.checkIn && activeFilters.checkOut) {
        params.set('checkIn', activeFilters.checkIn);
        params.set('checkOut', activeFilters.checkOut);
      }
      params.set('adults', activeFilters.adults || '2');
      params.set('children', activeFilters.children || '0');
      params.set('rooms', activeFilters.rooms || '1');
      if (activeFilters.minPrice) params.set('minPrice', activeFilters.minPrice);
      if (activeFilters.maxPrice) params.set('maxPrice', activeFilters.maxPrice);
      if (activeFilters.roomCategory) params.set('roomCategory', activeFilters.roomCategory);
      if (activeFilters.minRating) params.set('minRating', activeFilters.minRating);
      if (activeFilters.amenities.length > 0) params.set('amenities', activeFilters.amenities.join(','));
      if (activeFilters.availableOnly) params.set('availableOnly', 'true');
      params.set('sort', activeFilters.sort || 'recommended');
      params.set('limit', '20');

      const res = await api.get(`/properties?${params.toString()}`);
      setProperties(res.data.data.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load properties'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api.get('/properties/amenities').then((r) => setAmenitiesList(r.data.data || [])).catch(() => {});
    api.get('/properties/cities').then((r) => setCities(r.data.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated && !isStaff) {
      api
        .get('/wishlists')
        .then((r) => setWishlistIds(new Set((r.data.data || []).map((w) => w.propertyId))))
        .catch(() => {});
    }
  }, [isAuthenticated, isStaff]);

  useEffect(() => {
    fetchProperties(filters);
  }, [fetchProperties, filters]);

  const toggleAmenity = (code) => {
    setFilters((prev) => ({
      ...prev,
      amenities: prev.amenities.includes(code)
        ? prev.amenities.filter((c) => c !== code)
        : [...prev.amenities, code],
    }));
  };

  const handleToggleWishlist = async (propertyId) => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: '/properties' } });
      return;
    }
    try {
      if (wishlistIds.has(propertyId)) {
        await api.delete(`/wishlists/${propertyId}`);
        setWishlistIds((prev) => {
          const next = new Set(prev);
          next.delete(propertyId);
          return next;
        });
      } else {
        await api.post('/wishlists', { propertyId });
        setWishlistIds((prev) => new Set(prev).add(propertyId));
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleToggleCompare = (prop) => {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: '/properties' } });
      return;
    }
    setCompareList((prev) => {
      if (prev.some((p) => p.id === prop.id)) return prev.filter((p) => p.id !== prop.id);
      if (prev.length >= 3) return prev;
      return [...prev, prop];
    });
  };

  const resetFilters = () => {
    const empty = {
      search: '',
      city: '',
      checkIn: '',
      checkOut: '',
      adults: '2',
      children: '0',
      rooms: '1',
      minPrice: '',
      maxPrice: '',
      roomCategory: '',
      minRating: '',
      amenities: [],
      availableOnly: false,
      sort: 'recommended',
    };
    setFilters(empty);
    setSearchParams({});
  };

  return (
    <div className="velora-container py-10">
      <div className="flex flex-col justify-between gap-4 border-b border-velora-soft-sage pb-6 sm:flex-row sm:items-end dark:border-velora-charcoal">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">VELORA Portfolio</p>
          <h1 className="mt-1 font-heading text-3xl text-velora-emerald sm:text-4xl dark:text-velora-ivory">
            Our 14 Hotels &amp; Resorts
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="sort-select" className="text-xs font-bold uppercase tracking-wider text-velora-sage">
            Sort By
          </label>
          <select
            id="sort-select"
            value={filters.sort}
            onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
            className="input-field w-48"
          >
            <option value="recommended">Recommended</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="rating_desc">Highest Rated</option>
            <option value="alphabetical">Alphabetical (A–Z)</option>
          </select>
        </div>
      </div>

      {compareList.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-sm bg-velora-emerald px-4 py-3 text-sm text-white">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-velora-sand" />
            <span>
              Comparing {compareList.length}/3: {compareList.map((p) => p.name).join(' · ')}
            </span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setCompareList([])} className="text-xs underline">
              Clear
            </button>
            {compareList.length >= 2 && (
              <button
                type="button"
                onClick={() => navigate(`/compare?ids=${compareList.map((p) => p.id).join(',')}`)}
                className="rounded-sm bg-velora-sand px-3 py-1 text-xs font-bold text-velora-emerald-dark"
              >
                Compare Now
              </button>
            )}
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-4">
        {/* Filter Sidebar */}
        <aside className="card-luxury h-fit p-5 space-y-5" aria-label="Property Filters">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-lg text-velora-emerald dark:text-velora-ivory">
              <SlidersHorizontal className="h-4 w-4" /> Filters
            </h2>
            <button type="button" onClick={resetFilters} className="text-xs font-bold text-velora-sage underline">
              Reset
            </button>
          </div>

          <div>
            <label htmlFor="filter-search" className="block text-xs font-bold uppercase tracking-wider">Search</label>
            <input
              id="filter-search"
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value })}
              placeholder="Name, city, heritage..."
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="filter-city" className="block text-xs font-bold uppercase tracking-wider">City</label>
            <select
              id="filter-city"
              value={filters.city}
              onChange={(e) => setFilters({ ...filters, city: e.target.value })}
              className="input-field mt-1"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c.city} value={c.city}>{c.city}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="filter-min" className="block text-xs font-bold uppercase tracking-wider">Min ₹</label>
              <input
                id="filter-min"
                type="number"
                value={filters.minPrice}
                onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })}
                className="input-field mt-1"
                placeholder="10000"
              />
            </div>
            <div>
              <label htmlFor="filter-max" className="block text-xs font-bold uppercase tracking-wider">Max ₹</label>
              <input
                id="filter-max"
                type="number"
                value={filters.maxPrice}
                onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })}
                className="input-field mt-1"
                placeholder="100000"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-cat" className="block text-xs font-bold uppercase tracking-wider">Room Category</label>
            <select
              id="filter-cat"
              value={filters.roomCategory}
              onChange={(e) => setFilters({ ...filters, roomCategory: e.target.value })}
              className="input-field mt-1"
            >
              <option value="">All Categories</option>
              <option value="DELUXE_ROOM">Deluxe Room</option>
              <option value="PREMIUM_ROOM">Premium Room</option>
              <option value="EXECUTIVE_SUITE">Executive Suite</option>
              <option value="PRESIDENTIAL_SUITE">Presidential Suite</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-rating" className="block text-xs font-bold uppercase tracking-wider">Minimum Rating</label>
            <select
              id="filter-rating"
              value={filters.minRating}
              onChange={(e) => setFilters({ ...filters, minRating: e.target.value })}
              className="input-field mt-1"
            >
              <option value="">Any Rating</option>
              <option value="4.5">4.5 ★ &amp; above</option>
              <option value="4.8">4.8 ★ &amp; above</option>
            </select>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={filters.availableOnly}
              onChange={(e) => setFilters({ ...filters, availableOnly: e.target.checked })}
            />
            Show available only (for selected dates)
          </label>

          <div>
            <p className="text-xs font-bold uppercase tracking-wider">Amenities</p>
            <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {amenitiesList.map((am) => (
                <label key={am.code} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={filters.amenities.includes(am.code)}
                    onChange={() => toggleAmenity(am.code)}
                  />
                  <span>{am.name}</span>
                </label>
              ))}
            </div>
          </div>
        </aside>

        {/* Results Grid */}
        <div className="lg:col-span-3">
          {error && <div className="mb-4"><ErrorAlert message={error} /></div>}
          {loading ? (
            <LoadingState />
          ) : properties.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No sanctuaries match those filters"
              description="Try adjusting your price range, destination, or amenities."
              action={<button type="button" onClick={resetFilters} className="btn-secondary">Reset Filters</button>}
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {properties.map((prop) => (
                <PropertyCard
                  key={prop.id}
                  property={prop}
                  isWishlisted={wishlistIds.has(prop.id)}
                  onToggleWishlist={handleToggleWishlist}
                  showCompare
                  isCompared={compareList.some((c) => c.id === prop.id)}
                  onToggleCompare={handleToggleCompare}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
