import React, { useMemo } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { OrderRecord, ServiceItem } from '../../types/design';
import { formatPriceINR, isPaymentPending, isPaymentSettled } from '../../utils/orderUtils';

interface AdminReportsPanelProps {
  orders: OrderRecord[];
  services: ServiceItem[];
}

export const AdminReportsPanel: React.FC<AdminReportsPanelProps> = ({ orders }) => {
  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + (o.finalAmount || o.servicePrice || 0), 0),
    [orders]
  );

  const paidRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelled' && isPaymentSettled(o.paymentStatus))
        .reduce((sum, o) => sum + (o.finalAmount || o.servicePrice || 0), 0),
    [orders]
  );

  const pendingRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelled' && isPaymentPending(o.paymentStatus))
        .reduce((sum, o) => sum + (o.finalAmount || o.servicePrice || 0), 0),
    [orders]
  );

  const handleExportCSV = () => {
    const headers = [
      'Order ID',
      'Customer Name',
      'Mobile',
      'Service',
      'Amount',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Date',
    ];
    const rows = orders.map((o) => [
      o.orderId || '',
      `"${(o.customerName || '').replace(/"/g, '""')}"`,
      o.mobile || '',
      `"${(o.serviceName || '').replace(/"/g, '""')}"`,
      o.finalAmount || o.servicePrice || 0,
      o.paymentMethod || 'Online',
      o.paymentStatus || 'Pending',
      o.status || 'Pending',
      typeof o.createdAt === 'number' ? new Date(o.createdAt).toISOString() : '',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `gurudev_studio_orders_report_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="gd-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-extrabold text-xl text-[#121B30] flex items-center gap-2">
            <FileText className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />
            <span>Financial &amp; Business Reports</span>
          </h2>
          <p className="text-xs text-[#000000]/70 mt-1">
            Download comprehensive CSV statements or print studio performance reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCSV}
            className="gd-glow-btn-blue px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            <span>Export CSV Report</span>
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Financial Statement Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Total Gross Value</span>
            <ShieldCheck className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {formatPriceINR(totalRevenue)}
          </p>
          <p className="text-[11px] text-[#000000]/60">All non-cancelled orders</p>
        </div>

        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">Paid / Collected</span>
            <ShieldCheck className="w-5 h-5 text-[#2EBB6C]" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {formatPriceINR(paidRevenue)}
          </p>
          <p className="text-[11px] text-[#000000]/60">Verified online &amp; paid COD</p>
        </div>

        <div className="gd-admin-stat-card rounded-2xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#121B30]/70 uppercase">
              Pending Collection
            </span>
            <ShieldCheck className="w-5 h-5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30]">
            {formatPriceINR(pendingRevenue)}
          </p>
          <p className="text-[11px] text-[#000000]/60">Pending COD / UPI verification</p>
        </div>
      </div>

      {/* Statement Table Preview */}
      <div className="gd-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#121B30]">
            Recent Transactions Statement
          </h3>
          <span className="text-xs text-[#4975B9] font-mono-tabular font-semibold">
            Showing latest {Math.min(orders.length, 25)} orders
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#121B30] text-white font-bold">
                <th className="p-3 rounded-tl-xl">Order ID</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Service</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Payment</th>
                <th className="p-3">Status</th>
                <th className="p-3 rounded-tr-xl">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ACC0ED]/60">
              {orders.slice(0, 25).map((ord) => (
                <tr key={ord.orderId} className="hover:bg-[#ACC0ED]/15 transition-colors">
                  <td className="p-3 font-mono-tabular font-bold text-[#121B30]">
                    {ord.orderId}
                  </td>
                  <td className="p-3 font-semibold text-[#000000]">{ord.customerName}</td>
                  <td className="p-3 text-[#000000]/80">{ord.serviceName}</td>
                  <td className="p-3 font-mono-tabular font-bold text-[#4975B9]">
                    {formatPriceINR(ord.finalAmount || ord.servicePrice || 0)}
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#ACC0ED]/25 border border-[#ACC0ED] text-[#121B30]">
                      {ord.paymentMethod || 'Online'} · {ord.paymentStatus || 'Pending'}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#ACC0ED]/35 border border-[#4975B9]/30 text-[#121B30]">
                      {ord.status || 'Pending'}
                    </span>
                  </td>
                  <td className="p-3 font-mono-tabular text-[#000000]/65">
                    {typeof ord.createdAt === 'number'
                      ? new Date(ord.createdAt).toLocaleDateString('en-IN')
                      : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
