import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api, { setAccessToken, registerSessionInvalidator } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    registerSessionInvalidator(clearSession);
  }, [clearSession]);

  // Restore session from secure HTTP-only refresh cookie on mount (never trusting localStorage)
  const restoreSession = useCallback(async () => {
    try {
      const res = await api.post('/auth/refresh');
      if (res.data?.data?.accessToken) {
        setAccessToken(res.data.data.accessToken);
        setUser(res.data.data.user);
      }
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  const registerGuest = async (payload) => {
    const res = await api.post('/auth/register', payload);
    return res.data.data;
  };

  const verifyOtp = async (payload) => {
    const res = await api.post('/auth/verify-otp', payload);
    setAccessToken(res.data.data.accessToken);
    setUser(res.data.data.user);
    return res.data.data.user;
  };

  const loginGuest = async (payload) => {
    const res = await api.post('/auth/login', payload);
    if (res.data.data.requiresOtpVerification) {
      return res.data.data;
    }
    setAccessToken(res.data.data.accessToken);
    setUser(res.data.data.user);
    return { user: res.data.data.user };
  };

  const loginStaffStep1 = async (payload) => {
    const res = await api.post('/auth/staff/login', payload);
    return res.data.data;
  };

  const verifyStaff2fa = async (payload) => {
    const res = await api.post('/auth/staff/verify-2fa', payload);
    setAccessToken(res.data.data.accessToken);
    setUser(res.data.data.user);
    return res.data.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      clearSession();
    }
  };

  const refreshUser = async () => {
    const res = await api.get('/auth/me');
    setUser(res.data.data.user);
    return res.data.data.user;
  };

  const hasPermission = useCallback(
    (perm) => {
      if (!user) return false;
      if (user.roles?.includes('SUPER_ADMIN')) return true;
      return user.permissions?.includes(perm) || false;
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isStaff: user?.userType === 'STAFF',
        registerGuest,
        verifyOtp,
        loginGuest,
        loginStaffStep1,
        verifyStaff2fa,
        logout,
        refreshUser,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
