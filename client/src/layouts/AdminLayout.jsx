import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  BedDouble,
  CalendarRange,
  Sparkles,
  Wrench,
  CreditCard,
  Tag,
  Users,
  FileSpreadsheet,
  ShieldAlert,
  Headphones,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function AdminLayout() {
  const { user, logout, hasPermission } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/staff/login');
  };

  const navItems = [
    { to: '/admin', label: 'Dashboard & KPIs', icon: LayoutDashboard, perm: 'analytics:view', end: true },
    { to: '/admin/bookings', label: 'Bookings & Front Desk', icon: CalendarRange, perm: 'bookings:read' },
    { to: '/admin/rooms', label: 'Rooms & Inventory', icon: BedDouble, perm: 'properties:read' },
    { to: '/admin/housekeeping', label: 'Housekeeping', icon: Sparkles, perm: 'housekeeping:manage' },
    { to: '/admin/maintenance', label: 'Maintenance', icon: Wrench, perm: 'maintenance:manage' },
    { to: '/admin/properties', label: 'Properties & Content', icon: Building2, perm: 'properties:read' },
    { to: '/admin/finance', label: 'Finance & Refunds', icon: CreditCard, perm: 'payments:manage' },
    { to: '/admin/coupons', label: 'Coupons & Promotions', icon: Tag, perm: 'coupons:manage' },
    { to: '/admin/support', label: 'Services & Support', icon: Headphones, perm: 'enquiries:manage' },
    { to: '/admin/staff', label: 'Staff & Access', icon: Users, perm: 'staff:manage' },
    { to: '/admin/imports', label: 'Data Imports', icon: FileSpreadsheet, perm: 'imports:manage' },
    { to: '/admin/audit', label: 'Audit Logs', icon: ShieldAlert, perm: 'audit:view' },
  ].filter((item) => !item.perm || hasPermission(item.perm));

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-sm px-3 py-2.5 text-sm transition ${
      isActive
        ? 'bg-velora-emerald font-bold text-white dark:bg-velora-sand dark:text-velora-emerald-dark'
        : 'text-velora-charcoal hover:bg-velora-soft-sage/50 dark:text-velora-ivory dark:hover:bg-white/10'
    }`;

  return (
    <div className="flex min-h-screen bg-velora-ivory text-velora-charcoal dark:bg-[#0e1d19] dark:text-velora-ivory">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-velora-soft-sage bg-white transition-transform dark:border-velora-charcoal dark:bg-[#132924] lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-velora-soft-sage px-5 dark:border-velora-charcoal">
          <Link to="/admin" className="flex flex-col">
            <span className="font-heading text-xl font-bold tracking-[0.2em] text-velora-emerald dark:text-velora-ivory">
              VELORA
            </span>
            <span className="text-[10px] uppercase tracking-widest text-velora-sage">Staff Operations</span>
          </Link>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden" aria-label="Close sidebar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-velora-soft-sage px-5 py-3 dark:border-velora-charcoal">
          <p className="text-xs font-bold text-velora-emerald dark:text-velora-sand">
            {user?.firstName} {user?.lastName}
          </p>
          <p className="text-[11px] uppercase tracking-wider text-velora-sage">
            {user?.roles?.join(', ')}
          </p>
          {user?.assignedProperties?.length > 0 && (
            <p className="mt-1 truncate text-[11px] text-velora-charcoal/70 dark:text-velora-soft-sage">
              {user.assignedProperties.map((p) => p.name).join(', ')}
            </p>
          )}
        </div>

        <nav className="space-y-1 p-3" aria-label="Admin navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={linkClass}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-velora-soft-sage p-3 dark:border-velora-charcoal">
          <Link to="/" className="btn-ghost w-full justify-start text-xs">
            View Guest Website →
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-velora-soft-sage bg-white px-4 sm:px-6 dark:border-velora-charcoal dark:bg-[#132924]">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-sm p-2 lg:hidden"
            aria-label="Open sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="text-sm font-medium text-velora-sage">
            VELORA Enterprise Hospitality Suite
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-sm p-2 hover:bg-velora-soft-sage/40 dark:hover:bg-white/10"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button type="button" onClick={handleLogout} className="btn-ghost text-xs">
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-x-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
