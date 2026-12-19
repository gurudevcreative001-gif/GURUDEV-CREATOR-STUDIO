import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import type { AppView, CatalogBrowseMode, SiteSettings } from '../types/design';
import {
  FOOTER_BRAND_COPY,
  FOOTER_IMPORTANT_LINKS,
  FOOTER_POLICY_LINKS,
  FOOTER_SHOP_LINKS,
  FOOTER_SOCIAL_LINKS,
  createInitialFooterAccordionState,
  toggleFooterAccordionSection,
  type FooterNavLinkItem,
  type FooterSectionId,
} from '../utils/footerConfig';
import { shouldShowAdminDrawerItem } from '../utils/menuConfig';
import { WhatsAppIcon } from './WhatsAppIcon';
import { SafeImage } from './SafeImage';

interface FooterProps {
  settings: SiteSettings;
  onNavigate: (
    view: AppView,
    options?: {
      catalogMode?: CatalogBrowseMode;
      scrollToCategories?: boolean;
    }
  ) => void;
}

const InstagramOfficialIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

const YouTubeOfficialIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
  </svg>
);

function renderSocialIcon(id: 'instagram' | 'youtube' | 'whatsapp', sizeClass = 'w-5 h-5') {
  if (id === 'instagram') return <InstagramOfficialIcon className={`${sizeClass} gd-svg-blink-glow`} />;
  if (id === 'youtube') return <YouTubeOfficialIcon className={`${sizeClass} gd-svg-blink-glow`} />;
  return <WhatsAppIcon animated className={sizeClass} />;
}

function getSocialButtonStyle(id: 'instagram' | 'youtube' | 'whatsapp'): string {
  if (id === 'whatsapp') {
    return 'bg-[#41D181]/20 border border-[#41D181]/60 text-[#41D181] hover:text-[#000000] hover:bg-[#41D181] hover:border-[#41D181] shadow-xs active:scale-95';
  }
  return 'bg-white/10 border border-white/20 text-white hover:text-white hover:bg-[#4975B9] hover:border-[#ACC0ED] hover:shadow-[0_4px_14px_rgba(73,117,185,0.35)] active:scale-95';
}

export const Footer: React.FC<FooterProps> = ({ settings, onNavigate }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [openSections, setOpenSections] = useState<Record<FooterSectionId, boolean>>(
    createInitialFooterAccordionState
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  const isVerifiedOwner = shouldShowAdminDrawerItem(
    firebaseUser?.email,
    firebaseUser?.emailVerified,
    firebaseUser?.uid ?? null
  );

  const brandName = settings.brandName?.trim() || FOOTER_BRAND_COPY.name;
  const brandDescription =
    settings.websiteDescription?.trim() || FOOTER_BRAND_COPY.description;
  const copyrightText =
    brandName === FOOTER_BRAND_COPY.name
      ? FOOTER_BRAND_COPY.copyright
      : `© ${new Date().getFullYear()} ${brandName}. All Rights Reserved.`;
  const waDigits = (settings.whatsappNumber || '').replace(/\D/g, '');
  const liveSocialLinks = FOOTER_SOCIAL_LINKS.map((social) => {
    if (social.id === 'instagram' && settings.instagramUrl?.trim()) {
      return { ...social, url: settings.instagramUrl.trim() };
    }
    if (social.id === 'whatsapp' && waDigits.length >= 8) {
      return {
        ...social,
        url: `https://wa.me/${waDigits}`,
        handle: settings.whatsappNumber?.trim() || social.handle,
      };
    }
    return social;
  });

  const handleToggleSection = (sectionId: FooterSectionId) => {
    setOpenSections((prev) => toggleFooterAccordionSection(prev, sectionId));
  };

  const handleNavClick = (item: FooterNavLinkItem) => {
    onNavigate(item.view, {
      catalogMode: item.catalogMode,
      scrollToCategories: item.scrollToCategories,
    });
  };

  const renderLinkList = (links: ReadonlyArray<FooterNavLinkItem>) => (
    <ul className="space-y-2">
      {links.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            data-testid={`footer-link-${item.id}`}
            onClick={() => handleNavClick(item)}
            className="group inline-flex items-center gap-1.5 text-sm text-[#ACC0ED] hover:text-white transition-colors duration-150 cursor-pointer text-left py-1 focus-visible:outline-2 focus-visible:outline-[#ACC0ED] rounded"
          >
            <ArrowRight
              className="w-4 h-4 text-[#41D181] opacity-90 shrink-0"
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  const renderSectionColumn = (
    sectionId: FooterSectionId,
    title: string,
    content: React.ReactNode
  ) => {
    const isOpen = openSections[sectionId];
    return (
      <div className="border-b border-white/10 md:border-b-0 pb-3 md:pb-0">
        {/* Mobile Collapsible Header */}
        <button
          type="button"
          onClick={() => handleToggleSection(sectionId)}
          aria-expanded={isOpen}
          data-testid={`footer-accordion-${sectionId}`}
          className="w-full md:hidden min-h-[44px] flex items-center justify-between py-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ACC0ED] rounded"
        >
          <span className="font-display text-xs font-extrabold uppercase tracking-[0.14em] text-white">
            {title}
          </span>
          {isOpen ? (
            <ChevronUp className="w-5 h-5 text-[#ACC0ED]" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#ACC0ED]" aria-hidden="true" />
          )}
        </button>

        {/* Desktop Static Heading */}
        <h2 className="hidden md:block font-display text-xs font-extrabold uppercase tracking-[0.14em] text-white mb-3.5 pb-2 border-b border-white/10">
          {title}
        </h2>

        {/* Section Body: collapsible on mobile, always visible on md+ */}
        <div
          className={`${
            isOpen ? 'block pt-1.5 pb-1' : 'hidden'
          } md:block md:pt-0 md:pb-0`}
        >
          {content}
        </div>
      </div>
    );
  };

  return (
    <footer
      data-testid="site-footer"
      className="bg-[#121B30] text-white border-t border-[#4975B9]/40 pt-9 pb-32 sm:pt-11 sm:pb-28"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Main Multi-Column Storefront Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.45fr_1fr_1fr_1.15fr_1.25fr] gap-6 lg:gap-8">
          {/* 1. Brand Column */}
          <div className="space-y-3.5 pb-3 md:pb-0 border-b border-white/10 md:border-b-0">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-3 text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#ACC0ED] rounded-xl"
            >
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-white border border-white/20 p-0.5 shadow-xs shrink-0 gd-icon-blink-glow">
                {(() => {
                  const cleanLogo =
                    settings.logoUrl === '/icons/icon-192.png'
                      ? '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png'
                      : (settings.logoUrl || '').trim();
                  return (
                    <SafeImage
                      src={cleanLogo}
                      fallbackSrc={cleanLogo}
                      alt={brandName}
                      className="w-full h-full object-contain rounded-lg"
                      fallbackLabel="GD"
                    />
                  );
                })()}
              </div>
              <div>
                <p className="font-display font-extrabold text-lg tracking-tight text-white group-hover:text-[#ACC0ED] transition-colors">
                  {brandName}
                </p>
                <p className="text-xs font-semibold text-[#ACC0ED]">
                  {FOOTER_BRAND_COPY.tagline}
                </p>
              </div>
            </button>

            <p className="text-xs sm:text-sm text-[#ACC0ED]/90 leading-relaxed">
              {brandDescription}
            </p>

            {/* Quick Social Icon Strip */}
            <div className="flex items-center gap-2.5 pt-1">
              {liveSocialLinks.map((social) => (
                <a
                  key={social.id}
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${social.label} (${social.handle})`}
                  title={social.label}
                  data-testid={`footer-social-icon-${social.id}`}
                  className={`w-12 h-12 rounded-2xl border inline-flex items-center justify-center transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[#ACC0ED] ${
                    social.id === 'whatsapp' ? 'gd-icon-blink-glow-green' : 'gd-icon-blink-glow'
                  } ${getSocialButtonStyle(
                    social.id
                  )}`}
                >
                  {renderSocialIcon(social.id, 'w-5 h-5')}
                </a>
              ))}
            </div>
          </div>

          {/* 2. SHOP THE SALE */}
          {renderSectionColumn('shop', 'Shop The Sale', renderLinkList(FOOTER_SHOP_LINKS))}

          {/* 3. IMPORTANT LINKS */}
          {renderSectionColumn('important', 'Important Links', renderLinkList(FOOTER_IMPORTANT_LINKS))}

          {/* 4. POLICIES */}
          {renderSectionColumn('policies', 'Policies', renderLinkList(FOOTER_POLICY_LINKS))}

          {/* 5. CONTACT & SOCIAL */}
          {renderSectionColumn(
            'contact',
            'Contact & Social',
            <div className="space-y-3">
              <div className="space-y-2">
                {liveSocialLinks.map((social) => (
                  <a
                    key={`text-${social.id}`}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`footer-social-link-${social.id}`}
                    className="group flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-white/10 border border-white/15 hover:border-[#4975B9] hover:bg-white/15 transition-all duration-200"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <span
                        className={`${
                          social.id === 'whatsapp' ? 'text-[#41D181]' : 'text-[#ACC0ED]'
                        } shrink-0`}
                      >
                        {renderSocialIcon(social.id, 'w-5 h-5')}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-white group-hover:text-[#ACC0ED] transition-colors truncate">
                          {social.label}
                        </span>
                        <span className="block text-[11px] text-[#ACC0ED]/80 truncate">
                          {social.handle}
                        </span>
                      </span>
                    </span>
                    <ExternalLink
                      className="w-[18px] h-[18px] text-[#ACC0ED]/70 group-hover:text-white shrink-0 transition-colors"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>

              <button
                type="button"
                data-testid="footer-link-contact-us"
                onClick={() => onNavigate('contact')}
                className="w-full text-left px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-[#4975B9] border border-white/15 hover:border-[#ACC0ED] transition-all duration-200 active:scale-[0.98] cursor-pointer group"
              >
                <span className="flex items-center justify-between gap-2 text-xs font-bold text-white">
                  <span className="inline-flex items-center gap-2">
                    <MessageSquare className="w-[18px] h-[18px] text-[#41D181] group-hover:text-white gd-svg-blink-glow" aria-hidden="true" />
                    Contact Us
                  </span>
                  <ArrowRight
                    className="w-[18px] h-[18px] text-[#ACC0ED] group-hover:text-white"
                    aria-hidden="true"
                  />
                </span>
                <span className="block text-[11px] text-[#ACC0ED]/85 group-hover:text-white mt-0.5">
                  Connect with us for design services and support.
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Copyright & Verified Owner Admin Bar */}
        <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#ACC0ED]/85 sm:pr-16">
          <p className="text-center sm:text-left font-medium tabular-nums">
            {copyrightText}
          </p>

          {isVerifiedOwner && (
            <button
              type="button"
              data-testid="footer-admin-btn"
              onClick={() => onNavigate('admin')}
              className="text-white hover:bg-[#3A63A4] inline-flex items-center gap-1.5 font-semibold cursor-pointer transition-all py-1.5 px-3 rounded-xl bg-[#4975B9] shadow-sm"
            >
              <Shield className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
              <span>Admin Panel</span>
            </button>
          )}
        </div>
      </div>
    </footer>
  );
};
