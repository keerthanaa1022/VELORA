import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { CurrencyProvider } from './context/CurrencyContext';
import GuestLayout from './layouts/GuestLayout';
import AdminLayout from './layouts/AdminLayout';
import { RequireAuth, RequireStaff } from './routes/ProtectedRoute';
import { LoadingState } from './components/ui/Feedback';

const HomePage = lazy(() => import('./pages/guest/HomePage'));
const PropertiesPage = lazy(() => import('./pages/guest/PropertiesPage'));
const PropertyDetailPage = lazy(() => import('./pages/guest/PropertyDetailPage'));
const BookingCheckoutPage = lazy(() => import('./pages/guest/BookingCheckoutPage'));
const ComparePage = lazy(() => import('./pages/guest/ComparePage'));
const SupportPage = lazy(() => import('./pages/guest/SupportPage'));
const GuestAccountPage = lazy(() => import('./pages/guest/GuestAccountPage'));
const MyBookingsPage = lazy(() => import('./pages/guest/MyBookingsPage'));
const WishlistPage = lazy(() => import('./pages/guest/WishlistPage'));

const GuestLoginPage = lazy(() => import('./pages/auth/GuestLoginPage'));
const GuestRegisterPage = lazy(() => import('./pages/auth/GuestRegisterPage'));
const StaffLoginPage = lazy(() => import('./pages/auth/StaffLoginPage'));
const AcceptInvitationPage = lazy(() => import('./pages/auth/AcceptInvitationPage'));

const AdminDashboardPage = lazy(() => import('./pages/admin/AdminDashboardPage'));
const AdminBookingsPage = lazy(() => import('./pages/admin/AdminBookingsPage'));
const AdminRoomsPage = lazy(() => import('./pages/admin/AdminRoomsPage'));
const AdminHousekeepingPage = lazy(() => import('./pages/admin/AdminHousekeepingPage'));
const AdminMaintenancePage = lazy(() => import('./pages/admin/AdminMaintenancePage'));
const AdminPropertiesPage = lazy(() => import('./pages/admin/AdminPropertiesPage'));
const AdminFinancePage = lazy(() => import('./pages/admin/AdminFinancePage'));
const AdminCouponsPage = lazy(() => import('./pages/admin/AdminCouponsPage'));
const AdminStaffPage = lazy(() => import('./pages/admin/AdminStaffPage'));
const AdminSupportPage = lazy(() => import('./pages/admin/AdminSupportPage'));
const AdminImportsPage = lazy(() => import('./pages/admin/AdminImportsPage'));
const AdminAuditPage = lazy(() => import('./pages/admin/AdminAuditPage'));

export default function App() {
  return (
    <ThemeProvider>
      <CurrencyProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<LoadingState />}>
              <Routes>
                <Route element={<GuestLayout />}>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/properties" element={<PropertiesPage />} />
                  <Route path="/properties/:slug" element={<PropertyDetailPage />} />
                  <Route path="/book/:slug" element={<BookingCheckoutPage />} />
                  <Route path="/compare" element={<ComparePage />} />
                  <Route path="/support" element={<SupportPage />} />
                  <Route path="/login" element={<GuestLoginPage />} />
                  <Route path="/register" element={<GuestRegisterPage />} />
                  <Route path="/staff/login" element={<StaffLoginPage />} />
                  <Route path="/staff/accept-invitation" element={<AcceptInvitationPage />} />

                  <Route
                    path="/account"
                    element={
                      <RequireAuth>
                        <GuestAccountPage />
                      </RequireAuth>
                    }
                  />
                  <Route
                    path="/account/bookings"
                    element={
                      <RequireAuth>
                        <MyBookingsPage />
                      </RequireAuth>
                    }
                  />
                  <Route
                    path="/account/wishlist"
                    element={
                      <RequireAuth>
                        <WishlistPage />
                      </RequireAuth>
                    }
                  />
                </Route>

                <Route
                  path="/admin"
                  element={
                    <RequireStaff>
                      <AdminLayout />
                    </RequireStaff>
                  }
                >
                  <Route index element={<AdminDashboardPage />} />
                  <Route path="bookings" element={<RequireStaff permission="bookings:read"><AdminBookingsPage /></RequireStaff>} />
                  <Route path="rooms" element={<RequireStaff permission="properties:read"><AdminRoomsPage /></RequireStaff>} />
                  <Route path="housekeeping" element={<RequireStaff permission="housekeeping:manage"><AdminHousekeepingPage /></RequireStaff>} />
                  <Route path="maintenance" element={<RequireStaff permission="maintenance:manage"><AdminMaintenancePage /></RequireStaff>} />
                  <Route path="properties" element={<RequireStaff permission="properties:read"><AdminPropertiesPage /></RequireStaff>} />
                  <Route path="finance" element={<RequireStaff permission="payments:manage"><AdminFinancePage /></RequireStaff>} />
                  <Route path="coupons" element={<RequireStaff permission="coupons:manage"><AdminCouponsPage /></RequireStaff>} />
                  <Route path="staff" element={<RequireStaff permission="staff:manage"><AdminStaffPage /></RequireStaff>} />
                  <Route path="support" element={<RequireStaff permission="enquiries:manage"><AdminSupportPage /></RequireStaff>} />
                  <Route path="imports" element={<RequireStaff permission="imports:manage"><AdminImportsPage /></RequireStaff>} />
                  <Route path="audit" element={<RequireStaff permission="audit:view"><AdminAuditPage /></RequireStaff>} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </CurrencyProvider>
    </ThemeProvider>
  );
}
