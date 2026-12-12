import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../services/api';
import { ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function GuestRegisterPage() {
  const { registerGuest, verifyOtp } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    marketingConsent: false,
  });
  const [otpEmail, setOtpEmail] = useState(null);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await registerGuest(form);
      setOtpEmail(res.email);
      setSuccess(`Account created! Enter the 6-digit verification code sent to ${res.email}.`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyOtp({ email: otpEmail, code: otpCode, purpose: 'REGISTRATION' });
      navigate('/account');
    } catch (err) {
      setError(extractErrorMessage(err, 'OTP verification failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="velora-container flex min-h-[75vh] items-center justify-center py-12">
      <div className="card-luxury w-full max-w-lg p-8">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">VELORA Membership</p>
        <h1 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          {otpEmail ? 'Verify Your Email' : 'Begin Your Story'}
        </h1>

        <div className="mt-4 space-y-3">
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          <SuccessBanner message={success} />
        </div>

        {!otpEmail ? (
          <form onSubmit={handleRegister} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-first" className="block text-xs font-bold uppercase tracking-wider">First Name</label>
                <input
                  id="reg-first"
                  required
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label htmlFor="reg-last" className="block text-xs font-bold uppercase tracking-wider">Last Name</label>
                <input
                  id="reg-last"
                  required
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  className="input-field mt-1"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-bold uppercase tracking-wider">Email Address</label>
              <input
                id="reg-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field mt-1"
              />
            </div>

            <div>
              <label htmlFor="reg-phone" className="block text-xs font-bold uppercase tracking-wider">Phone Number</label>
              <input
                id="reg-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="input-field mt-1"
                placeholder="+91-98XXX-XXXXX"
              />
            </div>

            <div>
              <label htmlFor="reg-pass" className="block text-xs font-bold uppercase tracking-wider">Password</label>
              <input
                id="reg-pass"
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-field mt-1"
                placeholder="Min 8 chars, upper, lower, digit & symbol"
              />
            </div>

            <label className="flex items-start gap-2 text-xs text-velora-charcoal dark:text-velora-soft-sage">
              <input
                type="checkbox"
                checked={form.marketingConsent}
                onChange={(e) => setForm({ ...form, marketingConsent: e.target.checked })}
                className="mt-0.5"
              />
              <span>I consent to receive curated seasonal offers and editorial invitations from VELORA Hotels &amp; Resorts.</span>
            </label>

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Creating account...' : 'Create Guest Account'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="mt-6 space-y-4">
            <div>
              <label htmlFor="reg-otp" className="block text-xs font-bold uppercase tracking-wider">6-Digit Verification Code</label>
              <input
                id="reg-otp"
                type="text"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="input-field mt-1 text-center text-lg tracking-[0.4em]"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Verifying...' : 'Verify Email & Sign In'}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-velora-soft-sage pt-4 text-center text-xs dark:border-velora-charcoal">
          Already a VELORA member?{' '}
          <Link to="/login" className="font-bold text-velora-emerald underline dark:text-velora-sand">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
