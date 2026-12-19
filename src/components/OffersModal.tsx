import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Gift,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { PromotionalOffer } from '../types/design';
import { formatPromoDiscountBadge } from '../utils/promoOfferUtils';
import { SafeImage } from './SafeImage';

interface OffersModalProps {
  isOpen: boolean;
  onClose: () => void;
  offers: PromotionalOffer[];
  onBrowseDeals?: () => void;
  onUseOfferForOrder?: (offer: PromotionalOffer) => void;
}

export const OffersModal: React.FC<OffersModalProps> = ({
  isOpen,
  onClose,
  offers,
  onBrowseDeals,
  onUseOfferForOrder,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyCode = async (offer: PromotionalOffer) => {
    if (!offer.promoCode) return;
    try {
      await navigator.clipboard.writeText(offer.promoCode);
      setCopiedId(offer.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === offer.id ? null : prev)), 2000);
    } catch {
      // Clipboard may be restricted in sandbox
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="offers-modal-title"
      data-testid="promo-offers-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] bg-[#0B1222]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-[#F4F7FD] rounded-3xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-[#4975B9]/40 shadow-[0_24px_60px_rgba(11,18,34,0.45)]">
        {/* Dark Navy Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#0D1526] via-[#121B30] to-[#1B2846] text-white flex items-center justify-between gap-3 border-b border-white/15 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#3B82F6] text-white flex items-center justify-center shadow-[0_4px_14px_rgba(37,99,235,0.45)] shrink-0">
              <Gift className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="offers-modal-title"
                className="font-display font-extrabold text-base sm:text-lg text-white flex items-center gap-2 truncate"
              >
                <span>Promo &amp; Offers</span>
                {offers.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#41D181] text-[#000000] text-[10px] font-extrabold shrink-0">
                    {offers.length} Live
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-[#ACC0ED] truncate">
                Exclusive discounts &amp; promo codes synced live from Gurudev Studio
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="offers-modal-close-btn"
            onClick={onClose}
            aria-label="Close offers popup"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Offers Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {offers.length === 0 ? (
            <div
              data-testid="offers-modal-empty"
              className="bg-white rounded-2xl border border-[#ACC0ED] p-6 sm:p-8 text-center space-y-3"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#ACC0ED]/30 text-[#2563EB] flex items-center justify-center mx-auto">
                <Sparkles className="w-7 h-7" aria-hidden="true" />
              </div>
              <h3 className="font-display font-extrabold text-base sm:text-lg text-[#121B30]">
                No Active Promo Offers Right Now
              </h3>
              <p className="text-xs sm:text-sm text-[#000000]/70 max-w-md mx-auto leading-relaxed">
                Check back soon for new festival deals and promo codes, or browse our service catalog for built-in service discounts.
              </p>
              {onBrowseDeals && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBrowseDeals();
                  }}
                  className="gd-glow-btn-royal h-10 px-5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Tag className="w-4 h-4" aria-hidden="true" />
                  <span>Browse Discounted Services</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {offers.map((offer) => {
                const badgeText = formatPromoDiscountBadge(offer);
                const isCopied = copiedId === offer.id;

                return (
                  <article
                    key={offer.id}
                    data-testid={`promo-offer-card-${offer.id}`}
                    className="bg-white rounded-2xl border border-[#4975B9]/25 overflow-hidden shadow-[0_6px_20px_rgba(18,27,48,0.08)]"
                  >
                    {offer.bannerUrl && (
                      <div className="relative aspect-[16/7] w-full bg-slate-900 overflow-hidden border-b border-[#ACC0ED]/40">
                        <SafeImage
                          src={offer.bannerUrl}
                          alt={offer.title}
                          className="w-full h-full object-cover"
                          fallbackLabel={offer.title}
                        />
                        <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white text-xs font-extrabold shadow-md">
                          {badgeText}
                        </span>
                      </div>
                    )}

                    <div className="p-4 sm:p-5 space-y-3">
                      {!offer.bannerUrl && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-3 py-1 rounded-full bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] text-white text-xs font-extrabold shadow-xs">
                            {badgeText}
                          </span>
                          <span className="text-[11px] font-bold text-[#41D181] bg-[#121B30] px-2.5 py-0.5 rounded-full">
                            ACTIVE NOW
                          </span>
                        </div>
                      )}

                      <div className="space-y-1">
                        <h3 className="font-display font-extrabold text-base sm:text-lg text-[#121B30] leading-snug">
                          {offer.title}
                        </h3>
                        {offer.description && (
                          <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                            {offer.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                        {offer.promoCode ? (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#ACC0ED]/25 border border-dashed border-[#4975B9]">
                            <span className="text-[11px] font-semibold text-[#121B30]">
                              Code:
                            </span>
                            <span className="font-mono-tabular text-xs sm:text-sm font-extrabold text-[#121B30] tracking-wide">
                              {offer.promoCode}
                            </span>
                            <button
                              type="button"
                              data-testid={`copy-promo-${offer.id}`}
                              onClick={() => void handleCopyCode(offer)}
                              className="px-2 py-0.5 rounded-lg bg-[#121B30] hover:bg-[#2563EB] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3 text-[#41D181]" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-[#4975B9]">
                            Automatic Studio Offer
                          </span>
                        )}

                        {(offer.startDate || offer.expiryDate) && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <Calendar className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                            <span>
                              {offer.expiryDate
                                ? `Valid till ${offer.expiryDate}`
                                : `Starts ${offer.startDate}`}
                            </span>
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-[#ACC0ED]/50 flex flex-wrap items-center justify-end gap-2">
                        {onUseOfferForOrder && (
                          <button
                            type="button"
                            data-testid={`claim-offer-btn-${offer.id}`}
                            onClick={() => {
                              onClose();
                              onUseOfferForOrder(offer);
                            }}
                            className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(37,99,235,0.35)] cursor-pointer transition-all active:scale-95"
                          >
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {offer.promoCode ? 'Apply Code & Order' : 'Order With Offer'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-[#ACC0ED]/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {onBrowseDeals ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onBrowseDeals();
              }}
              className="text-xs font-extrabold text-[#2563EB] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View All Discounted Services →</span>
            </button>
          ) : (
            <span className="text-xs font-semibold text-slate-600">
              Gurudev Studio Exclusive Offers
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-[#121B30] hover:bg-[#1D2B4C] text-white text-xs font-bold cursor-pointer transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
