import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { CurrencyProvider } from '../context/CurrencyContext';
import PropertyCard from '../components/ui/PropertyCard';
import { ErrorAlert, EmptyState } from '../components/ui/Feedback';
import { sanitizeContact, buildRazorpayDisplayConfig } from '../utils/razorpayCheckout';

describe('VELORA Frontend Component Tests', () => {
  it('renders PropertyCard with property details, rating, and currency formatting', () => {
    const sampleProperty = {
      id: 'p1',
      slug: 'velora-marine-mumbai',
      name: 'VELORA Marine',
      city: 'Mumbai',
      state: 'Maharashtra',
      themeCategory: 'Coastal city luxury',
      tagline: 'Art Deco Promenade & Arabian Sea Horizons',
      ratingAvg: 4.9,
      startingRateInr: 18500,
      images: [{ url: 'https://example.com/marine.jpg' }],
      amenities: [{ code: 'INFINITY_POOL', name: 'Infinity Pool' }],
    };

    const onWishlist = vi.fn();

    render(
      <MemoryRouter>
        <ThemeProvider>
          <CurrencyProvider>
            <PropertyCard property={sampleProperty} onToggleWishlist={onWishlist} />
          </CurrencyProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('VELORA Marine')).toBeInTheDocument();
    expect(screen.getByText(/Mumbai, Maharashtra/i)).toBeInTheDocument();
    expect(screen.getByText(/18,500/)).toBeInTheDocument();
    expect(screen.getByText('4.9')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Save VELORA Marine to wishlist/i));
    expect(onWishlist).toHaveBeenCalledWith('p1');
  });

  it('renders accessible ErrorAlert and EmptyState components', () => {
    const onDismiss = vi.fn();
    render(
      <>
        <ErrorAlert message="Payment signature invalid" onDismiss={onDismiss} />
        <EmptyState title="No stays found" description="Try another destination." />
      </>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Payment signature invalid');
    fireEvent.click(screen.getByText('Dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByText('No stays found')).toBeInTheDocument();
  });

  it('builds Razorpay Standard Checkout config prioritizing chosen method without hiding default options', () => {
    expect(sanitizeContact('+91-98200-11223')).toBe('+919820011223');

    const cardCfg = buildRazorpayDisplayConfig('CARD');
    expect(cardCfg.display.blocks.preferred.instruments[0].method).toBe('card');
    expect(cardCfg.display.preferences.show_default_blocks).toBe(true);
    expect(cardCfg.display.hide).toBeUndefined();

    const nbCfg = buildRazorpayDisplayConfig('NETBANKING');
    expect(nbCfg.display.blocks.preferred.instruments[0].method).toBe('netbanking');
    expect(nbCfg.display.preferences.show_default_blocks).toBe(true);
  });
});
