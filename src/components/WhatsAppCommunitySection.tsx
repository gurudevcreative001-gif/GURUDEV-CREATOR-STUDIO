import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Headphones, Users } from 'lucide-react';
import type { SiteSettings } from '../types/design';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppSupportChatUrl,
  resolveWhatsAppCommunityUrl,
} from '../utils/whatsappConfig';
import { WhatsAppIcon } from './WhatsAppIcon';

interface WhatsAppCommunitySectionProps {
  settings: SiteSettings;
}

export const WhatsAppCommunitySection: React.FC<WhatsAppCommunitySectionProps> = ({
  settings,
}) => {
  const [supportExpanded, setSupportExpanded] = useState(false);
  const brandName = settings.brandName || 'Gurudev Studio';
  const communityUrl = resolveWhatsAppCommunityUrl(settings.whatsappCommunityUrl);

  return (
    <section
      aria-labelledby="whatsapp-community-heading"
      data-testid="whatsapp-community-section"
      className="max-w-6xl mx-auto px-4 sm:px-6"
    >
      <div className="rounded-2xl bg-white border border-[#41D181]/60 shadow-[0_6px_22px_rgba(18,27,48,0.09)] overflow-hidden">
        {/* Vibrant Green WhatsApp Community Banner + Direct Join CTA */}
        <div className="bg-gradient-to-r from-[#128A49] via-[#1CA85D] to-[#2BC26F] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-5 text-white">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white text-[#128A49] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(18,27,48,0.2)] gd-icon-blink-glow-green"
              aria-hidden="true"
            >
              <WhatsAppIcon animated className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>

            <div className="space-y-0.5 min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/20 text-[10px] font-extrabold uppercase tracking-wider text-white">
                <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Official WhatsApp Community</span>
              </span>
              <h2
                id="whatsapp-community-heading"
                className="font-display font-extrabold text-base sm:text-xl text-white leading-snug text-balance drop-shadow-2xs"
              >
                Join WhatsApp Community
              </h2>
              <p className="text-xs sm:text-sm font-medium text-white/90">
                Get festival templates, new studio offers &amp; instant design updates first.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <a
              href={communityUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="whatsapp-community-group-link"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-white hover:bg-[#121B30] text-[#000000] hover:text-white border-2 border-white shadow-[0_4px_16px_rgba(18,27,48,0.2)] font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
            >
              <WhatsAppIcon className="w-4 h-4 text-[#128A49]" />
              <span>Join Community</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => setSupportExpanded((prev) => !prev)}
              aria-expanded={supportExpanded}
              aria-controls="whatsapp-community-dropdown"
              data-testid="whatsapp-community-join-btn"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#121B30]/25 hover:bg-[#121B30]/40 border border-white/40 text-white font-display font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Support Desk</span>
              {supportExpanded ? (
                <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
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
            <div className="p-5 sm:p-6 bg-white space-y-3">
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
