import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Scale } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useCurrency } from '../../context/CurrencyContext';
import ImageWithFallback from '../../components/ui/ImageWithFallback';
import { LoadingState, EmptyState, ErrorAlert } from '../../components/ui/Feedback';

export default function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { formatPrice } = useCurrency();

  const [allProperties, setAllProperties] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => {
    const raw = searchParams.get('ids');
    return raw ? raw.split(',').filter(Boolean).slice(0, 3) : [];
  });
  const [compared, setCompared] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/properties?limit=20')
      .then((res) => setAllProperties(res.data.data.items || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated || selectedIds.length < 2) {
      setCompared([]);
      return;
    }
    setLoading(true);
    setError('');
    api
      .get(`/properties/compare?ids=${selectedIds.join(',')}`)
      .then((res) => setCompared(res.data.data || []))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [isAuthenticated, selectedIds]);

  const toggleSelection = (id) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : selectedIds.length < 3
      ? [...selectedIds, id]
      : selectedIds;
    setSelectedIds(next);
    setSearchParams(next.length ? { ids: next.join(',') } : {});
  };

  if (!isAuthenticated) {
    return (
      <div className="velora-container py-14">
        <EmptyState
          icon={Scale}
          title="Sign in to Compare VELORA Properties"
          description="Property comparison is available to authenticated VELORA guests. Select up to three sanctuaries side-by-side."
          action={<Link to="/login" className="btn-primary">Sign In</Link>}
        />
      </div>
    );
  }

  return (
    <div className="velora-container py-10 space-y-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Side-by-Side Comparison</p>
        <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Compare Up to Three Sanctuaries
        </h1>
      </div>

      <div className="card-luxury p-5">
        <p className="text-xs font-bold uppercase tracking-wider text-velora-sage">
          Select 2 or 3 properties ({selectedIds.length}/3 selected):
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {allProperties.map((p) => {
            const active = selectedIds.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleSelection(p.id)}
                className={`rounded-sm border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-velora-emerald bg-velora-emerald text-white dark:border-velora-sand dark:bg-velora-sand dark:text-velora-emerald-dark'
                    : 'border-velora-soft-sage hover:border-velora-emerald dark:border-velora-charcoal'
                }`}
              >
                {p.name} ({p.city})
              </button>
            );
          })}
        </div>
      </div>

      {error && <ErrorAlert message={error} />}

      {loading ? (
        <LoadingState />
      ) : compared.length < 2 ? (
        <EmptyState
          icon={Scale}
          title="Select at least 2 properties above"
          description="Compare location, starting tariffs, guest ratings, amenities, room categories, facilities, and bookable inventory."
        />
      ) : (
        <div className="card-luxury overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-velora-soft-sage dark:border-velora-charcoal">
                <th className="p-4 text-xs uppercase tracking-wider text-velora-sage">Attribute</th>
                {compared.map((c) => (
                  <th key={c.id} className="min-w-[220px] p-4">
                    <ImageWithFallback src={c.primaryImage} alt={c.name} className="h-28 w-full rounded-sm object-cover" />
                    <Link to={`/properties/${c.slug}`} className="mt-2 block font-heading text-xl text-velora-emerald hover:underline dark:text-velora-ivory">
                      {c.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-velora-soft-sage/60 dark:divide-velora-charcoal">
              <tr>
                <td className="p-4 font-bold">Location</td>
                {compared.map((c) => <td key={c.id} className="p-4">{c.city}, {c.state}</td>)}
              </tr>
              <tr>
                <td className="p-4 font-bold">Starting Rate</td>
                {compared.map((c) => <td key={c.id} className="p-4 font-bold">{formatPrice(c.startingRateInr)} / night</td>)}
              </tr>
              <tr>
                <td className="p-4 font-bold">Guest Rating</td>
                {compared.map((c) => <td key={c.id} className="p-4">{c.ratingAvg.toFixed(1)} ★ ({c.reviewCount} reviews)</td>)}
              </tr>
              <tr>
                <td className="p-4 font-bold">Bookable Inventory</td>
                {compared.map((c) => <td key={c.id} className="p-4">{c.totalBookableRooms} rooms</td>)}
              </tr>
              <tr>
                <td className="p-4 font-bold">Room Categories</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-4 text-xs">
                    {c.roomCategories.map((rc) => (
                      <div key={rc.category} className="py-0.5">
                        {rc.displayName} — {formatPrice(rc.baseRateInr)}
                      </div>
                    ))}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 font-bold">Amenities</td>
                {compared.map((c) => <td key={c.id} className="p-4 text-xs">{c.amenities.join(', ')}</td>)}
              </tr>
              <tr>
                <td className="p-4 font-bold">Facilities</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-4 text-xs">
                    {(c.facilities || []).map((f, i) => <div key={i}>{f.name} ({f.hours})</div>)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
