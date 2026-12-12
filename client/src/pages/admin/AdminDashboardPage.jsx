import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import api, { extractErrorMessage } from '../../services/api';
import { LoadingState, ErrorAlert } from '../../components/ui/Feedback';

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .get(`/admin/dashboard?days=${days}`)
      .then((res) => setData(res.data.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [days]);

  if (loading) return <LoadingState message="Loading enterprise analytics..." />;
  if (error) return <ErrorAlert message={error} />;
  if (!data) return null;

  const { kpis } = data;
  const kpiCards = [
    { label: 'Total Bookings', value: kpis.totalBookings },
    { label: 'Total Revenue (INR)', value: `₹${Number(kpis.totalRevenueInr).toLocaleString('en-IN')}` },
    { label: 'Occupancy Rate', value: `${kpis.occupancyRate}%` },
    { label: 'ADR (Excl. Tax)', value: `₹${Number(kpis.adrInr).toLocaleString('en-IN')}` },
    { label: 'RevPAR', value: `₹${Number(kpis.revParInr).toLocaleString('en-IN')}` },
    { label: 'Cancellations', value: kpis.cancellations },
    { label: 'Refunds Initiated', value: `${kpis.refundsCount} (₹${Number(kpis.totalRefundsInr).toLocaleString('en-IN')})` },
    { label: 'Bookable Rooms', value: `${kpis.availableRoomCount} / ${kpis.totalPhysicalRooms}` },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-heading text-3xl text-velora-emerald dark:text-velora-ivory">
            Executive Operations Dashboard
          </h1>
          <p className="text-xs text-velora-sage">
            KPI formulas: Occupancy = Occupied Nights / Available Nights × 100 · ADR = Room Rev / Rooms Sold · RevPAR = Room Rev / Available Nights
          </p>
        </div>
        <select
          aria-label="Analytics timeframe"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="input-field w-40"
        >
          <option value={7}>Last 7 Days</option>
          <option value={30}>Last 30 Days</option>
          <option value={90}>Last 90 Days</option>
          <option value={365}>Last 365 Days</option>
        </select>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((c) => (
          <div key={c.label} className="card-luxury p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-velora-sage">{c.label}</p>
            <p className="mt-2 font-heading text-2xl font-bold text-velora-emerald dark:text-velora-sand">{c.value}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">Property Revenue Performance (INR)</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.propertyPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D8DCCB" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="revenueInr" fill="#183D35" name="Revenue (INR)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">Room Category Revenue (INR)</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.roomCategoryPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D8DCCB" />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="revenueInr" fill="#78917B" name="Revenue (INR)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Loyalty & Operations Summary */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">VELORA Rewards Analytics</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-velora-sage">Member Accounts</p>
              <p className="font-bold">{data.loyaltyAnalytics.accountsCount}</p>
            </div>
            <div>
              <p className="text-xs text-velora-sage">Active Points Pool</p>
              <p className="font-bold">{data.loyaltyAnalytics.activePointsPool.toLocaleString()} pts</p>
            </div>
            <div>
              <p className="text-xs text-velora-sage">Lifetime Points Earned</p>
              <p className="font-bold">{data.loyaltyAnalytics.lifetimePointsEarned.toLocaleString()} pts</p>
            </div>
            <div>
              <p className="text-xs text-velora-sage">Lifetime Points Redeemed</p>
              <p className="font-bold">{data.loyaltyAnalytics.lifetimePointsRedeemed.toLocaleString()} pts</p>
            </div>
          </div>
        </div>

        <div className="card-luxury p-5">
          <h2 className="font-heading text-xl">Staff Operations Snapshot</h2>
          <div className="mt-4 space-y-2 text-sm">
            <p>
              Open Maintenance Issues: <strong>{data.staffOperations.openMaintenanceCount}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              {data.staffOperations.housekeepingByStatus.map((h) => (
                <span key={h.status} className="rounded-sm bg-velora-soft-sage/60 px-2.5 py-1 text-xs font-bold">
                  {h.status}: {h.count}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
