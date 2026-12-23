import React, { useEffect, useState } from 'react';
import { ExternalLink, Users, X } from 'lucide-react';
import type { SiteSettings } from '../types/design';
import {
  WHATSAPP_SUPPORT_NUMBERS,
  buildWhatsAppSupportChatUrl,
  resolveWhatsAppCommunityUrl,
} from '../utils/whatsappConfig';
import { HomeIconSlot } from './HomeIconSlot';
import { WhatsAppIcon } from './WhatsAppIcon';

interface FloatingWhatsAppWidgetProps {
  settings: SiteSettings;
  hasBottomNav?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export const FloatingWhatsAppWidget: React.FC<FloatingWhatsAppWidgetProps> = ({
  settings,
  hasBottomNav = true,
  open: controlledOpen,
  onOpenChange,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(open) : next;
    if (controlledOpen === undefined) {
      setInternalOpen(resolved);
    }
    onOpenChange?.(resolved);
  };
  const brandName = settings.brandName || 'Gurudev Studio';
  const communityUrl = resolveWhatsAppCommunityUrl(settings.whatsappCommunityUrl);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const positionClass = hasBottomNav
    ? 'bottom-[86px] right-3 md:bottom-6 md:right-6'
    : 'bottom-5 right-4 sm:bottom-6 sm:right-6';

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-[#121B30]/55 backdrop-blur-xs"
        />
      )}

      <div
        className={`fixed ${positionClass} z-[35] flex flex-col items-end`}
        data-testid="floating-whatsapp-container"
      >
        {open && (
          <div
            role="dialog"
            aria-modal="false"
            aria-label="WhatsApp Support Options"
            data-testid="floating-whatsapp-panel"
            className="mb-3 w-[calc(100vw-2rem)] max-w-[330px] rounded-3xl bg-white border border-[#ACC0ED] shadow-2xl overflow-hidden"
          >
            {/* Dark Navy Header */}
            <div className="px-4 py-3.5 bg-[#121B30] border-b border-[#4975B9]/40 flex items-center justify-between gap-3 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green"
                  aria-hidden="true"
                >
                  <WhatsAppIcon animated className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-white truncate">
                    WhatsApp Support
                  </p>
                  <p className="text-[11px] text-[#ACC0ED] truncate">
                    Choose a number or join community
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close WhatsApp support options"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* 3 Support Numbers */}
            <div className="p-3.5 space-y-2.5 bg-white">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9] px-1">
                WhatsApp Support Numbers
              </p>

              <div className="space-y-2">
                {WHATSAPP_SUPPORT_NUMBERS.map((contact, idx) => (
                  <a
                    key={contact.id}
                    href={buildWhatsAppSupportChatUrl(contact.digits, brandName)}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`floating-support-link-${idx + 1}`}
                    onClick={() => setOpen(false)}
                    className="min-h-[46px] px-3.5 py-2.5 rounded-2xl bg-[#ACC0ED]/25 hover:border-[#4975B9] border border-[#ACC0ED] flex items-center justify-between gap-3 group transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green"
                        aria-hidden="true"
                      >
                        <WhatsAppIcon animated className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-display tabular-nums font-bold text-sm text-[#000000] group-hover:text-[#4975B9] transition-colors truncate">
                          {contact.displayNumber}
                        </p>
                        <p className="text-[11px] text-[#000000]/65 truncate">{contact.roleLabel}</p>
                      </div>
                    </div>
                    <ExternalLink
                      className="w-5 h-5 text-[#4975B9]/70 group-hover:text-[#4975B9] shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>

              {/* Community Group Join Button */}
              <div className="pt-1 border-t border-[#ACC0ED]">
                <a
                  href={communityUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="floating-community-join-btn"
                  onClick={() => setOpen(false)}
                  className="gd-locked-whatsapp-community-btn mt-2 w-full min-h-[44px] px-4 py-2.5 rounded-2xl font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Users className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Join Community Group</span>
                  <ExternalLink className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Official WhatsApp Green (#25D366) Circular Floating Button */}
        <button
          type="button"
          data-testid="floating-whatsapp-btn"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? 'Close WhatsApp Support Options' : 'Open WhatsApp Support Options'}
          className="gd-glow-btn-whatsapp gd-icon-blink-glow-green w-14 h-14 sm:w-[64px] sm:h-[64px] rounded-full border-2 border-white flex items-center justify-center active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#25D366]"
        >
          {open ? (
            <X className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
          ) : (
            <HomeIconSlot
              slotId="home-whatsapp-floating"
              basePx={30}
              defaultClassName="w-7 h-7 sm:w-8 sm:h-8"
              renderDefault={({ className, style }) => (
                <span className="inline-flex items-center justify-center" style={style}>
                  <WhatsAppIcon animated className={className} />
                </span>
              )}
            />
          )}
        </button>
      </div>
    </>
  );
};
