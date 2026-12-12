import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Trash2 } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useCurrency } from '../../context/CurrencyContext';
import ImageWithFallback from '../../components/ui/ImageWithFallback';
import { LoadingState, EmptyState, ErrorAlert } from '../../components/ui/Feedback';

export default function WishlistPage() {
  const { formatPrice } = useCurrency();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/wishlists');
      setItems(res.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (propertyId) => {
    try {
      await api.delete(`/wishlists/${propertyId}`);
      setItems((prev) => prev.filter((i) => i.propertyId !== propertyId));
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="velora-container py-10 space-y-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Saved Collection</p>
        <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">My Wishlist</h1>
      </div>

      <ErrorAlert message={error} />

      {items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Your wishlist is empty"
          description="Save your favourite VELORA properties across India to revisit and compare anytime."
          action={<Link to="/properties" className="btn-primary">Discover Properties</Link>}
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((w) => (
            <div key={w.id} className="card-luxury overflow-hidden">
              <ImageWithFallback src={w.property.primaryImage} alt={w.property.name} className="h-44 w-full object-cover" />
              <div className="p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-velora-sage">{w.property.city}</p>
                <h2 className="mt-1 font-heading text-xl">
                  <Link to={`/properties/${w.property.slug}`} className="hover:underline">{w.property.name}</Link>
                </h2>
                <p className="mt-1 text-sm text-velora-sage">From {formatPrice(w.property.startingRateInr)} / night</p>
                <div className="mt-4 flex items-center justify-between">
                  <Link to={`/properties/${w.property.slug}`} className="btn-primary px-4 py-1.5 text-xs">Explore</Link>
                  <button type="button" onClick={() => remove(w.propertyId)} className="btn-ghost text-xs text-red-700 dark:text-red-400">
                    <Trash2 className="h-4 w-4" /> Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
