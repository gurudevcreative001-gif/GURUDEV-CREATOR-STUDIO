import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Headphones } from 'lucide-react';
import type { SiteSettings } from '../types/design';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppSupportChatUrl,
  resolveWhatsAppCommunityEnabled,
  resolveWhatsAppCommunityMarqueeText,
  resolveWhatsAppCommunityUrl,
} from '../utils/whatsappConfig';
import { HomeIconSlot } from './HomeIconSlot';
import { WhatsAppIcon } from './WhatsAppIcon';

interface WhatsAppCommunitySectionProps {
  settings: SiteSettings;
}

export const WhatsAppCommunitySection: React.FC<WhatsAppCommunitySectionProps> = ({
  settings,
}) => {
  const [supportExpanded, setSupportExpanded] = useState(false);

  const isEnabled = resolveWhatsAppCommunityEnabled(settings.whatsappCommunityEnabled);
  if (!isEnabled) {
    return null;
  }

  const brandName = settings.brandName || 'Gurudev Studio';
  const communityUrl = resolveWhatsAppCommunityUrl(settings.whatsappCommunityUrl);
  const marqueeText = resolveWhatsAppCommunityMarqueeText(
    settings.whatsappCommunityMarqueeText
  );

  return (
    <section
      aria-labelledby="whatsapp-community-heading"
      data-testid="whatsapp-community-section"
      className="max-w-6xl mx-auto px-4 sm:px-6"
    >
      <div className="rounded-2xl overflow-hidden border border-[#25D366]/80 shadow-[0_10px_28px_rgba(7,12,24,0.28)] bg-[#080D1A]">
        {/* 1. Top Official WhatsApp Green Header Bar */}
        <div className="gd-locked-whatsapp-community-bg px-3.5 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-2 text-white border-b border-white/20">
          <div className="flex-1 min-w-0 flex items-center justify-center sm:justify-start">
            <h2
              id="whatsapp-community-heading"
              data-testid="whatsapp-community-header-title"
              className="font-display font-extrabold text-xs sm:text-base tracking-wide text-white text-center sm:text-left truncate drop-shadow-2xs"
            >
              🔥 Join WhatsApp Community Group
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setSupportExpanded((prev) => !prev)}
            aria-expanded={supportExpanded}
            aria-controls="whatsapp-community-dropdown"
            data-testid="whatsapp-community-join-btn"
            className="shrink-0 px-2.5 py-1 rounded-full bg-black/20 hover:bg-black/35 border border-white/30 text-white font-display font-bold text-[10px] sm:text-xs inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden xs:inline sm:inline">Support</span>
            {supportExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* 2. Dark Navy / Black Animated Ticker Row: [Green Circle WA Logo] [Scrolling Marquee] [Fixed JOIN Button] */}
        <div
          data-testid="whatsapp-community-banner-body"
          className="bg-gradient-to-r from-[#050811] via-[#0E172A] to-[#060913] px-3 py-3 sm:px-5 sm:py-4 flex items-center justify-between gap-2.5 sm:gap-4"
        >
          {/* 3. Left: Large Official WhatsApp Logo in Green Circle */}
          <div
            data-testid="whatsapp-community-logo-circle"
            className="gd-locked-whatsapp-community-circle w-11 h-11 sm:w-14 sm:h-14 rounded-full text-white flex items-center justify-center shrink-0 border-2 gd-icon-blink-glow-green"
            aria-hidden="true"
          >
            <HomeIconSlot
              slotId="home-whatsapp-floating"
              basePx={26}
              defaultClassName="w-6 h-6 sm:w-7 sm:h-7 text-white"
              renderDefault={({ className, style }) => (
                <span className="inline-flex items-center justify-center" style={style}>
                  <WhatsAppIcon animated className={className} />
                </span>
              )}
            />
          </div>

          {/* 4. Middle: Continuous Right-to-Left Scrolling Marquee Text */}
          <div
            data-testid="whatsapp-community-marquee-viewport"
            className="flex-1 min-w-0 gd-wa-marquee-viewport py-1"
            aria-label={marqueeText}
          >
            <div
              data-testid="whatsapp-community-marquee-track"
              className="gd-wa-marquee-track"
            >
              <span
                data-testid="whatsapp-community-marquee-text"
                className="inline-block whitespace-nowrap pr-10 sm:pr-14 font-display font-bold text-xs sm:text-base tracking-wide text-white"
              >
                {marqueeText}
              </span>
              <span
                aria-hidden="true"
                className="inline-block whitespace-nowrap pr-10 sm:pr-14 font-display font-bold text-xs sm:text-base tracking-wide text-white"
              >
                {marqueeText}
              </span>
            </div>
          </div>

          {/* 5. Right: Fixed Official WhatsApp Green JOIN Button */}
          <a
            href={communityUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="whatsapp-community-group-link"
            aria-label="Join WhatsApp Community Group"
            className="gd-locked-whatsapp-community-btn shrink-0 min-h-[40px] sm:min-h-[44px] px-4 sm:px-6 py-2 rounded-full active:scale-95 font-display font-extrabold text-xs sm:text-sm tracking-wider uppercase inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[#25D366]"
          >
            <span>JOIN</span>
            <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
          </a>
        </div>

        {/* Smooth Expandable Support Contact Numbers Accordion */}
        <div
          id="whatsapp-community-dropdown"
          data-testid="whatsapp-community-dropdown"
          aria-hidden={!supportExpanded}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
            supportExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
          }`}
        >
          <div className={`overflow-hidden ${supportExpanded ? 'visible' : 'invisible'}`}>
            <div className="p-4 sm:p-5 bg-white border-t border-[#41D181]/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs sm:text-sm font-extrabold tracking-wide text-[#000000]">
                  WhatsApp Support Contact Numbers
                </h3>
                <span className="text-xs text-[#000000]/65 font-medium">
                  Tap any number to open WhatsApp chat
                </span>
              </div>

              <div
                data-testid="whatsapp-support-numbers-grid"
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                {WHATSAPP_SUPPORT_NUMBERS.map((contact, idx) => (
                  <a
                    key={contact.id}
                    href={buildWhatsAppSupportChatUrl(contact.digits, brandName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    tabIndex={supportExpanded ? 0 : -1}
                    data-testid={`community-support-link-${idx + 1}`}
                    className="min-h-[54px] px-4 py-3 rounded-2xl bg-white hover:border-[#4975B9] border border-[#ACC0ED] shadow-xs flex items-center justify-between gap-3 group transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4975B9]"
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
                          {contact.displayNumber}
                        </p>
                        <p className="text-[11px] text-[#000000]/65 truncate">
                          {contact.roleLabel}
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
          </div>
        </div>
      </div>
    </section>
  );
};
