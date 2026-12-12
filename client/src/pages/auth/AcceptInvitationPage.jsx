import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { extractErrorMessage } from '../../services/api';
import { ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function AcceptInvitationPage() {
  const navigate = useNavigate();
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/staff/accept-invitation', { token, password, phone });
      setSuccess('Staff account activated! Redirecting to Staff Sign In...');
      setTimeout(() => navigate('/staff/login'), 1500);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to accept invitation'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="velora-container flex min-h-[75vh] items-center justify-center py-12">
      <div className="card-luxury w-full max-w-md p-8">
        <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Accept Staff Invitation
        </h1>
        <p className="mt-1 text-xs text-velora-sage">Set your personal password to activate your VELORA staff credentials.</p>

        <div className="mt-4 space-y-3">
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          <SuccessBanner message={success} />
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="inv-token" className="block text-xs font-bold uppercase tracking-wider">Invitation Token</label>
            <input id="inv-token" required value={token} onChange={(e) => setToken(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label htmlFor="inv-phone" className="block text-xs font-bold uppercase tracking-wider">Phone (Optional)</label>
            <input id="inv-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label htmlFor="inv-pass" className="block text-xs font-bold uppercase tracking-wider">Create Password</label>
            <input id="inv-pass" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input-field mt-1" />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Activating...' : 'Activate Staff Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
