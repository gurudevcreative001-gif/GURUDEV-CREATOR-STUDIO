import React from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  FileText,
  MessageCircle,
  QrCode,
  RefreshCw,
  Shield,
  Truck,
} from 'lucide-react';
import type { SiteSettings } from '../types/design';
import { buildWhatsAppUrl } from '../utils/orderUtils';
import { resolveAssetUrlWithFallback } from '../utils/assetUrl';
import { SafeImage } from './SafeImage';

interface InfoPageProps {
  page: 'payment-info' | 'terms' | 'privacy' | 'refund' | 'shipping';
  settings: SiteSettings;
  onCreateOrder: () => void;
}

export const InfoAndPolicyPages: React.FC<InfoPageProps> = ({
  page,
  settings,
  onCreateOrder,
}) => {
  const brand = settings.brandName || 'Gurudev Studio';
  const waUrl = buildWhatsAppUrl(
    settings.whatsappNumber || '916353894486',
    `Hello ${brand}, I have a question regarding your policies or payments.`
  );

  const resolvedQrUrl = resolveAssetUrlWithFallback(
    settings.paymentQrUrl,
    '/assets/aistudio/GURUDEV_CREATOR_STUDIO_qr_code_b55caa3a.png'
  );

  if (page === 'payment-info') {
    return (
      <section aria-labelledby="payment-info-heading" className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="gd-card rounded-3xl p-6 sm:p-8 space-y-6 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="space-y-1.5">
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#4975B9]">
              Accepted Payment Methods
            </p>
            <h1 id="payment-info-heading" className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
              Payment Information
            </h1>
            <p className="text-sm text-[#000000]/75">
              {brand} supports instant online payment via Razorpay, manual UPI/QR verification
              {settings.codEnabled !== false ? ', and Cash on Delivery (COD) across all services' : ''}.
            </p>
          </div>

          <div
            className={`grid grid-cols-1 ${
              settings.codEnabled !== false ? 'md:grid-cols-3' : 'md:grid-cols-2'
            } gap-5`}
          >
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-[#4975B9]">
                <CreditCard className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
                <h2 className="font-display font-bold text-lg text-[#000000]">
                  1. Instant Razorpay Checkout
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                Pay securely with UPI apps, Debit/Credit Cards, NetBanking, or Wallets. Payments are verified automatically in real time and your order immediately moves to <strong className="text-[#000000]">Payment Verified</strong>.
              </p>
            </div>

            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-[#4975B9]">
                <QrCode className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
                <h2 className="font-display font-bold text-lg text-[#000000]">
                  2. Scan &amp; Pay QR / UPI ID
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                Scan our studio QR code or transfer to{' '}
                <span className="font-mono-tabular text-[#000000] font-bold">
                  {settings.upiId || 'gurudevdesigns@upi'}
                </span>
                . Enter your 12-digit UTR/Reference number on checkout; our studio verifies manual UPI transfers within minutes.
              </p>
              <div className="pt-1 flex justify-center sm:justify-start">
                <div className="w-32 h-32 rounded-xl bg-white p-1.5 border border-[#ACC0ED] shadow-xs overflow-hidden">
                  <SafeImage
                    src={resolvedQrUrl}
                    fallbackSrc="/assets/aistudio/GURUDEV_CREATOR_STUDIO_qr_code_b55caa3a.png"
                    alt="Official Studio Payment QR"
                    fallbackLabel="Studio QR"
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
              </div>
            </div>

            {settings.codEnabled !== false && (
              <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
                <div className="flex items-center gap-2.5 text-[#4975B9]">
                  <Banknote className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
                  <h2 className="font-display font-bold text-lg text-[#000000]">
                    3. Cash on Delivery (COD)
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                  Available across all categories and services without advance online payment. Orders are saved immediately as <strong className="text-[#000000]">Confirmed</strong> with <strong className="text-[#000000]">Payment Status: Pending</strong> until paid on delivery.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onCreateOrder}
              className="gd-glow-btn-royal min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold cursor-pointer"
            >
              Create Design Order
            </button>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="gd-glow-btn-whatsapp min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
            >
              <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
              WhatsApp Payment Help
            </a>
          </div>
        </div>
      </section>
    );
  }

  if (page === 'terms') {
    return (
      <section aria-labelledby="terms-heading" className="max-w-4xl mx-auto px-4 sm:px-6">
        <div className="gd-card rounded-3xl p-6 sm:p-8 space-y-5 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="flex items-center gap-2.5">
            <FileText className="w-7 h-7 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h1 id="terms-heading" className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
              Terms &amp; Conditions
            </h1>
          </div>
          <div className="space-y-4 text-sm text-[#000000]/75 leading-relaxed">
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">1. Custom Design Scope &amp; Briefing</h2>
              <p className="text-[#000000]/75">
                All designs are created custom to the text, language (Gujarati, Hindi, or English), dimensions, and reference photos you provide during checkout. Please verify spelling and dates carefully before final approval.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">2. Revisions &amp; Turnaround</h2>
              <p className="text-[#000000]/75">
                Each service includes up to 2 complimentary text or color adjustments on the submitted concept. Standard turnaround ranges from same-day delivery to 24–48 hours depending on design complexity.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">3. Digital File Delivery</h2>
              <p className="text-[#000000]/75">
                Final high-resolution files (PNG, JPG, MP4 video, and print-ready PDF where specified) are delivered cleanly via WhatsApp or direct download link once payment is verified and the project is completed.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (page === 'privacy') {
    return (
      <section aria-labelledby="privacy-heading" className="max-w-4xl mx-auto px-4 sm:px-6">
        <div className="gd-card rounded-3xl p-6 sm:p-8 space-y-5 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-7 h-7 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h1 id="privacy-heading" className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
              Privacy Policy
            </h1>
          </div>
          <div className="space-y-4 text-sm text-[#000000]/75 leading-relaxed">
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">1. Data We Collect</h2>
              <p className="text-[#000000]/75">
                We collect only the information needed to craft and deliver your custom graphic design or video: your name, WhatsApp mobile number, design instructions, and any photos or brand logos you choose to share.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">2. Private Order Protection</h2>
              <p className="text-[#000000]/75">
                Shared reference photos, personal portraits (including Shraddhanjali &amp; invitation photos), brand logos, payment screenshots, and mobile numbers are strictly restricted to our studio team and are never exposed on the public My Orders lookup page.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">3. Zero Third-Party Selling</h2>
              <p className="text-[#000000]/75">
                {brand} never sells, rents, or shares customer contact details or private media with third parties.
              </p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (page === 'shipping') {
    return (
      <section aria-labelledby="shipping-heading" className="max-w-4xl mx-auto px-4 sm:px-6">
        <div className="gd-card rounded-3xl p-6 sm:p-8 space-y-5 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
          <div className="flex items-center gap-2.5">
            <Truck className="w-7 h-7 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h1 id="shipping-heading" className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
              Shipping / Delivery Policy
            </h1>
          </div>
          <div className="space-y-4 text-sm text-[#000000]/75 leading-relaxed">
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">1. Digital Artwork &amp; Video Delivery</h2>
              <p className="text-[#000000]/75">
                All services offered by {brand} are custom digital graphic designs and edited videos. No physical courier shipping is required, so there are zero shipping fees.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">2. Estimated Delivery Timelines</h2>
              <p className="text-[#000000]/75">
                Standard posters, social media creatives, and thumbnails are delivered within 6–24 hours after payment verification and media submission. Wedding invitations, reels, and multi-scene video edits typically complete within 24–48 hours.
              </p>
            </div>
            <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
              <h2 className="font-bold text-[#000000]">3. Delivery Format &amp; Live Tracking</h2>
              <p className="text-[#000000]/75">
                Completed high-resolution files (PNG, JPG, MP4, or print-ready PDF) are sent directly to your WhatsApp number (+91 63538 94486 support desk) and you can monitor real-time order progress anytime on the Live Order Tracking page.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onCreateOrder}
                className="gd-glow-btn-royal min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold cursor-pointer"
              >
                Create Design Order
              </button>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="gd-glow-btn-whatsapp min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
              >
                <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
                Delivery Support on WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="refund-heading" className="max-w-4xl mx-auto px-4 sm:px-6">
      <div className="gd-card rounded-3xl p-6 sm:p-8 space-y-5 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="flex items-center gap-2.5">
          <RefreshCw className="w-7 h-7 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
          <h1 id="refund-heading" className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
            Refund &amp; Cancellation Policy
          </h1>
        </div>
        <div className="space-y-4 text-sm text-[#000000]/75 leading-relaxed">
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
            <h2 className="font-bold text-[#000000] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#41D181] gd-svg-blink-glow" aria-hidden="true" />
              Before Designing Starts
            </h2>
            <p className="text-[#000000]/75">
              If you request cancellation on WhatsApp before a designer or editor has begun working on your order (status: Order Received or Payment Verified), you are eligible for a 100% refund to your original payment method within 3–5 business days.
            </p>
          </div>
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
            <h2 className="font-bold text-[#000000]">After Designing Starts / Completed Artwork</h2>
            <p className="text-[#000000]/75">
              Because every graphic design and video edit is bespoke creative work, orders already in <strong className="text-[#000000]">Designing Started</strong> or <strong className="text-[#000000]">Design Completed</strong> status are non-refundable, though we gladly complete your included revisions to ensure you love the final result.
            </p>
          </div>
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-1.5">
            <h2 className="font-bold text-[#000000]">Duplicate Charges</h2>
            <p className="text-[#000000]/75">
              Any accidental duplicate Razorpay or UPI payment is refunded in full immediately after verification. Contact us on WhatsApp with both Order IDs.
            </p>
          </div>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="gd-glow-btn-whatsapp min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
          >
            <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            Contact Support on WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
};
