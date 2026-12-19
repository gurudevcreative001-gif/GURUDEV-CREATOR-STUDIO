import type { AppView, CatalogBrowseMode } from '../types/design';

export type FooterSectionId = 'shop' | 'important' | 'policies' | 'contact';

export interface FooterSocialLink {
  id: 'instagram' | 'youtube' | 'whatsapp';
  label: string;
  handle: string;
  url: string;
}

export interface FooterNavLinkItem {
  id: string;
  label: string;
  view: AppView;
  catalogMode?: CatalogBrowseMode;
  scrollToCategories?: boolean;
}

export const FOOTER_BRAND_COPY = {
  name: 'gurudev_designs',
  tagline: 'Your Creative Design Partner',
  description: 'Creative Designs | Video Editing | Quality Work',
  copyright: '© 2026 gurudev_designs. All Rights Reserved.',
} as const;

export const FOOTER_SOCIAL_LINKS: ReadonlyArray<FooterSocialLink> = [
  {
    id: 'instagram',
    label: 'Instagram',
    handle: '@gurudev_designs',
    url: 'https://www.instagram.com/gurudev_designs?hvrq=MWptcWhvaTNiOGpnMA==',
  },
  {
    id: 'youtube',
    label: 'YouTube',
    handle: '@gurudevstudio.official',
    url: 'https://www.youtube.com/@gurudevstudio.official',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp Support',
    handle: '+91 63538 94486',
    url: 'https://wa.me/916353894486',
  },
] as const;

export const FOOTER_SHOP_LINKS: ReadonlyArray<FooterNavLinkItem> = [
  { id: 'new-arrivals', label: 'New Arrivals', view: 'services', catalogMode: 'new-arrivals' },
  { id: 'special-offers', label: 'Special Offers', view: 'services', catalogMode: 'special-offers' },
  { id: 'all-services', label: 'All Services', view: 'services', catalogMode: 'all' },
  { id: 'create-order', label: 'Create Order', view: 'home', scrollToCategories: true },
] as const;

export const FOOTER_IMPORTANT_LINKS: ReadonlyArray<FooterNavLinkItem> = [
  { id: 'home', label: 'Home', view: 'home' },
  { id: 'categories', label: 'Categories', view: 'home', scrollToCategories: true },
  { id: 'my-orders', label: 'My Orders', view: 'my-orders' },
  { id: 'live-tracking', label: 'Live Order Tracking', view: 'my-orders' },
  { id: 'about-us', label: 'About Us', view: 'about' },
] as const;

export const FOOTER_POLICY_LINKS: ReadonlyArray<FooterNavLinkItem> = [
  { id: 'privacy', label: 'Privacy Policy', view: 'privacy' },
  { id: 'terms', label: 'Terms & Conditions', view: 'terms' },
  { id: 'refund', label: 'Refund & Cancellation Policy', view: 'refund' },
  { id: 'shipping', label: 'Shipping / Delivery Policy', view: 'shipping' },
] as const;

export function createInitialFooterAccordionState(): Record<FooterSectionId, boolean> {
  return {
    shop: false,
    important: false,
    policies: false,
    contact: false,
  };
}

export function toggleFooterAccordionSection(
  state: Readonly<Record<FooterSectionId, boolean>>,
  sectionId: FooterSectionId
): Record<FooterSectionId, boolean> {
  return {
    ...state,
    [sectionId]: !state[sectionId],
  };
}
