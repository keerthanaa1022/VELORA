import React, { useEffect, useState } from 'react';
import { Award, Download, Trash2, Bell } from 'lucide-react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, ErrorAlert, SuccessBanner, ConfirmDialog } from '../../components/ui/Feedback';

export default function GuestAccountPage() {
  const { refreshUser, logout } = useAuth();
  const [profile, setProfile] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [basic, setBasic] = useState({ firstName: '', lastName: '', phone: '' });
  const [emailChange, setEmailChange] = useState({ currentPassword: '', newEmail: '', code: '', step: 1 });
  const [prefs, setPrefs] = useState({
    emailEnabled: true,
    smsEnabled: false,
    whatsappEnabled: false,
    marketingEmailOptIn: false,
    preferredChannel: 'EMAIL',
  });
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, nRes] = await Promise.all([api.get('/profile'), api.get('/notifications/my')]);
      const p = pRes.data.data;
      setProfile(p);
      setBasic({ firstName: p.firstName, lastName: p.lastName, phone: p.phone || '' });
      if (p.communicationPreference) setPrefs(p.communicationPreference);
      setNotifications(nRes.data.data || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveBasic = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.patch('/profile', basic);
      await refreshUser();
      setSuccess('Profile details updated.');
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleEmailStep = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      if (emailChange.step === 1) {
        await api.post('/profile/request-email-change', {
          currentPassword: emailChange.currentPassword,
          newEmail: emailChange.newEmail,
        });
        setEmailChange((prev) => ({ ...prev, step: 2 }));
        setSuccess(`Verification OTP dispatched to ${emailChange.newEmail}.`);
      } else {
        await api.post('/profile/confirm-email-change', {
          newEmail: emailChange.newEmail,
          code: emailChange.code,
        });
        setEmailChange({ currentPassword: '', newEmail: '', code: '', step: 1 });
        await refreshUser();
        setSuccess('Email updated and verified.');
        load();
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const savePrefs = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.patch('/profile/preferences', {
        emailEnabled: prefs.emailEnabled,
        smsEnabled: prefs.smsEnabled,
        whatsappEnabled: prefs.whatsappEnabled,
        marketingEmailOptIn: prefs.marketingEmailOptIn,
        preferredChannel: prefs.preferredChannel,
      });
      setSuccess('Notification preferences saved.');
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleExport = async () => {
    try {
      const res = await api.get('/profile/export');
      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'velora-guest-data-export.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await api.post('/profile/deletion-request', { reason: 'Guest self-service privacy request' });
      await logout();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;
  if (!profile) return null;

  return (
    <div className="velora-container py-10 space-y-8">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">Guest Sanctuary</p>
        <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Account, VELORA Rewards &amp; Privacy
        </h1>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {/* Loyalty Banner */}
      {profile.loyaltyAccount && (
        <div className="card-luxury bg-velora-emerald p-6 text-velora-ivory">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-velora-sand">
                <Award className="h-4 w-4" /> VELORA Rewards · {profile.loyaltyAccount.tier} Tier
              </p>
              <p className="mt-2 font-heading text-4xl font-bold">
                {profile.loyaltyAccount.pointsBalance.toLocaleString()} Points
              </p>
              <p className="mt-1 text-xs text-velora-soft-sage">
                1 point = ₹1 redemption (up to 25% of booking) · Earned 1 pt per ₹200 eligible spend · Points never expire
              </p>
            </div>
            <div className="text-xs text-velora-soft-sage">
              <p>Lifetime Earned: {profile.loyaltyAccount.lifetimeEarned} pts</p>
              <p>Lifetime Redeemed: {profile.loyaltyAccount.lifetimeRedeemed} pts</p>
            </div>
          </div>

          {profile.loyaltyAccount.transactions?.length > 0 && (
            <div className="mt-5 border-t border-white/15 pt-4">
              <p className="text-xs font-bold uppercase tracking-wider text-velora-sand">Recent Points Ledger</p>
              <div className="mt-2 space-y-1.5 text-xs">
                {profile.loyaltyAccount.transactions.slice(0, 6).map((tx) => (
                  <div key={tx.id} className="flex justify-between">
                    <span>{tx.description}</span>
                    <span className="font-bold">{tx.points > 0 ? `+${tx.points}` : tx.points} pts</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile Info */}
        <form onSubmit={saveBasic} className="card-luxury space-y-4 p-6">
          <h2 className="font-heading text-2xl">Personal Details</h2>
          <p className="text-xs text-velora-sage">Verified Email: <strong>{profile.email}</strong></p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prof-first" className="block text-xs font-bold uppercase">First Name</label>
              <input id="prof-first" required value={basic.firstName} onChange={(e) => setBasic({ ...basic, firstName: e.target.value })} className="input-field mt-1" />
            </div>
            <div>
              <label htmlFor="prof-last" className="block text-xs font-bold uppercase">Last Name</label>
              <input id="prof-last" required value={basic.lastName} onChange={(e) => setBasic({ ...basic, lastName: e.target.value })} className="input-field mt-1" />
            </div>
          </div>
          <div>
            <label htmlFor="prof-phone" className="block text-xs font-bold uppercase">Phone</label>
            <input id="prof-phone" value={basic.phone} onChange={(e) => setBasic({ ...basic, phone: e.target.value })} className="input-field mt-1" />
          </div>
          <button type="submit" className="btn-primary">Save Personal Details</button>
        </form>

        {/* Email Change */}
        <form onSubmit={handleEmailStep} className="card-luxury space-y-4 p-6">
          <h2 className="font-heading text-2xl">Verified Email Change</h2>
          <p className="text-xs text-velora-sage">Changing your email requires password confirmation and OTP verification.</p>
          {emailChange.step === 1 ? (
            <>
              <input type="password" required placeholder="Current Password" value={emailChange.currentPassword} onChange={(e) => setEmailChange({ ...emailChange, currentPassword: e.target.value })} className="input-field" />
              <input type="email" required placeholder="New Email Address" value={emailChange.newEmail} onChange={(e) => setEmailChange({ ...emailChange, newEmail: e.target.value })} className="input-field" />
              <button type="submit" className="btn-secondary">Send Email Verification Code</button>
            </>
          ) : (
            <>
              <input required maxLength={6} placeholder="6-Digit OTP" value={emailChange.code} onChange={(e) => setEmailChange({ ...emailChange, code: e.target.value })} className="input-field" />
              <button type="submit" className="btn-primary">Confirm New Email</button>
            </>
          )}
        </form>

        {/* Notification Preferences */}
        <form onSubmit={savePrefs} className="card-luxury space-y-3 p-6">
          <h2 className="font-heading text-2xl">Notification Preferences</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={prefs.emailEnabled} onChange={(e) => setPrefs({ ...prefs, emailEnabled: e.target.checked })} /> Email Updates
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={prefs.smsEnabled} onChange={(e) => setPrefs({ ...prefs, smsEnabled: e.target.checked })} /> SMS Reminders
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={prefs.whatsappEnabled} onChange={(e) => setPrefs({ ...prefs, whatsappEnabled: e.target.checked })} /> WhatsApp Concierge Alerts
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={prefs.marketingEmailOptIn} onChange={(e) => setPrefs({ ...prefs, marketingEmailOptIn: e.target.checked })} /> Marketing Offers (Separate Consent)
          </label>
          <div>
            <label htmlFor="pref-ch" className="block text-xs font-bold uppercase">Preferred Channel</label>
            <select id="pref-ch" value={prefs.preferredChannel} onChange={(e) => setPrefs({ ...prefs, preferredChannel: e.target.value })} className="input-field mt-1">
              <option value="EMAIL">Email</option>
              <option value="SMS">SMS</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>
          </div>
          <button type="submit" className="btn-primary">Save Preferences</button>
        </form>

        {/* Data Export & Deletion + Notifications */}
        <div className="space-y-6">
          <div className="card-luxury p-6 space-y-3">
            <h2 className="font-heading text-2xl">Privacy &amp; Data Controls</h2>
            <p className="text-xs text-velora-sage">Download your complete profile &amp; booking history or request PII anonymization.</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleExport} className="btn-secondary text-xs">
                <Download className="h-4 w-4" /> Export My Data (JSON)
              </button>
              <button type="button" onClick={() => setConfirmDelete(true)} className="btn-ghost text-xs text-red-700 dark:text-red-400">
                <Trash2 className="h-4 w-4" /> Request Account Deletion
              </button>
            </div>
          </div>

          <div className="card-luxury p-6">
            <h2 className="flex items-center gap-2 font-heading text-xl">
              <Bell className="h-4 w-4 text-velora-sand" /> Recent Notifications
            </h2>
            {notifications.length === 0 ? (
              <p className="mt-2 text-xs text-velora-sage">No notifications yet.</p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {notifications.slice(0, 6).map((n) => (
                  <li key={n.id} className="border-b border-velora-soft-sage/50 pb-1.5 dark:border-velora-charcoal">
                    <p className="font-bold">{n.subject}</p>
                    <p className="text-velora-sage">{n.preferredChannel} · {n.status} · {n.createdAt.slice(0, 10)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Confirm Account Deletion"
        message="This will anonymize your personal data and sign you out immediately while retaining legally required financial ledger records. Continue?"
        confirmLabel="Delete My Account"
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
