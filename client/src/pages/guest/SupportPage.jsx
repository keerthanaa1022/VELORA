import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { extractErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { ErrorAlert, SuccessBanner } from '../../components/ui/Feedback';

export default function SupportPage() {
  const { user, isAuthenticated } = useAuth();
  const [properties, setProperties] = useState([]);
  const [myEnquiries, setMyEnquiries] = useState([]);
  const [myComplaints, setMyComplaints] = useState([]);

  const [enqForm, setEnqForm] = useState({
    propertyId: '',
    enquiryType: 'TRANSPORT_PICKUP',
    name: user ? `${user.firstName} ${user.lastName}` : '',
    email: user?.email || '',
    phone: user?.phone || '',
    subject: '',
    message: '',
    flightNumber: '',
  });

  const [compForm, setCompForm] = useState({
    propertyId: '',
    subject: '',
    description: '',
    priority: 'MEDIUM',
  });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    api
      .get('/properties?limit=20')
      .then((res) => {
        const list = res.data.data.items || [];
        setProperties(list);
        if (list[0]) setCompForm((prev) => ({ ...prev, propertyId: prev.propertyId || list[0].id }));
      })
      .catch(() => {});
  }, []);

  const loadMySupport = async () => {
    if (!isAuthenticated) return;
    try {
      const [eRes, cRes] = await Promise.all([
        api.get('/support/enquiries/my'),
        api.get('/support/complaints/my'),
      ]);
      setMyEnquiries(eRes.data.data || []);
      setMyComplaints(cRes.data.data || []);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadMySupport();
  }, [isAuthenticated]);

  const submitEnquiry = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api.post('/support/enquiries', {
        propertyId: enqForm.propertyId || null,
        enquiryType: enqForm.enquiryType,
        name: enqForm.name,
        email: enqForm.email,
        phone: enqForm.phone,
        subject: enqForm.subject,
        message: enqForm.message,
        metadataJson: enqForm.flightNumber ? { flightNumber: enqForm.flightNumber } : undefined,
      });
      setSuccess(`Enquiry ${res.data.data.enquiryNumber} received. Concierge response target: within 24 hours.`);
      setEnqForm((prev) => ({ ...prev, subject: '', message: '', flightNumber: '' }));
      loadMySupport();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitComplaint = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await api.post('/support/complaints', compForm);
      setSuccess(
        `Ticket ${res.data.data.ticketNumber} created (${res.data.data.status}). ${
          compForm.priority === 'CRITICAL' ? 'Immediately escalated to Property Manager.' : 'Response target: 24 hours.'
        }`
      );
      setCompForm((prev) => ({ ...prev, subject: '', description: '' }));
      loadMySupport();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="velora-container py-10 space-y-10">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-velora-sage">24/7 Hospitality Desk</p>
        <h1 className="mt-1 font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
          Concierge, Transport Enquiries &amp; Guest Support
        </h1>
        <p className="mt-1 text-sm text-velora-sage">
          All enquiries and support tickets carry a 24-hour response SLA. Transport requests are manually coordinated by our property concierge.
        </p>
      </div>

      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Enquiry & Transport Form */}
        <form onSubmit={submitEnquiry} className="card-luxury space-y-4 p-6">
          <h2 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
            Transport, Group &amp; Property Enquiry
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="enq-type" className="block text-xs font-bold uppercase">Enquiry Type</label>
              <select id="enq-type" value={enqForm.enquiryType} onChange={(e) => setEnqForm({ ...enqForm, enquiryType: e.target.value })} className="input-field mt-1">
                <option value="TRANSPORT_PICKUP">Airport Pickup Enquiry</option>
                <option value="TRANSPORT_DROP">Airport Drop-off Enquiry</option>
                <option value="LOCAL_TRANSPORT">Local Chauffeur Transport</option>
                <option value="GROUP_BOOKING">Large Group Booking Enquiry</option>
                <option value="PROPERTY">Property Specific Enquiry</option>
                <option value="GENERAL">General Contact</option>
              </select>
            </div>
            <div>
              <label htmlFor="enq-prop" className="block text-xs font-bold uppercase">Property (Optional)</label>
              <select id="enq-prop" value={enqForm.propertyId} onChange={(e) => setEnqForm({ ...enqForm, propertyId: e.target.value })} className="input-field mt-1">
                <option value="">Corporate Concierge</option>
                {properties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.city})</option>)}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input required placeholder="Full Name" aria-label="Full Name" value={enqForm.name} onChange={(e) => setEnqForm({ ...enqForm, name: e.target.value })} className="input-field" />
            <input required type="email" placeholder="Email" aria-label="Email" value={enqForm.email} onChange={(e) => setEnqForm({ ...enqForm, email: e.target.value })} className="input-field" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input placeholder="Phone" aria-label="Phone" value={enqForm.phone} onChange={(e) => setEnqForm({ ...enqForm, phone: e.target.value })} className="input-field" />
            <input placeholder="Flight / Arrival Time (for transfers)" aria-label="Flight Details" value={enqForm.flightNumber} onChange={(e) => setEnqForm({ ...enqForm, flightNumber: e.target.value })} className="input-field" />
          </div>
          <input required placeholder="Subject" aria-label="Enquiry Subject" value={enqForm.subject} onChange={(e) => setEnqForm({ ...enqForm, subject: e.target.value })} className="input-field" />
          <textarea required rows={3} placeholder="Details..." aria-label="Enquiry Details" value={enqForm.message} onChange={(e) => setEnqForm({ ...enqForm, message: e.target.value })} className="input-field" />
          <button type="submit" disabled={busy} className="btn-primary w-full">Submit Enquiry</button>
        </form>

        {/* Complaint Ticket Form */}
        <div className="card-luxury p-6">
          <h2 className="font-heading text-2xl text-velora-emerald dark:text-velora-ivory">
            File a Support or Complaint Ticket
          </h2>
          {!isAuthenticated ? (
            <p className="mt-4 text-sm text-velora-sage">
              Please <Link to="/login" className="font-bold underline">sign in</Link> to raise and track complaint tickets. Critical tickets immediately escalate to the Property Manager.
            </p>
          ) : (
            <form onSubmit={submitComplaint} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cmp-prop" className="block text-xs font-bold uppercase">Property</label>
                  <select id="cmp-prop" required value={compForm.propertyId} onChange={(e) => setCompForm({ ...compForm, propertyId: e.target.value })} className="input-field mt-1">
                    {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="cmp-prio" className="block text-xs font-bold uppercase">Priority</label>
                  <select id="cmp-prio" value={compForm.priority} onChange={(e) => setCompForm({ ...compForm, priority: e.target.value })} className="input-field mt-1">
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="CRITICAL">Critical (Immediate PM Escalation)</option>
                  </select>
                </div>
              </div>
              <input required placeholder="Issue Subject" aria-label="Complaint Subject" value={compForm.subject} onChange={(e) => setCompForm({ ...compForm, subject: e.target.value })} className="input-field" />
              <textarea required rows={4} placeholder="Describe the issue..." aria-label="Complaint Description" value={compForm.description} onChange={(e) => setCompForm({ ...compForm, description: e.target.value })} className="input-field" />
              <button type="submit" disabled={busy} className="btn-primary w-full">Submit Support Ticket</button>
            </form>
          )}
        </div>
      </div>

      {isAuthenticated && (myEnquiries.length > 0 || myComplaints.length > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card-luxury p-5">
            <h3 className="font-heading text-xl">My Enquiries</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {myEnquiries.map((e) => (
                <li key={e.id} className="border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
                  <span className="font-bold">{e.enquiryNumber}</span> · {e.enquiryType} ·{' '}
                  <span className="rounded bg-velora-soft-sage/60 px-1.5 py-0.5 font-bold">{e.status}</span>
                  <p className="mt-0.5">{e.subject}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="card-luxury p-5">
            <h3 className="font-heading text-xl">My Support Tickets</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {myComplaints.map((c) => (
                <li key={c.id} className="border-b border-velora-soft-sage/50 pb-2 dark:border-velora-charcoal">
                  <span className="font-bold">{c.ticketNumber}</span> · {c.priority} ·{' '}
                  <span className="rounded bg-velora-soft-sage/60 px-1.5 py-0.5 font-bold">{c.status}</span> (Esc. Lvl {c.escalationLevel})
                  <p className="mt-0.5">{c.subject}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
