import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { subscribeOrdersByTrackingKeys } from '../services/firebaseService';
import type { ConfirmedOrderSummary, OrderTrackingRecord, SiteSettings } from '../types/design';
import {
  DEFAULT_CONFIRM_REDIRECT_SECONDS,
  getConfirmationOrderStatusDisplay,
} from '../utils/orderConfirmationSession';
import { formatPriceINR, isPaymentSettled } from '../utils/orderUtils';
import { buildOrderConfirmationWhatsAppUrl } from '../utils/whatsappConfig';
import { WhatsAppIcon } from './WhatsAppIcon';

interface ConfirmOrderPageProps {
  latestOrder: ConfirmedOrderSummary | null;
  initialCountdownSeconds?: number;
  settings: SiteSettings;
  onGoToMyOrders: (orderId?: string, trackingKey?: string) => void;
  onNewOrder: () => void;
}

export const ConfirmOrderPage: React.FC<ConfirmOrderPageProps> = ({
  latestOrder,
  initialCountdownSeconds = DEFAULT_CONFIRM_REDIRECT_SECONDS,
  settings,
  onGoToMyOrders,
  onNewOrder,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const [liveSyncedRecord, setLiveSyncedRecord] = useState<OrderTrackingRecord | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.min(30, Math.round(initialCountdownSeconds)))
  );
  const [timerCancelled, setTimerCancelled] = useState(false);
  const redirectedRef = useRef(false);

  // Keep synced with newly placed order & reset countdown cleanly when orderId changes
  useEffect(() => {
    redirectedRef.current = false;
    setTimerCancelled(false);
    setLiveSyncedRecord(null);
    setSecondsLeft(Math.max(0, Math.min(30, Math.round(initialCountdownSeconds))));
  }, [latestOrder?.orderId, initialCountdownSeconds]);

  // Real-time Firebase sync so Admin Status / Payment changes reflect immediately on Confirm screen
  useEffect(() => {
    const trackingKey = latestOrder?.trackingKey?.trim();
    if (!trackingKey) return undefined;

    const unsubscribe = subscribeOrdersByTrackingKeys(
      [trackingKey],
      (records) => {
        const matched =
          records.find((r) => r.orderId === latestOrder?.orderId) || records[0] || null;
        if (matched) {
          setLiveSyncedRecord(matched);
        }
      },
      () => {
        // Keep displaying the confirmed snapshot smoothly on transient network errors
      }
    );

    return () => {
      unsubscribe();
    };
  }, [latestOrder?.orderId, latestOrder?.trackingKey]);

  const effectiveOrder = useMemo<ConfirmedOrderSummary | null>(() => {
    if (!latestOrder) return null;
    if (!liveSyncedRecord) return latestOrder;
    return {
      ...latestOrder,
      customerName: liveSyncedRecord.customerName || latestOrder.customerName,
      serviceName: liveSyncedRecord.serviceName || latestOrder.serviceName,
      serviceCategory: liveSyncedRecord.serviceCategory || latestOrder.serviceCategory,
      quantity:
        typeof liveSyncedRecord.quantity === 'number' && liveSyncedRecord.quantity >= 1
          ? liveSyncedRecord.quantity
          : latestOrder.quantity,
      servicePrice:
        typeof liveSyncedRecord.servicePrice === 'number'
          ? liveSyncedRecord.servicePrice
          : latestOrder.servicePrice,
      discountAmount:
        typeof liveSyncedRecord.discountAmount === 'number'
          ? liveSyncedRecord.discountAmount
          : latestOrder.discountAmount,
      finalAmount:
        typeof liveSyncedRecord.finalAmount === 'number'
          ? liveSyncedRecord.finalAmount
          : latestOrder.finalAmount,
      paymentStatus: liveSyncedRecord.paymentStatus || latestOrder.paymentStatus,
      orderStatus: liveSyncedRecord.status || latestOrder.orderStatus,
      orderLink: liveSyncedRecord.orderLink || latestOrder.orderLink,
    };
  }, [latestOrder, liveSyncedRecord]);

  // 5-second automatic countdown -> redirects to My Orders (never WhatsApp)
  useEffect(() => {
    if (!effectiveOrder || timerCancelled || redirectedRef.current) return undefined;

    if (secondsLeft <= 0) {
      redirectedRef.current = true;
      onGoToMyOrders(effectiveOrder.orderId, effectiveOrder.trackingKey);
      return undefined;
    }

    const timeout = window.setTimeout(() => {
      setSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [effectiveOrder, onGoToMyOrders, secondsLeft, timerCancelled]);

  const handleCopyOrderId = async () => {
    if (!effectiveOrder) return;
    try {
      await navigator.clipboard.writeText(effectiveOrder.orderId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const handleViewOrdersClick = () => {
    setTimerCancelled(true);
    redirectedRef.current = true;
    onGoToMyOrders(effectiveOrder?.orderId, effectiveOrder?.trackingKey);
  };

  const handleNewOrderClick = () => {
    setTimerCancelled(true);
    redirectedRef.current = true;
    onNewOrder();
  };

  if (!effectiveOrder) {
    return (
      <section aria-labelledby="confirm-order-heading" className="max-w-lg mx-auto px-4 sm:px-6 pt-6 pb-24 sm:py-8">
        <div className="bg-white rounded-[28px] p-6 sm:p-8 shadow-[0_14px_40px_rgba(18,27,48,0.08)] border border-slate-100 text-center space-y-5 text-[#121B30]">
          <div className="mx-auto w-16 h-16 rounded-full bg-[#EEF4FF] border border-[#BFD6FF] flex items-center justify-center text-[#007AFF]">
            <ClipboardList className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1
              id="confirm-order-heading"
              className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30]"
            >
              View Your Recent Orders
            </h1>
            <p className="text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
              Open My Orders to track live progress, or start a new design order anytime.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onGoToMyOrders()}
              data-testid="confirm-view-orders-btn"
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_8px_20px_rgba(0,122,255,0.28)] transition-all active:scale-[0.98]"
            >
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
              <span>View Orders</span>
            </button>
            <button
              type="button"
              onClick={onNewOrder}
              data-testid="confirm-new-order-btn"
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#EEF5FF] hover:bg-[#DFECFF] text-[#0066D6] border border-[#B8D4FF] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              <span>New Order</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const quantity =
    typeof effectiveOrder.quantity === 'number' && effectiveOrder.quantity >= 1
      ? Math.round(effectiveOrder.quantity)
      : 1;
  const originalPrice = Math.max(0, effectiveOrder.servicePrice || 0);
  const discountAmount = Math.max(0, effectiveOrder.discountAmount || 0);
  const finalPayable = Math.max(0, effectiveOrder.finalAmount ?? originalPrice);
  const paymentPaid = isPaymentSettled(effectiveOrder.paymentStatus);
  const statusDisplay = getConfirmationOrderStatusDisplay(
    effectiveOrder.orderStatus || 'Pending'
  );
  const totalCountdown = Math.max(1, DEFAULT_CONFIRM_REDIRECT_SECONDS);
  const countdownProgress = Math.max(
    0,
    Math.min(100, Math.round((secondsLeft / totalCountdown) * 100))
  );

  const whatsappMediaUrl = buildOrderConfirmationWhatsAppUrl(
    effectiveOrder.orderId,
    effectiveOrder.customerName
  );

  return (
    <section
      aria-labelledby="confirm-order-heading"
      className="max-w-xl mx-auto px-4 sm:px-6 pt-4 pb-24 sm:py-8"
    >
      <div
        data-testid="order-confirmation-card"
        className="bg-white rounded-[30px] p-5 sm:p-8 shadow-[0_18px_50px_rgba(18,27,48,0.1)] border border-slate-100 space-y-6 text-[#121B30]"
      >
        {/* 1. SUCCESS HEADER WITH ANIMATED GREEN CHECKMARK */}
        <div className="text-center space-y-3.5 pt-1">
          <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#22C55E]/25 gd-success-ring-pulse"
            />
            <div
              data-testid="order-success-checkmark"
              className="relative w-20 h-20 rounded-full bg-gradient-to-br from-[#22C55E] to-[#16A34A] flex items-center justify-center shadow-[0_10px_28px_rgba(22,163,74,0.34)] gd-success-circle-pop"
            >
              <svg
                viewBox="0 0 36 36"
                className="w-10 h-10 text-white"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M8.5 18.5L15 25L27.5 11.5"
                  stroke="currentColor"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="gd-success-check-stroke"
                />
              </svg>
            </div>
          </div>

          <div className="space-y-1.5">
            <h1
              id="confirm-order-heading"
              className="font-display font-extrabold text-2xl sm:text-[28px] text-[#121B30] tracking-tight leading-tight"
            >
              {effectiveOrder.paymentMethod === 'Razorpay' && paymentPaid
                ? 'Payment Successful & Order Confirmed!'
                : 'Order Placed Successfully!'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 font-medium max-w-md mx-auto leading-relaxed">
              Your order has been successfully submitted. Thank you for choosing GURUDEV STUDIO!
            </p>
          </div>

          {effectiveOrder.paymentMethod === 'Razorpay' && paymentPaid && (
            <div
              role="status"
              data-testid="confirm-payment-successful-banner"
              className="rounded-2xl bg-[#E8F8EF] border border-[#86EFAC] px-4 py-3 text-left flex items-center gap-3"
            >
              <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#15803D]">Payment Successful</p>
                <p className="text-[11px] text-[#166534] font-medium truncate">
                  Verified via Razorpay ({formatPriceINR(finalPayable)}) · ID:{' '}
                  <span className="font-mono-tabular font-bold">
                    {effectiveOrder.razorpayPaymentId || effectiveOrder.paymentReference}
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 2. ORDER DETAILS CARD (Clean White iPhone-style Card) */}
        <div
          data-testid="confirm-order-details-card"
          className="rounded-3xl bg-[#F8FAFC] border border-slate-200/80 divide-y divide-slate-200/75 overflow-hidden"
        >
          {/* Order ID */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500">Order ID</span>
            <div className="flex items-center gap-2 min-w-0">
              <span
                data-testid="confirm-order-id"
                className="font-mono-tabular font-extrabold text-sm text-[#0066D6]"
              >
                {effectiveOrder.orderId}
              </span>
              <button
                type="button"
                onClick={handleCopyOrderId}
                aria-label="Copy Order ID"
                className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-[#0066D6] hover:border-[#93C5FD] flex items-center justify-center cursor-pointer transition-colors"
              >
                {copiedId ? (
                  <Check className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Customer Name */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Customer Name</span>
            <span
              data-testid="confirm-customer-name"
              className="text-sm font-bold text-[#121B30] text-right truncate"
            >
              {effectiveOrder.customerName}
            </span>
          </div>

          {/* WhatsApp Number */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">WhatsApp Number</span>
            <span
              data-testid="confirm-whatsapp-number"
              className="text-sm font-mono-tabular font-bold text-[#121B30] text-right"
            >
              {effectiveOrder.mobile}
            </span>
          </div>

          {/* Selected Service */}
          <div className="px-4 py-3 flex items-start justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0 pt-0.5">
              Selected Service
            </span>
            <div className="text-right min-w-0">
              <p
                data-testid="confirm-selected-service"
                className="text-sm font-bold text-[#121B30] leading-snug"
              >
                {effectiveOrder.serviceName}
              </p>
              {effectiveOrder.serviceCategory && (
                <p className="text-[11px] font-semibold text-[#0066D6]">
                  {effectiveOrder.serviceCategory}
                </p>
              )}
            </div>
          </div>

          {effectiveOrder.orderLink && (
            <div className="px-4 py-3 flex items-start justify-between gap-3">
              <span className="text-xs font-semibold text-slate-500 shrink-0">Order Link</span>
              <span
                data-testid="confirm-order-link"
                className="text-xs font-semibold text-[#2563EB] text-right break-all"
              >
                {effectiveOrder.orderLink}
              </span>
            </div>
          )}

          {/* Quantity */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Quantity</span>
            <span
              data-testid="confirm-quantity"
              className="text-sm font-mono-tabular font-bold text-[#121B30]"
            >
              {quantity}
            </span>
          </div>

          {/* Original Price */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Original Price</span>
            <span
              data-testid="confirm-original-price"
              className="text-sm font-mono-tabular font-semibold text-slate-700"
            >
              {originalPrice > 0 ? formatPriceINR(originalPrice) : 'Quote on Request'}
            </span>
          </div>

          {/* Discount */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Discount</span>
            <span
              data-testid="confirm-discount"
              className={`text-sm font-mono-tabular font-bold ${
                discountAmount > 0 ? 'text-[#16A34A]' : 'text-slate-500'
              }`}
            >
              {discountAmount > 0 ? `-${formatPriceINR(discountAmount)}` : formatPriceINR(0)}
            </span>
          </div>

          {/* Final Payable Amount */}
          <div className="px-4 py-3.5 bg-white flex items-center justify-between gap-3">
            <span className="text-xs font-extrabold uppercase tracking-wide text-[#121B30] shrink-0">
              Final Payable Amount
            </span>
            <span
              data-testid="confirm-final-amount"
              className="text-base font-mono-tabular font-extrabold text-[#16A34A]"
            >
              {finalPayable > 0 ? formatPriceINR(finalPayable) : 'Quote on Request'}
            </span>
          </div>

          {/* Payment Method */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Payment Method</span>
            <span
              data-testid="confirm-payment-method"
              className="text-sm font-bold text-[#121B30] text-right"
            >
              {effectiveOrder.paymentMethod}
            </span>
          </div>

          {(effectiveOrder.razorpayPaymentId || effectiveOrder.paymentReference) && (
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-500 shrink-0">
                {effectiveOrder.paymentMethod === 'Razorpay' ? 'Razorpay Payment ID' : 'Payment Reference'}
              </span>
              <span
                data-testid="confirm-payment-reference"
                className="text-xs font-mono-tabular font-bold text-[#121B30] text-right break-all"
              >
                {effectiveOrder.razorpayPaymentId || effectiveOrder.paymentReference}
              </span>
            </div>
          )}

          {/* Payment Status */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Payment Status</span>
            <span
              data-testid="confirm-payment-status"
              className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border ${
                paymentPaid
                  ? 'bg-[#E8F8EF] text-[#15803D] border-[#86EFAC]'
                  : 'bg-[#EEF4FF] text-[#1D4ED8] border-[#BFD6FF]'
              }`}
            >
              {effectiveOrder.paymentStatus}
            </span>
          </div>

          {/* Order Status */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-500 shrink-0">Order Status</span>
            <span
              data-testid="confirm-order-status"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-extrabold border ${statusDisplay.badgeClass}`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
              {statusDisplay.label}
            </span>
          </div>
        </div>

        {/* 3. AUTOMATIC 5-SECOND REDIRECT COUNTDOWN */}
        {!timerCancelled && (
          <div
            data-testid="confirm-redirect-countdown"
            role="status"
            aria-live="polite"
            className="rounded-2xl bg-[#EEF5FF] border border-[#BFD6FF] p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0055B8]">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Redirecting to My Orders automatically...</span>
              </span>
              <span
                data-testid="confirm-countdown-seconds"
                className="font-mono-tabular font-extrabold text-sm text-[#0066D6]"
              >
                {secondsLeft}s
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white overflow-hidden">
              <div
                className="h-full rounded-full bg-[#007AFF] transition-all duration-700 ease-linear"
                style={{ width: `${countdownProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* 4. TWO ACTION BUTTONS (Blue iPhone-style buttons) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleViewOrdersClick}
            data-testid="confirm-view-orders-btn"
            className="min-h-[50px] px-5 py-3 rounded-2xl bg-gradient-to-r from-[#007AFF] to-[#2563EB] hover:from-[#0066D6] hover:to-[#1D4ED8] text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-[0_10px_24px_rgba(0,122,255,0.28)] transition-all active:scale-[0.98]"
          >
            <ClipboardList className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>View Orders</span>
          </button>

          <button
            type="button"
            onClick={handleNewOrderClick}
            data-testid="confirm-new-order-btn"
            className="min-h-[50px] px-5 py-3 rounded-2xl bg-[#EEF5FF] hover:bg-[#DFECFF] text-[#0066D6] border border-[#93C5FD] font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 stroke-[2.6] shrink-0" aria-hidden="true" />
            <span>New Order</span>
          </button>
        </div>

        {/* 5. OPTIONAL MANUAL WHATSAPP MEDIA SUBMISSION (NO AUTO-REDIRECT) */}
        <div
          data-testid="confirm-whatsapp-submission-box"
          className="rounded-2xl bg-[#F0FDF4] border border-[#86EFAC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#22C55E] text-white flex items-center justify-center shrink-0 shadow-xs">
              <WhatsAppIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#121B30]">
                ઓર્ડર માટે જરૂરી ફોટા / વિડિયો મોકલો
              </p>
              <p className="text-[11px] text-slate-600 truncate">
                Order ID: {effectiveOrder.orderId} (Optional manual upload)
              </p>
            </div>
          </div>

          <a
            href={whatsappMediaUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="confirm-direct-whatsapp-btn"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
          >
            <span>Send Media</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
};
