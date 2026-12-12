import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../services/api';
import { ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function GuestLoginPage() {
  const { loginGuest, verifyOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || '/account/bookings';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpStep, setOtpStep] = useState(null); // { email, purpose }
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginGuest({
        email,
        password,
        deviceInfo: navigator.userAgent?.slice(0, 120),
      });
      if (res.requiresOtpVerification) {
        setOtpStep({ email: res.email, purpose: res.otpPurpose });
        setInfo(`A 6-digit verification code has been dispatched to ${res.email}.`);
      } else {
        navigate(from, { replace: true });
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to sign in'));
    } finally {
      setLoading(false);
    }
  };

  const handleOtpVerify = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyOtp({
        email: otpStep.email,
        code: otpCode,
        purpose: otpStep.purpose,
        deviceInfo: navigator.userAgent?.slice(0, 120),
      });
      navigate(from, { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid verification code'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="velora-container flex min-h-[75vh] items-center justify-center py-12">
      <div className="card-luxury w-full max-w-md p-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">VELORA Guest Access</p>
        <h1 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          {otpStep ? 'Verify Your Device' : 'Welcome Back'}
        </h1>

        <div className="mt-4 space-y-3">
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          <SuccessBanner message={info} />
        </div>

        {!otpStep ? (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="guest-email" className="block text-xs font-bold uppercase tracking-wider text-velora-charcoal dark:text-velora-soft-sage">
                Email Address
              </label>
              <input
                id="guest-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field mt-1"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="guest-password" className="block text-xs font-bold uppercase tracking-wider text-velora-charcoal dark:text-velora-soft-sage">
                Password
              </label>
              <input
                id="guest-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field mt-1"
                placeholder="••••••••"
              />
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            {import.meta.env.DEV && (
              <div className="rounded-sm border border-velora-soft-sage bg-velora-ivory/60 p-3 text-xs dark:border-velora-charcoal dark:bg-white/5">
                <p className="font-bold text-velora-emerald dark:text-velora-sand">Development Demo Account:</p>
                <p className="mt-0.5 text-velora-charcoal dark:text-velora-soft-sage">
                  guest@velora.demo / VeloraDemo!2026
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEmail('guest@velora.demo');
                    setPassword('VeloraDemo!2026');
                  }}
                  className="mt-2 font-bold text-velora-emerald underline dark:text-velora-sand"
                >
                  Fill Demo Guest Credentials
                </button>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleOtpVerify} className="mt-6 space-y-4">
            <div>
              <label htmlFor="guest-otp" className="block text-xs font-bold uppercase tracking-wider">
                6-Digit Email OTP
              </label>
              <input
                id="guest-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="input-field mt-1 text-center text-lg tracking-[0.4em]"
                placeholder="000000"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-velora-soft-sage pt-4 text-xs dark:border-velora-charcoal">
          <span>
            New to VELORA?{' '}
            <Link to="/register" className="font-bold text-velora-emerald underline dark:text-velora-sand">
              Create Guest Account
            </Link>
          </span>
          <Link to="/staff/login" className="text-velora-sage hover:underline">
            Staff Portal →
          </Link>
        </div>
      </div>
    </div>
  );
}
