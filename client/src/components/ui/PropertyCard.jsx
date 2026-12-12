import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Star, Scale } from 'lucide-react';
import ImageWithFallback from './ImageWithFallback';
import { useCurrency } from '../../context/CurrencyContext';

export default function PropertyCard({
  property,
  isWishlisted = false,
  onToggleWishlist,
  isCompared = false,
  onToggleCompare,
  showCompare = false,
}) {
  const { formatPrice } = useCurrency();
  const primaryImg = property.images?.[0]?.url;

  return (
    <article className="card-luxury group flex flex-col overflow-hidden transition hover:shadow-elevated">
      <div className="relative aspect-[16/10] overflow-hidden bg-velora-emerald">
        <Link to={`/properties/${property.slug}`} className="block h-full w-full">
          <ImageWithFallback
            src={primaryImg}
            alt={`${property.name} in ${property.city}`}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        </Link>
        <div className="absolute left-3 top-3 rounded-sm bg-velora-emerald/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-velora-ivory">
          {property.themeCategory}
        </div>
        {onToggleWishlist && (
          <button
            type="button"
            onClick={() => onToggleWishlist(property.id)}
            aria-label={isWishlisted ? `Remove ${property.name} from wishlist` : `Save ${property.name} to wishlist`}
            className="absolute right-3 top-3 rounded-full bg-white/90 p-2 text-velora-emerald shadow transition hover:bg-white"
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-velora-emerald text-velora-emerald' : ''}`} />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-velora-sage">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {property.city}, {property.state}
            </p>
            <h3 className="mt-1 font-heading text-xl text-velora-emerald dark:text-velora-ivory">
              <Link to={`/properties/${property.slug}`} className="hover:underline">
                {property.name}
              </Link>
            </h3>
          </div>
          <div className="flex items-center gap-1 rounded-sm bg-velora-ivory px-2 py-1 text-xs font-bold text-velora-emerald dark:bg-velora-emerald dark:text-velora-ivory">
            <Star className="h-3.5 w-3.5 fill-velora-sand text-velora-sand" aria-hidden="true" />
            <span>{Number(property.ratingAvg || 4.8).toFixed(1)}</span>
          </div>
        </div>

        <p className="mt-2 line-clamp-2 text-sm text-velora-charcoal/80 dark:text-velora-soft-sage">
          {property.tagline}
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {(property.amenities || []).slice(0, 3).map((am) => (
            <span
              key={am.code}
              className="rounded-sm bg-velora-ivory px-2 py-0.5 text-[11px] font-medium text-velora-charcoal dark:bg-white/10 dark:text-velora-soft-sage"
            >
              {am.name}
            </span>
          ))}
        </div>

        <div className="mt-auto flex items-end justify-between border-t border-velora-soft-sage/60 pt-4 dark:border-velora-charcoal">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-velora-sage">From</span>
            <p className="font-heading text-lg font-bold text-velora-emerald dark:text-velora-sand">
              {formatPrice(property.startingRateInr)}
              <span className="font-sans text-xs font-normal text-velora-sage"> / night</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {showCompare && onToggleCompare && (
              <button
                type="button"
                onClick={() => onToggleCompare(property)}
                aria-pressed={isCompared}
                className={`rounded-sm border px-2.5 py-2 text-xs font-bold transition ${
                  isCompared
                    ? 'border-velora-sand bg-velora-sand text-velora-emerald-dark'
                    : 'border-velora-soft-sage text-velora-charcoal hover:border-velora-emerald dark:text-velora-ivory'
                }`}
                title="Compare property"
              >
                <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            <Link to={`/properties/${property.slug}`} className="btn-primary px-4 py-2 text-xs">
              Explore
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
