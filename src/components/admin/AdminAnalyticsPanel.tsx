import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  IndianRupee,
  Package,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { OrderRecord, ServiceItem } from '../../types/design';
import { computeOrderAnalyticsSeries } from '../../utils/adminStats';
import { formatPriceINR } from '../../utils/orderUtils';

interface AdminAnalyticsPanelProps {
  orders: OrderRecord[];
  services: ServiceItem[];
}

export const AdminAnalyticsPanel: React.FC<AdminAnalyticsPanelProps> = ({ orders }) => {
  const [dateRange, setDateRange] = useState<'7d' | '30d' | 'all'>('30d');

  const filteredOrders = useMemo(() => {
    const now = Date.now();
    if (dateRange === '7d') {
      const cutoff = now - 7 * 24 * 60 * 60 * 1000;
      return orders.filter((o) => {
        const t = typeof o.createdAt === 'number' ? o.createdAt : now;
        return t >= cutoff;
      });
    }
    if (dateRange === '30d') {
      const cutoff = now - 30 * 24 * 60 * 60 * 1000;
      return orders.filter((o) => {
        const t = typeof o.createdAt === 'number' ? o.createdAt : now;
        return t >= cutoff;
      });
    }
    return orders;
  }, [orders, dateRange]);

  const totalRevenue = useMemo(
    () =>
      filteredOrders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + (o.finalAmount || o.servicePrice || 0), 0),
    [filteredOrders]
  );

  const totalOrdersCount = filteredOrders.length;
  const completedOrdersCount = filteredOrders.filter((o) => o.status === 'Completed').length;
  const pendingOrdersCount = filteredOrders.filter(
    (o) => o.status === 'Pending' || o.status === 'Confirmed'
  ).length;

  const analyticsSeries = useMemo(
    () => computeOrderAnalyticsSeries(filteredOrders, dateRange === '7d' ? 7 : 14),
    [filteredOrders, dateRange]
  );

  const maxSeriesCount = useMemo(
    () => Math.max(1, ...analyticsSeries.map((d) => d.ordersCount)),
    [analyticsSeries]
  );

  // Sales by Category
  const categorySales = useMemo(() => {
    const map: Record<string, { count: number; revenue: number }> = {};
    for (const order of filteredOrders) {
      if (order.status === 'Cancelled') continue;
      const cat = order.serviceCategory || order.categoryId || 'General';
      if (!map[cat]) {
        map[cat] = { count: 0, revenue: 0 };
      }
      map[cat].count += 1;
      map[cat].revenue += order.finalAmount || order.servicePrice || 0;
    }
    return Object.entries(map).map(([category, data]) => ({
      category,
      ...data,
    }));
  }, [filteredOrders]);

  // Most Popular Services
  const popularServices = useMemo(() => {
    const map: Record<string, { name: string; count: number; revenue: number }> = {};
    for (const order of filteredOrders) {
      if (order.status === 'Cancelled') continue;
      const sName = order.serviceName || order.serviceId || 'Custom Service';
      if (!map[sName]) {
        map[sName] = { name: sName, count: 0, revenue: 0 };
      }
      map[sName].count += 1;
      map[sName].revenue += order.finalAmount || order.servicePrice || 0;
    }
    return Object.values(map)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [filteredOrders]);

  return (
    <div className="space-y-6">
      {/* Top Header & Date Range Filter */}
      <div className="gd-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-xl text-[#121B30] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />
            <span>Studio Analytics &amp; Insights</span>
          </h2>
          <p className="text-xs text-[#000000]/70 mt-1">
            Real-time sales performance, revenue breakdown, category insights, and order trends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-[#ACC0ED]/25 p-1.5 rounded-xl border border-[#ACC0ED]">
          <Calendar className="w-4 h-4 text-[#4975B9] ml-1.5" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setDateRange('7d')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              dateRange === '7d'
                ? 'gd-admin-gradient-badge text-white'
                : 'text-[#121B30] hover:bg-white'
            }`}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => setDateRange('30d')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              dateRange === '30d'
                ? 'gd-admin-gradient-badge text-white'
                : 'text-[#121B30] hover:bg-white'
            }`}
          >
            Last 30 Days
          </button>
          <button
            type="button"
            onClick={() => setDateRange('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              dateRange === 'all'
                ? 'gd-admin-gradient-badge text-white'
                : 'text-[#121B30] hover:bg-white'
            }`}
          >
            All Time
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Total Revenue</span>
            <span className="w-10 h-10 rounded-xl gd-admin-gradient-badge flex items-center justify-center">
              <IndianRupee className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {formatPriceINR(totalRevenue)}
          </p>
          <p className="text-[11px] text-[#000000]/60">Verified sales volume</p>
        </div>

        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Total Orders</span>
            <span className="w-10 h-10 rounded-xl gd-admin-gradient-badge flex items-center justify-center">
              <Package className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {totalOrdersCount}
          </p>
          <p className="text-[11px] text-[#000000]/60">Placed in selected range</p>
        </div>

        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Completed</span>
            <span className="w-10 h-10 rounded-xl gd-admin-gradient-badge flex items-center justify-center">
              <TrendingUp className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {completedOrdersCount}
          </p>
          <p className="text-[11px] text-[#000000]/60">Successfully delivered</p>
        </div>

        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Pending / Active</span>
            <span className="w-10 h-10 rounded-xl gd-admin-gradient-badge flex items-center justify-center">
              <Users className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {pendingOrdersCount}
          </p>
          <p className="text-[11px] text-[#000000]/60">Awaiting processing</p>
        </div>
      </div>

      {/* Revenue & Orders Graph */}
      <div className="gd-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-lg text-[#121B30]">
            Daily Order Trend &amp; Volume
          </h3>
          <span className="px-3 py-1 rounded-xl bg-[#ACC0ED]/35 border border-[#4975B9]/30 text-[#121B30] text-xs font-mono-tabular font-bold">
            Live Firebase Metrics
          </span>
        </div>

        <div className="pt-4 pb-2">
          <div className="grid grid-cols-7 gap-2 items-end h-48">
            {analyticsSeries.map((day) => {
              const heightPct =
                day.ordersCount > 0
                  ? Math.max(16, Math.round((day.ordersCount / maxSeriesCount) * 100))
                  : 8;
              return (
                <div
                  key={day.dateKey}
                  className="flex flex-col items-center gap-2 h-full justify-end"
                >
                  <span className="text-[10px] font-mono-tabular font-bold text-[#121B30]">
                    {day.ordersCount > 0 ? day.ordersCount : ''}
                  </span>
                  <div
                    className="w-full max-w-[48px] rounded-t-lg bg-[#4975B9] hover:bg-[#121B30] transition-all relative group"
                    style={{ height: `${heightPct}%` }}
                  >
                    <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-[#121B30] text-white text-[10px] px-2 py-1 rounded shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-10">
                      {day.dateKey}: {day.ordersCount} orders ({formatPriceINR(day.revenue)})
                    </div>
                  </div>
                  <span className="text-[10px] font-medium text-[#000000]/70 truncate max-w-full">
                    {day.dateKey.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Breakdown & Popular Services */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="gd-card rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-lg text-[#121B30]">Sales by Category</h3>
          {categorySales.length === 0 ? (
            <p className="text-xs text-[#000000]/60 py-6 text-center">
              No category sales recorded in this date range.
            </p>
          ) : (
            <div className="space-y-3">
              {categorySales.map((cat) => (
                <div
                  key={cat.category}
                  className="p-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-sm text-[#121B30]">{cat.category}</p>
                    <p className="text-xs text-[#000000]/65">{cat.count} Orders</p>
                  </div>
                  <p className="font-mono-tabular font-extrabold text-sm text-[#4975B9]">
                    {formatPriceINR(cat.revenue)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="gd-card rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-lg text-[#121B30]">
            Most Popular Services
          </h3>
          {popularServices.length === 0 ? (
            <p className="text-xs text-[#000000]/60 py-6 text-center">
              No service orders recorded in this date range.
            </p>
          ) : (
            <div className="space-y-3">
              {popularServices.map((srv, idx) => (
                <div
                  key={srv.name}
                  className="p-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-lg gd-admin-gradient-badge font-extrabold text-xs flex items-center justify-center shrink-0">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#121B30] truncate">{srv.name}</p>
                      <p className="text-xs text-[#000000]/65">{srv.count} Orders</p>
                    </div>
                  </div>
                  <p className="font-mono-tabular font-extrabold text-sm text-[#4975B9] shrink-0">
                    {formatPriceINR(srv.revenue)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
