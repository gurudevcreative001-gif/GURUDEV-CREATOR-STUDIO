import React from 'react';
import { Instagram, Mail, MapPin, MessageCircle, Phone, QrCode } from 'lucide-react';
import type { SiteSettings } from '../types/design';
import { buildWhatsAppUrl } from '../utils/orderUtils';
import { resolveAssetUrl } from '../utils/assetUrl';

interface ContactSectionProps {
  settings: SiteSettings;
  onPlaceOrder: () => void;
}

export const ContactSection: React.FC<ContactSectionProps> = ({ settings, onPlaceOrder }) => {
  const brandName = settings.brandName || 'Gurudev Studio';
  const directWaUrl = buildWhatsAppUrl(
    settings.whatsappNumber || '916353894486',
    `Hello ${brandName}, I would like to inquire about a custom design or video editing order.`
  );
  const resolvedPaymentQrUrl = resolveAssetUrl(settings.paymentQrUrl);

  return (
    <section aria-labelledby="contact-heading" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
      <div className="space-y-1.5">
        <h2
          id="contact-heading"
          className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]"
        >
          Contact &amp; Payment Details
        </h2>
        <p className="text-sm sm:text-base text-[#000000]/75">
          {settings.websiteDescription}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="gd-card rounded-3xl p-6 space-y-5 bg-white border border-[#ACC0ED]">
          <h3 className="font-display font-bold text-xl text-[#000000]">
            Reach {brandName}
          </h3>

          <div className="space-y-3.5 text-sm text-[#000000]/80">
            <div className="flex items-start gap-3">
              <Phone className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
              <span>{settings.contactPhone || settings.whatsappNumber}</span>
            </div>
            {settings.contactEmail && (
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>{settings.contactEmail}</span>
              </div>
            )}
            {settings.contactAddress && (
              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>{settings.contactAddress}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href={directWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="gd-glow-btn-whatsapp min-h-[46px] px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
              Chat on WhatsApp
            </a>

            {settings.instagramUrl && (
              <a
                href={settings.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="gd-glow-btn-blue min-h-[46px] px-5 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2"
              >
                <Instagram className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
                Instagram Profile
              </a>
            )}
          </div>
        </div>

        <div className="gd-card rounded-3xl p-6 flex flex-col justify-between gap-5 bg-white border border-[#ACC0ED]">
          <div className="space-y-2">
            <h3 className="font-display font-bold text-xl text-[#000000] flex items-center gap-2">
              <QrCode className="w-6 h-6 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
              UPI &amp; Digital Payment
            </h3>
            <p className="text-sm text-[#000000]/75">
              After submitting your order, send advance payment via UPI and share the screenshot on WhatsApp.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 bg-[#ACC0ED]/25 border border-[#ACC0ED] rounded-2xl p-4">
            {resolvedPaymentQrUrl ? (
              <img
                src={resolvedPaymentQrUrl}
                alt="Payment QR Code"
                referrerPolicy="no-referrer"
                className="w-28 h-28 rounded-xl bg-white p-1.5 border border-[#ACC0ED] shadow-xs object-contain shrink-0"
              />
            ) : (
              <div className="w-28 h-28 rounded-xl bg-white border border-[#ACC0ED] shadow-xs flex flex-col items-center justify-center text-center p-2 shrink-0">
                <QrCode className="w-10 h-10 text-[#4975B9] mb-1 gd-svg-blink-glow" aria-hidden="true" />
                <span className="text-[11px] text-[#000000]/65">QR Configured in Admin</span>
              </div>
            )}

            <div className="space-y-2 text-center sm:text-left">
              <div>
                <p className="text-xs text-[#000000]/65 font-medium">Official UPI ID</p>
                <p className="font-mono-tabular text-base font-extrabold text-[#000000]">
                  {settings.upiId || 'gurudevdesigns@upi'}
                </p>
              </div>
              <button
                type="button"
                onClick={onPlaceOrder}
                className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Start Design Order
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
