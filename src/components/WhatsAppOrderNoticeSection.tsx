import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import type { SiteSettings } from '../types/design';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppMediaSubmissionUrl,
} from '../utils/whatsappConfig';
import { resolveAssetUrl } from '../utils/assetUrl';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './WhatsAppIcon';

interface WhatsAppOrderNoticeSectionProps {
  settings: SiteSettings;
}

export const WhatsAppOrderNoticeSection: React.FC<WhatsAppOrderNoticeSectionProps> = ({
  settings,
}) => {
  const [showNumbers, setShowNumbers] = useState(false);
  const brandName = settings.brandName || 'Gurudev Studio';
  const validWhatsappBannerUrl = resolveAssetUrl(settings.sectionPhotos?.whatsappBannerUrl);

  return (
    <section
      aria-labelledby="important-order-instructions-heading"
      data-testid="whatsapp-order-notice-section"
      className="max-w-6xl mx-auto px-4 sm:px-6"
    >
      <div className="rounded-2xl bg-white border border-[#ACC0ED] shadow-[0_4px_18px_rgba(18,27,48,0.07)] p-4 sm:p-5 space-y-4">
        {validWhatsappBannerUrl && (
          <div className="rounded-2xl overflow-hidden border border-[#ACC0ED] max-h-52 w-full">
            <SafeImage
              src={validWhatsappBannerUrl}
              alt="WhatsApp Order Media Submission Guide"
              fallbackLabel={brandName}
              className="w-full h-full max-h-52 object-cover"
            />
          </div>
        )}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#41D181] text-[#000000] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(65,209,129,0.28)] gd-icon-blink-glow-green"
              aria-hidden="true"
            >
              <WhatsAppIcon animated className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            <div className="space-y-1 min-w-0">
              <h2
                id="important-order-instructions-heading"
                className="font-display font-extrabold text-base sm:text-xl text-[#000000] leading-snug tracking-tight"
              >
                📢 IMPORTANT ORDER INSTRUCTIONS
              </h2>
              <div className="space-y-0.5 text-xs sm:text-sm text-[#000000]/75 font-medium leading-relaxed">
                <p>તમારા ઓર્ડર માટે જરૂરી ફોટા અને વિડિયો WhatsApp દ્વારા મોકલવાના રહેશે.</p>
                <p className="text-[#4975B9] font-semibold">
                  તમારો ઓર્ડર Confirm થયા પછી તમારા ફોટા અને વિડિયો નીચે આપેલા WhatsApp નંબર પર મોકલો.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="home-send-media-whatsapp-btn"
            aria-expanded={showNumbers}
            aria-controls="home-whatsapp-number-options"
            onClick={() => setShowNumbers((prev) => !prev)}
            className="gd-glow-btn-whatsapp w-full lg:w-auto min-h-[44px] px-5 py-2.5 rounded-xl font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#41D181]"
          >
            <span>📸 SEND PHOTO &amp; VIDEO ON WHATSAPP</span>
            {showNumbers ? (
              <ChevronUp className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Selectable 3 WhatsApp Numbers Panel */}
        {showNumbers && (
          <div
            id="home-whatsapp-number-options"
            data-testid="home-whatsapp-number-options"
            className="border-t border-[#ACC0ED] pt-4 space-y-3"
          >
            <p className="text-xs sm:text-sm font-bold text-[#000000]">
              ફોટા અને વિડિયો મોકલવા માટે નીચેમાંથી કોઈપણ WhatsApp નંબર પસંદ કરો:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {WHATSAPP_SUPPORT_NUMBERS.map((contact, idx) => (
                <a
                  key={contact.id}
                  href={buildWhatsAppMediaSubmissionUrl(contact.digits, { brandName })}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid={`notice-send-link-${idx + 1}`}
                  className="min-h-[56px] px-4 py-3 rounded-2xl bg-[#ACC0ED]/25 hover:border-[#4975B9] border border-[#ACC0ED] flex items-center justify-between gap-3 group transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4975B9]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-11 h-11 rounded-xl bg-[#41D181] text-[#000000] flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green"
                      aria-hidden="true"
                    >
                      <WhatsAppIcon animated className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-display tabular-nums font-bold text-sm text-[#000000] group-hover:text-[#4975B9] transition-colors truncate">
                        {idx + 1}. {contact.displayNumber}
                      </p>
                      <p className="text-[11px] text-[#000000]/65 font-medium truncate">
                        Open WhatsApp Chat
                      </p>
                    </div>
                  </div>

                  <ExternalLink
                    className="w-5 h-5 text-[#4975B9]/70 group-hover:text-[#4975B9] shrink-0 transition-colors"
                    aria-hidden="true"
                  />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
