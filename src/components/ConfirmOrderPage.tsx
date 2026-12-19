import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  Home,
} from 'lucide-react';
import type { ConfirmedOrderSummary, SiteSettings } from '../types/design';
import {
  formatPaymentMethodLabel,
  formatPriceINR,
  isPaymentSettled,
} from '../utils/orderUtils';
import { buildOrderConfirmationWhatsAppUrl } from '../utils/whatsappConfig';
import { WhatsAppIcon } from './WhatsAppIcon';

interface ConfirmOrderPageProps {
  latestOrder: ConfirmedOrderSummary | null;
  settings: SiteSettings;
  onGoToMyOrders: (orderId?: string, trackingKey?: string) => void;
  onBackToHome: () => void;
}

export const ConfirmOrderPage: React.FC<ConfirmOrderPageProps> = ({
  latestOrder,
  settings,
  onGoToMyOrders,
  onBackToHome,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const brandName = settings.brandName || 'Gurudev Studio';

  const handleCopyOrderId = async () => {
    if (!latestOrder) return;
    try {
      await navigator.clipboard.writeText(latestOrder.orderId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  if (!latestOrder) {
    return (
      <section aria-labelledby="confirm-order-heading" className="max-w-3xl mx-auto px-4 sm:px-6">
        <div className="bg-white rounded-3xl p-6 sm:p-10 shadow-xl border border-[#ACC0ED] text-center space-y-5 text-[#000000]">
          <div className="mx-auto w-20 h-20 rounded-full bg-[#ACC0ED]/35 border-2 border-[#4975B9] flex items-center justify-center text-[#4975B9] shadow-sm gd-icon-blink-glow">
            <ClipboardList className="w-10 h-10" aria-hidden="true" />
          </div>
          <h1
            id="confirm-order-heading"
            className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]"
          >
            Track Your Recent Orders
          </h1>
          <p className="text-sm text-[#000000]/75 max-w-md mx-auto">
            Open My Orders and enter your WhatsApp number to check live progress anytime.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onGoToMyOrders()}
              className="gd-glow-btn-royal min-h-[48px] px-6 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ClipboardList className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
              Go to My Orders
            </button>
            <button
              type="button"
              onClick={onBackToHome}
              className="gd-glow-btn-blue min-h-[48px] px-6 py-3 rounded-2xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Home className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
              Back to Home
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="confirm-order-heading"
      className="max-w-3xl mx-auto px-4 sm:px-6 py-6"
    >
      <div
        data-testid="order-confirmation-card"
        className="bg-white rounded-3xl p-6 sm:p-10 shadow-2xl border border-[#ACC0ED] space-y-6 text-[#000000]"
      >
        {/* Green circular success checkmark at the top */}
        <div className="text-center space-y-4">
          <div className="mx-auto w-22 h-22 sm:w-24 sm:h-24 rounded-full bg-[#41D181] text-[#000000] flex items-center justify-center shadow-[0_6px_20px_rgba(65,209,129,0.35)] gd-icon-blink-glow-green">
            <CheckCircle2 className="w-12 h-12 sm:w-14 sm:h-14 text-[#000000]" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <h1
              id="confirm-order-heading"
              className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000] tracking-tight"
            >
              Order Successfully Confirmed!
            </h1>

            <p className="text-sm sm:text-base text-[#000000]/75 font-medium">
              Thank you for choosing {brandName}.
            </p>
          </div>
        </div>

        {/* Clean rounded order details section */}
        <div className="bg-[#ACC0ED]/25 rounded-2xl p-5 sm:p-6 border border-[#ACC0ED] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Order Number</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-tabular font-extrabold text-[#4975B9] text-base">
                  {latestOrder.orderId}
                </span>
                <button
                  type="button"
                  onClick={handleCopyOrderId}
                  aria-label="Copy Order Number"
                  className="p-1.5 rounded-lg bg-white border border-[#ACC0ED] text-[#4975B9] hover:bg-[#4975B9] hover:text-white cursor-pointer transition-colors shadow-xs"
                >
                  {copiedId ? <Check className="w-[18px] h-[18px]" /> : <Copy className="w-[18px] h-[18px]" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Order Date</span>
              <p className="font-semibold text-[#000000]">
                {latestOrder.orderDateLabel || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Service Name</span>
              <p className="font-bold text-[#000000] text-base">{latestOrder.serviceName}</p>
              {latestOrder.serviceCategory && (
                <p className="text-xs font-semibold text-[#4975B9]">{latestOrder.serviceCategory}</p>
              )}
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Total Amount</span>
              <p className="font-mono-tabular font-extrabold text-[#000000] text-lg">
                {latestOrder.finalAmount > 0 ? formatPriceINR(latestOrder.finalAmount) : 'Quote on Request'}
                {latestOrder.finalAmount > 0 && latestOrder.discountAmount > 0 && (
                  <span className="ml-2 text-xs text-[#000000]/45 line-through font-normal">
                    {formatPriceINR(latestOrder.servicePrice)}
                  </span>
                )}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Payment Method</span>
              <p data-testid="confirm-payment-method" className="font-bold text-[#000000]">
                {formatPaymentMethodLabel(latestOrder.paymentMethod)}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Order Status</span>
              <p data-testid="confirm-order-status" className="font-bold text-[#4975B9]">
                {latestOrder.orderStatus || 'Confirmed'}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Payment Status</span>
              <p
                data-testid="confirm-payment-status"
                className={`font-bold ${
                  isPaymentSettled(latestOrder.paymentStatus)
                    ? 'text-[#000000] inline-block px-2 py-0.5 rounded-lg bg-[#41D181]/30'
                    : 'text-[#4975B9]'
                }`}
              >
                {latestOrder.paymentStatus}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-xs uppercase tracking-wider text-[#000000]/65 font-bold">Registration Date &amp; Time</span>
              <p className="font-mono-tabular text-xs text-[#000000]/75">
                {new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
        </div>

        {/* WhatsApp Photo / Video Sending Box */}
        <div
          data-testid="confirm-whatsapp-submission-box"
          className="rounded-2xl bg-[#ACC0ED]/25 border border-[#41D181] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#41D181] text-[#000000] flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green">
              <WhatsAppIcon animated className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm sm:text-base font-display font-extrabold text-[#000000]">
                તમારા ઓર્ડર માટે જરૂરી ફોટા અને વિડિયો WhatsApp દ્વારા મોકલો
              </p>
              <p className="text-xs sm:text-sm text-[#000000]/75">
                Order ID: <strong className="font-mono-tabular text-[#000000]">{latestOrder.orderId}</strong> અને Customer Name સાથે નીચેના બટન પર ક્લિક કરો.
              </p>
            </div>
          </div>

          <a
            href={buildOrderConfirmationWhatsAppUrl(
              latestOrder.orderId,
              latestOrder.customerName
            )}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="confirm-direct-whatsapp-btn"
            className="gd-glow-btn-whatsapp w-full min-h-[48px] px-4 py-3 rounded-2xl font-display font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2"
          >
            <WhatsAppIcon animated className="w-6 h-6 shrink-0" />
            <span>📸 SEND PHOTO &amp; VIDEO ON WHATSAPP</span>
            <ExternalLink className="w-5 h-5 shrink-0" />
          </a>
        </div>

        {/* Action buttons: My Orders & Back to Home */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={() => onGoToMyOrders(latestOrder.orderId, latestOrder.trackingKey)}
            className="gd-glow-btn-royal flex-1 min-h-[50px] px-5 py-3 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ClipboardList className="w-5 h-5 gd-svg-blink-glow" />
            <span>My Orders &amp; Live Tracking</span>
          </button>

          <button
            type="button"
            onClick={onBackToHome}
            className="gd-glow-btn-blue flex-1 min-h-[50px] px-5 py-3 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    </section>
  );
};
