import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { extractErrorMessage } from '../../services/api';
import { ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function StaffLoginPage() {
  const { loginStaffStep1, verifyStaff2fa } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpRequired, setOtpRequired] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleStep1 = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginStaffStep1({ email, password });
      setOtpRequired(true);
      setInfo(`Two-factor authentication code sent to ${email}.`);
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid staff credentials'));
    } finally {
      setLoading(false);
    }
  };

  const handleStep2 = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyStaff2fa({ email, code });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid 2FA code'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="velora-container flex min-h-[75vh] items-center justify-center py-12">
      <div className="card-luxury w-full max-w-md p-8">
        <div className="flex items-center gap-2 text-velora-emerald dark:text-velora-sand">
          <ShieldCheck className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-[0.2em]">Authorized Staff Portal</span>
        </div>
        <h1 className="mt-2 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          {otpRequired ? 'Staff 2FA Verification' : 'Staff Sign In'}
        </h1>
        <p className="mt-1 text-xs text-velora-sage">
          Password plus email two-factor authentication is mandatory for all staff sessions.
        </p>

        <div className="mt-4 space-y-3">
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          <SuccessBanner message={info} />
        </div>

        {!otpRequired ? (
          <form onSubmit={handleStep1} className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-email" className="block text-xs font-bold uppercase tracking-wider">Staff Email</label>
              <input
                id="staff-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field mt-1"
                placeholder="role@velora.demo"
              />
            </div>
            <div>
              <label htmlFor="staff-pass" className="block text-xs font-bold uppercase tracking-wider">Password</label>
              <input
                id="staff-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field mt-1"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Validating...' : 'Continue to 2FA'}
            </button>

            {import.meta.env.DEV && (
              <div className="rounded-sm border border-velora-soft-sage bg-velora-ivory/60 p-3 text-xs dark:border-velora-charcoal dark:bg-white/5">
                <p className="font-bold text-velora-emerald dark:text-velora-sand">Development Staff Demo Accounts:</p>
                <p className="mt-0.5 text-velora-sage">Password for all demo staff: VeloraDemo!2026</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[
                    ['Super Admin', 'superadmin@velora.demo'],
                    ['Marine PM', 'manager.marine@velora.demo'],
                    ['Front Desk', 'frontdesk@velora.demo'],
                    ['Housekeeping', 'housekeeping@velora.demo'],
                    ['Finance', 'finance@velora.demo'],
                  ].map(([lbl, em]) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setEmail(em);
                        setPassword('VeloraDemo!2026');
                      }}
                      className="rounded-sm border border-velora-soft-sage px-2 py-1 text-[11px] font-bold hover:bg-white dark:border-velora-charcoal dark:hover:bg-white/10"
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleStep2} className="mt-6 space-y-4">
            <div>
              <label htmlFor="staff-otp" className="block text-xs font-bold uppercase tracking-wider">6-Digit 2FA Code</label>
              <input
                id="staff-otp"
                type="text"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="input-field mt-1 text-center text-lg tracking-[0.4em]"
                placeholder="000000"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? 'Verifying 2FA...' : 'Sign In to Portal'}
            </button>
          </form>
        )}

        <p className="mt-6 border-t border-velora-soft-sage pt-4 text-center text-xs text-velora-sage dark:border-velora-charcoal">
          Staff accounts are provisioned by invitation only.{' '}
          <Link to="/staff/accept-invitation" className="underline">Have an invitation token?</Link>
        </p>
      </div>
    </div>
  );
}
