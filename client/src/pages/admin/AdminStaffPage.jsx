import React, { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

const STAFF_ROLES = [
  'SUPER_ADMIN',
  'CENTRAL_MANAGEMENT',
  'PROPERTY_MANAGER',
  'RESERVATIONS',
  'FRONT_DESK',
  'HOUSEKEEPING',
  'MAINTENANCE',
  'FINANCE',
  'SERVICE_STAFF',
];

export default function AdminStaffPage() {
  const { hasPermission } = useAuth();
  const [staff, setStaff] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [invite, setInvite] = useState({ email: '', firstName: '', lastName: '', roleName: 'FRONT_DESK', propertyId: '' });

  const load = async () => {
    setLoading(true);
    try {
      const [sRes, pRes] = await Promise.all([api.get('/admin/staff'), api.get('/admin/properties')]);
      setStaff(sRes.data.data || []);
      const pList = pRes.data.data || [];
      setProperties(pList);
      if (pList[0] && !invite.propertyId) setInvite((prev) => ({ ...prev, propertyId: pList[0].id }));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleInvite = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/admin/staff/invite', {
        email: invite.email,
        firstName: invite.firstName,
        lastName: invite.lastName,
        roleName: invite.roleName,
        propertyIds: invite.propertyId ? [invite.propertyId] : [],
      });
      setSuccess(`Staff invitation dispatched to ${invite.email}.`);
      setInvite((prev) => ({ ...prev, email: '', firstName: '', lastName: '' }));
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const handleDeactivate = async (id, email) => {
    if (!window.confirm(`Deactivate ${email} and immediately revoke all active sessions?`)) return;
    try {
      await api.patch(`/admin/staff/${id}/deactivate`);
      setSuccess(`Staff ${email} deactivated and sessions revoked.`);
      load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">Staff &amp; Access Governance</h1>
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {hasPermission('staff:invite') && (
        <form onSubmit={handleInvite} className="card-luxury grid gap-3 p-5 sm:grid-cols-5">
          <h2 className="sm:col-span-5 font-heading text-xl">Invite Staff Member (Super Admin Only)</h2>
          <input required placeholder="First Name" value={invite.firstName} onChange={(e) => setInvite({ ...invite, firstName: e.target.value })} className="input-field" />
          <input required placeholder="Last Name" value={invite.lastName} onChange={(e) => setInvite({ ...invite, lastName: e.target.value })} className="input-field" />
          <input required type="email" placeholder="Staff Email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} className="input-field" />
          <select value={invite.roleName} onChange={(e) => setInvite({ ...invite, roleName: e.target.value })} className="input-field">
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={invite.propertyId} onChange={(e) => setInvite({ ...invite, propertyId: e.target.value })} className="input-field">
            <option value="">Global / Unassigned</option>
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button type="submit" className="btn-primary sm:col-span-5">Send Secure Staff Invitation</button>
        </form>
      )}

      <div className="card-luxury overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-velora-soft-sage bg-velora-ivory/60 uppercase text-velora-sage dark:border-velora-charcoal dark:bg-white/5">
            <tr>
              <th className="p-3">Staff Member</th>
              <th className="p-3">Email</th>
              <th className="p-3">Role</th>
              <th className="p-3">Assigned Properties</th>
              <th className="p-3">Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-velora-soft-sage/50 dark:divide-velora-charcoal">
            {staff.map((s) => (
              <tr key={s.id}>
                <td className="p-3 font-bold">{s.firstName} {s.lastName}</td>
                <td className="p-3">{s.email}</td>
                <td className="p-3">{s.roles.map((r) => r.role.name).join(', ')}</td>
                <td className="p-3">{s.staffAssignments.map((sa) => sa.property?.name).filter(Boolean).join(', ') || 'Global'}</td>
                <td className="p-3">
                  <span className={`rounded px-2 py-0.5 font-bold ${s.isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                    {s.isActive ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td className="p-3">
                  {s.isActive && (
                    <button type="button" onClick={() => handleDeactivate(s.id, s.email)} className="text-red-700 underline">
                      Deactivate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
