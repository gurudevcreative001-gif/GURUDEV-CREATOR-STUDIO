import React from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Instagram,
  Languages,
  MapPin,
  MessageCircle,
  Palette,
  Phone,
} from 'lucide-react';
import type { SiteSettings } from '../types/design';
import { buildWhatsAppUrl } from '../utils/orderUtils';
import { resolveAssetUrl } from '../utils/assetUrl';
import { ImageReveal } from './motion/ImageReveal';
import { KnockoutText } from './motion/KnockoutText';
import { SafeImage } from './SafeImage';

interface AboutUsSectionProps {
  settings: SiteSettings;
  serviceCount: number;
  onExploreServices: () => void;
  onPlaceOrder: () => void;
}

export const AboutUsSection: React.FC<AboutUsSectionProps> = ({
  settings,
  serviceCount,
  onExploreServices,
  onPlaceOrder,
}) => {
  const brand = settings.brandName || 'Gurudev Studio';
  const validAboutImageUrl = resolveAssetUrl(settings.sectionPhotos?.aboutImageUrl);
  const waUrl = buildWhatsAppUrl(
    settings.whatsappNumber || '916353894486',
    `Hello ${brand}, I would like to know more about your design and video editing services.`
  );

  return (
    <section
      aria-labelledby="about-us-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8"
    >
      <div className="gd-card rounded-3xl p-6 sm:p-10 space-y-6 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#4975B9]">
            About Our Studio
          </p>
          <KnockoutText
            as="h1"
            id="about-us-heading"
            className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight leading-[1.08]"
          >
            {brand} — Creative Design &amp; Video Studio
          </KnockoutText>
          <p className="text-sm sm:text-base text-[#000000]/75 leading-relaxed">
            {settings.websiteDescription}
          </p>
        </div>

        {validAboutImageUrl && (
          <div className="rounded-2xl overflow-hidden border border-[#ACC0ED] max-h-80 w-full bg-[#ACC0ED]/25 group">
            <ImageReveal variant="curtain" durationMs={900} className="w-full h-full max-h-80">
              <SafeImage
                src={validAboutImageUrl}
                alt={`${brand} Studio Showcase`}
                fallbackLabel={brand}
                className="w-full h-full max-h-80 object-cover"
              />
            </ImageReveal>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-2">
            <Palette className="w-8 h-8 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h2 className="font-display font-bold text-lg text-[#000000]">
              {serviceCount}+ Specialized Services
            </h2>
            <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
              Dedicated categories for Instagram, Facebook, YouTube, Video Editing, WhatsApp promos, Business Branding, Invitations, and Festive designs.
            </p>
          </div>

          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-2">
            <Languages className="w-8 h-8 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h2 className="font-display font-bold text-lg text-[#000000]">
              Gujarati · Hindi · English
            </h2>
            <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
              Culturally accurate typography and traditional layouts crafted cleanly in regional Gujarati, Hindi, and modern English fonts.
            </p>
          </div>

          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-2">
            <Clock className="w-8 h-8 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <h2 className="font-display font-bold text-lg text-[#000000]">
              Fast Delivery &amp; WhatsApp Support
            </h2>
            <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
              Direct WhatsApp coordination, transparent revisions, and print-ready or social-ready high-resolution files delivered on time.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
            <h2 className="font-display font-bold text-lg text-[#000000] flex items-center gap-2">
              <Award className="w-6 h-6 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
              Why Clients Choose {brand}
            </h2>
            <ul className="space-y-2 text-sm text-[#000000]/80">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#41D181] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>Custom artwork and video edits tailored to your photos, clips, logo, and event details</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#41D181] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>Affordable starting prices with clear deliverables and zero hidden charges</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#41D181] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>Instant order tracking and direct WhatsApp confirmation</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
            <h2 className="font-display font-bold text-lg text-[#000000]">
              Official Studio Contact
            </h2>
            <div className="space-y-2.5 text-sm text-[#000000]/80">
              <div className="flex items-start gap-2.5">
                <Phone className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                <span>{settings.contactPhone || settings.whatsappNumber}</span>
              </div>
              {settings.contactAddress && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                  <span>{settings.contactAddress}</span>
                </div>
              )}
              {settings.instagramUrl && (
                <div className="flex items-start gap-2.5">
                  <Instagram className="w-5 h-5 text-[#4975B9] mt-0.5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                  <a
                    href={settings.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#4975B9] hover:text-[#121B30] underline font-medium break-all transition-colors"
                  >
                    {settings.instagramUrl}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onPlaceOrder}
            className="gd-glow-btn-royal min-h-[46px] px-6 py-2.5 rounded-xl font-bold text-sm cursor-pointer"
          >
            Place Design Order
          </button>
          <button
            type="button"
            onClick={onExploreServices}
            className="gd-glow-btn-blue min-h-[46px] px-5 py-2.5 rounded-xl font-semibold text-sm cursor-pointer"
          >
            Explore All Services
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="gd-glow-btn-whatsapp min-h-[46px] px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center gap-2"
          >
            <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            WhatsApp Studio
          </a>
        </div>
      </div>
    </section>
  );
};
