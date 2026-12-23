import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  MessageSquareText,
  Share2,
  ShieldAlert,
  Video,
} from 'lucide-react';
import type { OrderTrackingRecord, SiteSettings } from '../types/design';
import { loadCustomerLocalProfile } from '../utils/profileUtils';
import {
  buildWhatsAppUrl,
  formatPaymentMethodLabel,
  formatPriceINR,
  isPaymentSettled,
  normalizeOrderStatus,
} from '../utils/orderUtils';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppMediaSubmissionUrl,
} from '../utils/whatsappConfig';
import {
  TRACKING_STAGE_LIST,
  buildDetailedUpdateFeed,
  buildHorizontalMilestones,
  buildTimelineSteps,
  extractTimestampIso,
  getOrderStatusBadgeClass,
  isValidExternalHttpUrl,
  isVideoMediaUrl,
  splitDateAndTimeLabels,
} from '../utils/orderTrackingTimeline';
import { resolveAssetUrl } from '../utils/assetUrl';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppIcon';

interface SharedOrderViewProps {
  order: OrderTrackingRecord;
  brandName: string;
  settings: SiteSettings;
  onBack: () => void;
}

interface FlipkartOrderDetailsViewProps extends SharedOrderViewProps {
  onSeeAllUpdates: () => void;
}

export const FlipkartOrderDetailsView: React.FC<FlipkartOrderDetailsViewProps> = ({
  order,
  brandName,
  settings,
  onBack,
  onSeeAllUpdates,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const normalizedStatus = normalizeOrderStatus(order.status);
  const horizontal = buildHorizontalMilestones(order);
  const orderDateIso = extractTimestampIso(order.createdAt);
  const orderDateParts = splitDateAndTimeLabels(orderDateIso);
  const currentTimeParts = splitDateAndTimeLabels(horizontal.currentTimestamp);

  const whatsappDigits = settings.whatsappNumber || WHATSAPP_SUPPORT_NUMBERS[0].digits;
  const helpUrl = buildWhatsAppUrl(
    whatsappDigits,
    `Hello ${brandName} Support, I need help with my Order ${order.orderId} (${order.serviceName}). Customer: ${order.customerName}.`
  );

  const whatsappSendUrl =
    buildWhatsAppMediaSubmissionUrl(whatsappDigits, {
      brandName,
      orderId: order.orderId,
      customerName: order.customerName,
      serviceName: order.serviceName,
    }) ||
    buildWhatsAppUrl(
      whatsappDigits,
      `Hello ${brandName} team, I am sending photos and videos for my order ${order.orderId}.`
    );

  const handleCopyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(order.orderId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleShare = async () => {
    const shareText = `${brandName} — Order ID: ${order.orderId} | Service: ${order.serviceName} | Status: ${normalizedStatus}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: `Order ${order.orderId} - ${brandName}`,
          text: shareText,
        });
        return;
      }
    } catch {
      // user cancelled or share unavailable; fall back to copy
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareFeedback('Order details copied!');
      window.setTimeout(() => setShareFeedback(null), 2200);
    } catch {
      setShareFeedback('Unable to copy order details');
      window.setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  const originalPrice = order.servicePrice ?? 0;
  const discountAmount = Math.max(0, order.discountAmount ?? 0);
  const finalAmount = order.finalAmount ?? Math.max(0, originalPrice - discountAmount);
  const hasDiscount = discountAmount > 0 && finalAmount < originalPrice;
  const paymentPaid = isPaymentSettled(order.paymentStatus);
  const localProfile = loadCustomerLocalProfile();
  const displayWhatsappNumber =
    localProfile.mobile &&
    order.maskedMobile &&
    localProfile.mobile.slice(-4) === order.maskedMobile.slice(-4)
      ? localProfile.mobile
      : order.maskedMobile || '—';
  const cleanOrderLink = (order.orderLink || '').trim();
  const uploadedMedia = Array.isArray(order.referencePhotos)
    ? order.referencePhotos.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];

  return (
    <div
      data-testid="order-details-screen"
      className="min-h-[calc(100vh-110px)] pb-28 md:pb-12 bg-[#F1F5FA]"
    >
      {/* 1. FLIPKART-STYLE STICKY TOP APP BAR */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-[0_2px_10px_rgba(18,27,48,0.06)]">
        <div className="max-w-2xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              data-testid="order-details-back-btn"
              aria-label="Back to My Orders"
              className="w-9 h-9 rounded-full hover:bg-slate-100 text-[#121B30] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <h1 className="font-display font-extrabold text-base sm:text-lg text-[#121B30] truncate">
              Order Details
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={helpUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="order-details-help-btn"
              className="h-9 px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <HelpCircle className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>Help</span>
            </a>

            <button
              type="button"
              onClick={() => void handleShare()}
              data-testid="order-details-share-btn"
              aria-label="Share Order Details"
              className="h-9 px-3 rounded-full bg-[#EEF4FF] hover:bg-[#DCE8FB] text-[#1D4ED8] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-3 sm:px-5 pt-4 space-y-3.5">
        {shareFeedback && (
          <div
            role="status"
            className="rounded-xl bg-[#121B30] text-white text-xs font-bold px-3.5 py-2.5 text-center shadow-md"
          >
            {shareFeedback}
          </div>
        )}

        {/* 2. ORDER INFORMATION CARD */}
        <section
          aria-label="Order Information"
          data-testid="order-info-card"
          className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_16px_rgba(18,27,48,0.05)] overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Order Information
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${getOrderStatusBadgeClass(
                normalizedStatus
              )}`}
            >
              {normalizedStatus}
            </span>
          </div>

          <div className="p-4 space-y-3.5">
            {/* Order ID row */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">Order ID</p>
                <p className="font-mono-tabular font-extrabold text-sm text-[#121B30] mt-0.5">
                  {order.orderId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyOrderId()}
                className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#121B30] text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
              >
                {copiedId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                    <span className="text-[#16A34A]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {/* Category & Service Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Selected Category</p>
                <p className="font-bold text-[#4975B9]">
                  {order.serviceCategory || 'Design Studio'}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Selected Service</p>
                <p className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                  {order.serviceName}
                </p>
              </div>
            </div>

            {/* Structured Grid */}
            <div className="grid grid-cols-2 gap-3.5 pt-2 border-t border-slate-100 text-xs">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Customer Name</p>
                <p className="font-bold text-[#121B30] break-words">{order.customerName}</p>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">WhatsApp Number</p>
                <p className="font-bold text-[#121B30] font-mono-tabular">
                  {displayWhatsappNumber}
                </p>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Order Date &amp; Time</p>
                <p className="font-bold text-[#121B30] font-mono-tabular">
                  {orderDateParts.dateLabel || 'Just now'}
                  {orderDateParts.timeLabel ? ` · ${orderDateParts.timeLabel}` : ''}
                </p>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Order Status</p>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border ${getOrderStatusBadgeClass(
                    normalizedStatus
                  )}`}
                >
                  {normalizedStatus}
                </span>
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Payment Status</p>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    paymentPaid
                      ? 'bg-[#E8F8EF] text-[#15803D] border-[#86EFAC]'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {paymentPaid ? 'Paid / Verified' : order.paymentStatus || 'Pending'}
                </span>
                {order.paymentMethod && (
                  <p className="text-[10px] font-semibold text-slate-500 mt-0.5">
                    {formatPaymentMethodLabel(order.paymentMethod)}
                  </p>
                )}
              </div>

              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-slate-500">Price Breakdown</p>
                <div className="space-y-0.5 font-mono-tabular">
                  <p className="text-[11px] text-slate-600">
                    Original: <strong className="text-[#121B30]">{formatPriceINR(originalPrice)}</strong>
                  </p>
                  <p className="text-[11px] text-[#15803D]">
                    Discount: <strong>{hasDiscount ? `-${formatPriceINR(discountAmount)}` : '₹0'}</strong>
                  </p>
                  <p className="text-xs font-extrabold text-[#121B30]">
                    Final Price: {formatPriceINR(finalAmount)}
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Order Link */}
            <div className="pt-2.5 border-t border-slate-100 space-y-1 text-xs">
              <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                <span>Customer Order Link</span>
              </p>
              {cleanOrderLink ? (
                isValidExternalHttpUrl(cleanOrderLink) ? (
                  <a
                    href={cleanOrderLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-bold text-[#2563EB] hover:underline break-all"
                  >
                    <span>{cleanOrderLink}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <p className="font-semibold text-[#121B30] break-all">{cleanOrderLink}</p>
                )
              ) : (
                <p className="text-slate-400 font-medium">Not provided</p>
              )}
            </div>
          </div>
        </section>

        {/* 3. FLIPKART-STYLE ORDER TRACKING CARD (Horizontal Progress Timeline) */}
        <section
          aria-label="Order Tracking"
          data-testid="order-tracking-horizontal-card"
          className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_16px_rgba(18,27,48,0.05)] overflow-hidden"
        >
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                Order Tracking
              </h2>
              <span className="text-[11px] font-bold text-[#16A34A] inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse" />
                Live Updates
              </span>
            </div>

            {horizontal.isCancelled ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-rose-800">
                <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-bold text-xs sm:text-sm">ઓર્ડર રદ થયો છે (Order Cancelled)</p>
                  <p className="text-xs leading-relaxed">
                    {horizontal.currentMessage || 'This order was cancelled.'}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 3-Step Horizontal Progress Bar */}
                <div
                  data-testid="horizontal-progress-timeline"
                  className="relative pt-2 pb-1"
                >
                  {/* Connecting line behind dots */}
                  <div
                    aria-hidden="true"
                    className="absolute top-[21px] left-[16.66%] right-[16.66%] h-[4px] bg-slate-200 rounded-full overflow-hidden"
                  >
                    <div
                      className="h-full bg-[#16A34A] rounded-full transition-all duration-500"
                      style={{ width: `${horizontal.lineProgressPercent}%` }}
                    />
                  </div>

                  <div className="relative grid grid-cols-3 gap-2">
                    {horizontal.milestones.map((m) => {
                      const dt = splitDateAndTimeLabels(m.timestamp);
                      const isDone = m.state === 'completed';
                      const isCurrent = m.state === 'current';
                      return (
                        <div
                          key={m.id}
                          data-testid={`horizontal-step-${m.id}`}
                          data-state={m.state}
                          className="flex flex-col items-center text-center px-1"
                        >
                          <div
                            className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center border-2 transition-all ${
                              isDone
                                ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                : isCurrent
                                  ? 'bg-[#16A34A] border-[#41D181] text-white shadow-[0_0_0_4px_rgba(22,163,74,0.22)]'
                                  : 'bg-white border-slate-300 text-slate-400'
                            }`}
                          >
                            {isDone || isCurrent ? (
                              <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                            ) : (
                              <span className="w-2 h-2 rounded-full bg-slate-300" />
                            )}
                          </div>

                          <p
                            className={`mt-2 text-[11px] sm:text-xs font-extrabold leading-tight ${
                              m.state === 'pending' ? 'text-slate-400' : 'text-[#121B30]'
                            }`}
                          >
                            {m.labelGu}
                          </p>
                          <p
                            className={`text-[10px] font-semibold leading-tight mt-0.5 ${
                              m.state === 'pending' ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {m.labelEn}
                          </p>

                          {dt.dateLabel ? (
                            <div className="mt-1.5 space-y-0.5 font-mono-tabular">
                              <p className="text-[10px] font-bold text-[#16A34A] leading-tight">
                                {dt.dateLabel}
                              </p>
                              {dt.timeLabel && (
                                <p className="text-[9px] text-slate-500 leading-tight">
                                  {dt.timeLabel}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="mt-1.5 text-[10px] text-slate-400">Pending</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Current Status Message Box */}
                <div className="rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] px-3.5 py-3 flex items-start gap-2.5">
                  <MessageSquareText
                    className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs sm:text-sm font-bold text-[#14532D] leading-snug break-words">
                      {horizontal.currentMessage}
                    </p>
                    {(currentTimeParts.dateLabel || currentTimeParts.timeLabel) && (
                      <p className="text-[10px] font-semibold text-[#15803D]/80 font-mono-tabular">
                        {currentTimeParts.dateLabel}
                        {currentTimeParts.timeLabel ? ` · ${currentTimeParts.timeLabel}` : ''}
                      </p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 4. SEE ALL UPDATES BUTTON */}
          <button
            type="button"
            onClick={onSeeAllUpdates}
            data-testid="see-all-updates-btn"
            className="w-full h-12 px-4 border-t border-slate-200 bg-white hover:bg-[#F8FAFC] text-[#1D4ED8] font-display font-extrabold text-sm flex items-center justify-between cursor-pointer transition-colors"
          >
            <span>See All Updates</span>
            <ChevronRight className="w-5 h-5" aria-hidden="true" />
          </button>
        </section>

        {/* 5. REQUIREMENTS, UPLOADED MEDIA & WHATSAPP SUBMISSION */}
        <section className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_16px_rgba(18,27,48,0.05)] p-4 space-y-3.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            Design Details &amp; Media
          </h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold text-slate-500">Design Size / Format</p>
              <p className="font-bold text-[#121B30]">{order.designSize || 'Standard Preset'}</p>
            </div>
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold text-slate-500">Language</p>
              <p className="font-bold text-[#121B30]">{order.language || 'Gujarati'}</p>
            </div>
            {order.requirements && (
              <div className="col-span-2 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">Customer Requirements</p>
                <p className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-[#121B30] whitespace-pre-line font-medium">
                  {order.requirements}
                </p>
              </div>
            )}
          </div>

          {uploadedMedia.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Uploaded Photos / Videos ({uploadedMedia.length})</span>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {uploadedMedia.map((mediaUrl, idx) => {
                  const resolvedUrl = resolveAssetUrl(mediaUrl);
                  const isVid = isVideoMediaUrl(resolvedUrl || mediaUrl);
                  return (
                    <div
                      key={`${mediaUrl}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
                    >
                      {isVid ? (
                        <div className="space-y-1">
                          <video
                            src={resolvedUrl || mediaUrl}
                            controls
                            playsInline
                            preload="metadata"
                            className="w-full h-28 object-cover bg-slate-900"
                          />
                          <div className="px-2 pb-1.5 flex items-center justify-between text-[10px] font-bold text-[#121B30]">
                            <span className="inline-flex items-center gap-1">
                              <Video className="w-3 h-3 text-[#4975B9]" aria-hidden="true" />
                              Video #{idx + 1}
                            </span>
                            <a
                              href={resolvedUrl || mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#2563EB] hover:underline"
                            >
                              Open
                            </a>
                          </div>
                        </div>
                      ) : (
                        <a
                          href={resolvedUrl || mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block group"
                        >
                          <SafeImage
                            src={resolvedUrl || mediaUrl}
                            alt={`Order attachment ${idx + 1}`}
                            className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                            fallbackLabel={`Photo #${idx + 1}`}
                          />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <a
            href={whatsappSendUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`whatsapp-submit-btn-${order.orderId}`}
            className="gd-glow-btn-whatsapp w-full min-h-[46px] px-4 py-2.5 rounded-xl font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
          >
            <WhatsAppIcon animated className="w-5 h-5 shrink-0" />
            <span>SEND PHOTO &amp; VIDEO ON WHATSAPP</span>
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>
        </section>
      </div>
    </div>
  );
};

export const DetailedTrackingHistoryView: React.FC<SharedOrderViewProps> = ({
  order,
  brandName,
  settings,
  onBack,
}) => {
  const normalizedStatus = normalizeOrderStatus(order.status);
  const feed = buildDetailedUpdateFeed(order);
  const timeline = buildTimelineSteps(order);
  const upcomingStages = timeline.isCancelled
    ? []
    : TRACKING_STAGE_LIST.slice(timeline.currentStageIndex + 1);

  const whatsappDigits = settings.whatsappNumber || WHATSAPP_SUPPORT_NUMBERS[0].digits;
  const helpUrl = buildWhatsAppUrl(
    whatsappDigits,
    `Hello ${brandName} Support, I have a question about tracking updates for Order ${order.orderId}.`
  );

  return (
    <div
      data-testid="detailed-tracking-history-screen"
      className="min-h-[calc(100vh-110px)] pb-28 md:pb-12 bg-[#F1F5FA]"
    >
      {/* Top App Bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-[0_2px_10px_rgba(18,27,48,0.06)]">
        <div className="max-w-2xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              data-testid="tracking-history-back-btn"
              aria-label="Back to Order Details"
              className="w-9 h-9 rounded-full hover:bg-slate-100 text-[#121B30] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-extrabold text-base text-[#121B30] leading-tight truncate">
                All Tracking Updates
              </h1>
              <p className="text-[11px] font-mono-tabular text-slate-500 truncate">
                {order.orderId}
              </p>
            </div>
          </div>

          <a
            href={helpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <HelpCircle className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
            <span>Help</span>
          </a>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-3 sm:px-5 pt-4 space-y-3.5">
        {/* Mini Order Summary */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex items-center justify-between gap-3 shadow-[0_3px_12px_rgba(18,27,48,0.04)]">
          <div className="min-w-0">
            <p className="font-display font-extrabold text-sm text-[#121B30] truncate">
              {order.serviceName}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">{order.customerName}</p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 ${getOrderStatusBadgeClass(
              normalizedStatus
            )}`}
          >
            {normalizedStatus}
          </span>
        </div>

        {/* Flipkart-Style Full Vertical Green Timeline */}
        <section
          aria-label="Detailed Tracking History"
          className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_16px_rgba(18,27,48,0.05)] p-4 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                Order Status History
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                દરેક અપડેટ તારીખ અને સમય સાથે અહીં સુરક્ષિત રહે છે
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-[#E8F8EF] border border-[#86EFAC] text-[#15803D] text-[11px] font-bold font-mono-tabular shrink-0">
              {feed.length} Updates
            </span>
          </div>

          <ol className="relative" aria-label="Full order tracking history">
            {feed.map((entry, idx) => {
              const isLastRendered = idx === feed.length - 1 && upcomingStages.length === 0;
              const nextIsCompleted = idx < feed.length - 1;
              const { dateLabel, timeLabel } = splitDateAndTimeLabels(entry.timestamp);
              const isCancelledEntry = entry.status === 'Cancelled';

              return (
                <li
                  key={entry.id}
                  data-testid={`history-entry-${idx}`}
                  className={`relative flex gap-4 ${isLastRendered ? 'pb-0' : 'pb-6'}`}
                >
                  {/* Green Timeline Dot + Vertical Green Line */}
                  <div className="relative flex flex-col items-center shrink-0 w-5">
                    <span
                      className={`relative z-10 w-4 h-4 rounded-full mt-1 border-2 ${
                        isCancelledEntry
                          ? 'bg-rose-600 border-rose-200'
                          : entry.isLatest
                            ? 'bg-[#16A34A] border-[#86EFAC] shadow-[0_0_0_4px_rgba(22,163,74,0.2)]'
                            : 'bg-[#16A34A] border-[#16A34A]'
                      }`}
                    />
                    {!isLastRendered && (
                      <span
                        aria-hidden="true"
                        className={`w-[3px] flex-1 min-h-[34px] mt-1 rounded-full ${
                          nextIsCompleted && !isCancelledEntry
                            ? 'bg-[#16A34A]'
                            : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>

                  {/* Update Body */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={`font-display font-extrabold text-sm sm:text-base leading-snug ${
                          isCancelledEntry ? 'text-rose-700' : 'text-[#121B30]'
                        }`}
                      >
                        {entry.title}
                      </h3>
                      {entry.isLatest && !isCancelledEntry && (
                        <span className="px-2 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold">
                          Latest
                        </span>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed break-words font-medium">
                      {entry.message}
                    </p>

                    {(dateLabel || timeLabel) && (
                      <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-semibold text-slate-500 font-mono-tabular">
                        {dateLabel && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-[#16A34A]" aria-hidden="true" />
                            <span>{dateLabel}</span>
                          </span>
                        )}
                        {timeLabel && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                            <span>{timeLabel}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}

            {/* Upcoming Pending Stages */}
            {upcomingStages.map((stage, uIdx) => {
              const isLastUpcoming = uIdx === upcomingStages.length - 1;
              return (
                <li
                  key={`upcoming-${stage.stage}`}
                  className={`relative flex gap-4 ${isLastUpcoming ? 'pb-0' : 'pb-5'}`}
                >
                  <div className="relative flex flex-col items-center shrink-0 w-5">
                    <span className="relative z-10 w-3.5 h-3.5 rounded-full mt-1 bg-white border-2 border-slate-300" />
                    {!isLastUpcoming && (
                      <span
                        aria-hidden="true"
                        className="w-[2px] flex-1 min-h-[26px] mt-1 bg-slate-200 rounded-full"
                      />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-0.5 opacity-60">
                    <p className="font-display font-bold text-sm text-slate-500 leading-snug">
                      {stage.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      આગળનું સ્ટેટસ · Pending
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
};
