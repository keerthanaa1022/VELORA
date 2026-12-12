import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingState } from '../components/ui/Feedback';

export function RequireAuth({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingState />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  return children;
}

export function RequireStaff({ children, permission = null }) {
  const { isAuthenticated, isStaff, loading, hasPermission } = useAuth();
  if (loading) return <LoadingState />;
  if (!isAuthenticated || !isStaff) return <Navigate to="/staff/login" replace />;
  if (permission && !hasPermission(permission)) {
    return (
      <div className="p-8 text-center">
        <h2 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">Access Restricted</h2>
        <p className="mt-2 text-sm text-velora-sage">Your staff role does not include permission: {permission}</p>
      </div>
    );
  }
  return children;
}
