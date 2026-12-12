import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Menu,
  X,
  Sun,
  Moon,
  User,
  LogOut,
  Heart,
  Award,
  ShieldCheck,
  CalendarCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useCurrency } from '../context/CurrencyContext';

export default function GuestLayout() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { currency, setCurrency } = useCurrency();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinkClass = ({ isActive }) =>
    `text-sm tracking-wide transition ${
      isActive
        ? 'font-bold text-velora-emerald underline underline-offset-8 dark:text-velora-sand'
        : 'text-velora-charcoal hover:text-velora-emerald dark:text-velora-ivory dark:hover:text-velora-sand'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-velora-ivory text-velora-charcoal dark:bg-[#0e1d19] dark:text-velora-ivory">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-velora-emerald focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 border-b border-velora-soft-sage/70 bg-velora-ivory/95 backdrop-blur dark:border-velora-charcoal dark:bg-[#0e1d19]/95">
        <div className="velora-container flex h-20 items-center justify-between gap-4">
          <Link to="/" className="flex flex-col">
            <span className="font-heading text-2xl font-bold tracking-[0.22em] text-velora-emerald dark:text-velora-ivory">
              VELORA
            </span>
            <span className="text-[10px] uppercase tracking-[0.28em] text-velora-sage">
              Hotels &amp; Resorts
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 lg:flex">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/properties" className={navLinkClass}>
              Our 14 Sanctuaries
            </NavLink>
            <NavLink to="/compare" className={navLinkClass}>
              Compare
            </NavLink>
            <NavLink to="/support" className={navLinkClass}>
              Concierge &amp; Support
            </NavLink>
            {isAuthenticated && !isStaff && (
              <>
                <NavLink to="/account/bookings" className={navLinkClass}>
                  My Stays
                </NavLink>
                <NavLink to="/account/wishlist" className={navLinkClass}>
                  Wishlist
                </NavLink>
              </>
            )}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            <label htmlFor="currency-select" className="sr-only">
              Currency
            </label>
            <select
              id="currency-select"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="rounded-sm border border-velora-soft-sage bg-transparent px-2 py-1 text-xs font-bold text-velora-emerald dark:border-velora-charcoal dark:text-velora-ivory"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-sm p-2 text-velora-charcoal hover:bg-velora-soft-sage/40 dark:text-velora-ivory dark:hover:bg-white/10"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                {isStaff ? (
                  <Link to="/admin" className="btn-primary px-4 py-2 text-xs">
                    <ShieldCheck className="h-4 w-4" />
                    Staff Portal
                  </Link>
                ) : (
                  <Link
                    to="/account"
                    className="flex items-center gap-2 rounded-sm border border-velora-soft-sage px-3 py-1.5 text-xs font-bold text-velora-emerald hover:bg-white dark:border-velora-charcoal dark:text-velora-ivory dark:hover:bg-white/10"
                  >
                    <User className="h-3.5 w-3.5" />
                    <span>{user.firstName}</span>
                    {user.loyalty && (
                      <span className="rounded-sm bg-velora-sand/20 px-1.5 py-0.5 text-[10px] text-velora-emerald dark:text-velora-sand">
                        {user.loyalty.pointsBalance} pts
                      </span>
                    )}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-ghost text-xs"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link to="/login" className="btn-ghost text-xs font-bold">
                  Sign In
                </Link>
                <Link to="/register" className="btn-primary px-4 py-2 text-xs">
                  Join VELORA
                </Link>
                <Link
                  to="/staff/login"
                  className="ml-1 text-[11px] font-medium text-velora-sage underline hover:text-velora-emerald dark:hover:text-velora-sand"
                >
                  Staff
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="rounded-sm p-2 lg:hidden"
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-velora-soft-sage bg-white px-4 py-4 dark:border-velora-charcoal dark:bg-[#132924] lg:hidden">
            <div className="flex flex-col gap-3">
              <Link to="/" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                Home
              </Link>
              <Link to="/properties" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                Our 14 Sanctuaries
              </Link>
              <Link to="/compare" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                Compare Properties
              </Link>
              <Link to="/support" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                Concierge &amp; Support
              </Link>
              {isAuthenticated ? (
                <>
                  {isStaff ? (
                    <Link to="/admin" onClick={() => setMobileOpen(false)} className="text-sm font-bold text-velora-emerald dark:text-velora-sand">
                      Staff Portal
                    </Link>
                  ) : (
                    <>
                      <Link to="/account" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 text-sm font-medium">
                        <Award className="h-4 w-4" /> My Profile &amp; Rewards
                      </Link>
                      <Link to="/account/bookings" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 text-sm font-medium">
                        <CalendarCheck className="h-4 w-4" /> My Stays
                      </Link>
                      <Link to="/account/wishlist" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 text-sm font-medium">
                        <Heart className="h-4 w-4" /> Wishlist
                      </Link>
                    </>
                  )}
                  <button type="button" onClick={handleLogout} className="btn-secondary mt-2 w-full">
                    Sign Out
                  </button>
                </>
              ) : (
                <div className="flex gap-2 pt-2">
                  <Link to="/login" onClick={() => setMobileOpen(false)} className="btn-secondary flex-1 text-xs">
                    Sign In
                  </Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)} className="btn-primary flex-1 text-xs">
                    Register
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-velora-soft-sage bg-velora-emerald text-velora-ivory dark:border-velora-charcoal dark:bg-[#081310]">
        <div className="velora-container py-14">
          <div className="grid gap-10 md:grid-cols-4">
            <div>
              <h2 className="font-heading text-2xl tracking-[0.22em]">VELORA</h2>
              <p className="mt-2 text-xs uppercase tracking-[0.2em] text-velora-sand">
                Where Every Stay Becomes a Story.
              </p>
              <p className="mt-4 text-sm text-velora-soft-sage">
                Headquartered in Mumbai, Maharashtra. 14 boutique coastal, heritage, and botanical sanctuaries across India.
              </p>
            </div>
            <div>
              <h3 className="font-heading text-base text-velora-sand">Destinations</h3>
              <ul className="mt-3 space-y-2 text-sm text-velora-soft-sage">
                <li><Link to="/properties?city=Mumbai" className="hover:text-white">Mumbai (Marine, Fort, Juhu)</Link></li>
                <li><Link to="/properties?city=Goa" className="hover:text-white">Goa (Solace, Palm)</Link></li>
                <li><Link to="/properties?city=New+Delhi" className="hover:text-white">New Delhi (Imperial, Central)</Link></li>
                <li><Link to="/properties?city=Udaipur" className="hover:text-white">Udaipur &amp; Jaipur Heritage</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="font-heading text-base text-velora-sand">Guest Services</h3>
              <ul className="mt-3 space-y-2 text-sm text-velora-soft-sage">
                <li><Link to="/properties" className="hover:text-white">Browse All 14 Properties</Link></li>
                <li><Link to="/support" className="hover:text-white">24/7 Concierge &amp; Transport</Link></li>
                <li><Link to="/account/bookings" className="hover:text-white">Manage Reservations</Link></li>
                <li><Link to="/account" className="hover:text-white">VELORA Rewards</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="font-heading text-base text-velora-sand">Corporate &amp; Staff</h3>
              <ul className="mt-3 space-y-2 text-sm text-velora-soft-sage">
                <li>Reception &amp; Support: 24/7 (24h SLA)</li>
                <li>Check-in: 2:00 PM · Checkout: 11:00 AM</li>
                <li><Link to="/staff/login" className="underline hover:text-white">Staff Operations Portal</Link></li>
                <li><a href="/api/docs" target="_blank" rel="noreferrer" className="underline hover:text-white">API Documentation</a></li>
              </ul>
            </div>
          </div>
          <div className="mt-12 border-t border-white/10 pt-6 text-xs text-velora-sage flex flex-col sm:flex-row justify-between gap-2">
            <span>© {new Date().getFullYear()} VELORA Hotels &amp; Resorts Pvt. Ltd. All rights reserved.</span>
            <span>Mumbai · Goa · New Delhi · Bengaluru · Chennai · Jaipur · Kochi · Hyderabad · Udaipur · Pune</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
