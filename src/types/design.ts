export const SERVICE_CATEGORIES = [
  'Instagram Services',
  'Facebook Services',
  'YouTube Services',
  'WhatsApp Services',
  'Other Designing Services',
  'Video Editing Services',
] as const;

export type DefaultServiceCategory = (typeof SERVICE_CATEGORIES)[number];
export type ServiceCategory = string;

export type CategoryIconKey =
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'whatsapp'
  | 'design'
  | 'custom'
  | 'video'
  | 'photo'
  | 'graphic';

export type ServiceIconKey =
  | 'video'
  | 'reels'
  | 'shorts'
  | 'vlog'
  | 'status'
  | 'birthday'
  | 'anniversary'
  | 'wedding'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'whatsapp'
  | 'design';

export interface ServiceCategoryConfig {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  logoUrl?: string;
  iconKey?: CategoryIconKey;
  enabled: boolean;
  displayOrder: number;
}

export const ORDER_STATUSES = [
  'Pending',
  'In Progress',
  'Processing',
  'Completed',
  'Cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const LIVE_ORDER_STEPS = [
  'Pending',
  'In Progress',
  'Processing',
  'Completed',
] as const;

export type LiveOrderStep = (typeof LIVE_ORDER_STEPS)[number];

export const PAYMENT_VERIFICATION_STATUSES = [
  'PAYMENT VERIFICATION PENDING',
  'PAYMENT VERIFIED',
  'PAYMENT REJECTED',
] as const;

export type PaymentVerificationStatus = (typeof PAYMENT_VERIFICATION_STATUSES)[number];

export const PAYMENT_METHOD_OPTIONS = [
  'Razorpay',
  'Scan & Pay QR',
  'UPI Payment',
] as const;

export type PaymentMethodOption = (typeof PAYMENT_METHOD_OPTIONS)[number];

export const DESIGN_LANGUAGES = ['Gujarati', 'Hindi', 'English'] as const;

export type DesignLanguage = (typeof DESIGN_LANGUAGES)[number];

export type ServiceDiscountType = 'none' | 'fixed' | 'percentage' | 'custom_price';

export type OfferStatus = 'active' | 'scheduled' | 'expired' | 'inactive';

export interface ServiceItem {
  id: string;
  serviceId?: string;
  name: string;
  serviceName?: string;
  categoryId?: string;
  category: ServiceCategory;
  price: number;
  originalPrice?: number;
  discountedPrice?: number;
  discountType?: ServiceDiscountType;
  discountValue?: number;
  customOfferPrice?: number | null;
  offerEnabled?: boolean;
  offerStartDate?: string;
  offerEndDate?: string;
  description: string;
  imageUrl: string;
  photos?: string[];
  iconKey?: ServiceIconKey;
  enabled: boolean;
  isActive?: boolean;
  status?: 'active' | 'inactive';
  displayOrder: number;
  turnaround: string;
  deliverables: string[];
  features?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServicePricingResult {
  originalPrice: number;
  discountType: ServiceDiscountType | 'storewide';
  discountValue: number;
  discountAmount: number;
  finalOfferPrice: number;
  discountPercentage: number;
  offerStatus: OfferStatus;
  isOfferActive: boolean;
  offerSource: 'service' | 'storewide' | 'none';
  offerLabel: string;
}

export type OrderStatusFilter = 'All' | OrderStatus;

export interface OrderRecord {
  docId?: string;
  orderId: string;
  trackingKey: string;
  phoneKey?: string;
  customerName: string;
  mobile: string;
  maskedMobile?: string;
  serviceId: string;
  serviceName: string;
  categoryId?: string;
  serviceCategory?: string;
  servicePrice?: number;
  discountAmount?: number;
  finalAmount?: number;
  designSize: string;
  language: DesignLanguage;
  designText: string;
  requirements: string;
  specialInstructions: string;
  referencePhotos: string[];
  logoUrl: string;
  paymentMethod?: PaymentMethodOption;
  paymentReference?: string;
  paymentScreenshotUrl?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  paymentStatus?: PaymentVerificationStatus;
  status: OrderStatus;
  adminNotes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Sanitized customer tracking record stored in /order_tracking/{trackingKey}.
 * Intentionally excludes raw phone numbers, private uploaded photos, logos,
 * payment screenshots, payment references/UTR, and sensitive order details.
 */
export interface OrderTrackingRecord {
  orderId: string;
  phoneKey?: string;
  customerName?: string;
  maskedMobile?: string;
  serviceName: string;
  categoryId?: string;
  serviceCategory?: string;
  servicePrice?: number;
  discountAmount?: number;
  finalAmount?: number;
  paymentStatus?: PaymentVerificationStatus;
  status: OrderStatus;
  deliveryStatus: string;
  designSize?: string;
  language?: DesignLanguage;
  requirements?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderIdIndex {
  orderIdKey: string;
  trackingKey: string;
  updatedAt?: unknown;
}

export interface PhoneOrderIndex {
  phoneKey: string;
  trackingKeys: string[];
  updatedAt?: unknown;
}

export interface OrderDraft {
  customerName: string;
  mobile: string;
  serviceId: string;
  serviceName: string;
  categoryId?: string;
  serviceCategory?: string;
  designSize: string;
  language: DesignLanguage;
  designText: string;
  requirements: string;
  specialInstructions: string;
  referencePhotos: string[];
  logoUrl: string;
}

export interface ConfirmedOrderSummary {
  orderId: string;
  trackingKey?: string;
  customerName: string;
  mobile: string;
  serviceName: string;
  categoryId?: string;
  serviceCategory?: string;
  servicePrice: number;
  discountAmount: number;
  finalAmount: number;
  paymentMethod: PaymentMethodOption;
  paymentReference: string;
  paymentStatus: PaymentVerificationStatus;
  orderStatus: OrderStatus;
  orderDateLabel: string;
  whatsappUrl: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  date: string;
  enabled: boolean;
  createdAt?: unknown;
}

export const MENU_ITEM_KEYS = [
  'home',
  'allServices',
  'orders',
  'about',
  'contact',
  'whatsapp',
  'paymentInfo',
  'terms',
  'privacy',
  'refund',
  'admin',
  // Legacy keys retained for backward compatibility with existing Firestore site docs
  'socialMedia',
  'business',
  'invitation',
  'shraddhanjali',
  'festival',
  'special',
] as const;

export type MenuItemKey = (typeof MENU_ITEM_KEYS)[number];

export type MenuVisibility = Record<MenuItemKey, boolean>;

export interface WebsiteSliderItem {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  linkUrl?: string;
  enabled: boolean;
  displayOrder: number;
}

export interface WebsiteGalleryItem {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  enabled: boolean;
  displayOrder: number;
}

export interface WebsiteSectionPhotos {
  aboutImageUrl?: string;
  whatsappBannerUrl?: string;
  categoryFallbackUrl?: string;
}

export const UI_LANGUAGES = ['Gujarati', 'Hindi', 'English'] as const;

export type UiLanguage = (typeof UI_LANGUAGES)[number];

export type DemoGalleryMediaType = 'photo' | 'video';

export interface DemoGalleryItem {
  id: string;
  mediaType: DemoGalleryMediaType;
  mediaUrl: string;
  thumbnailUrl?: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  displayOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LogoPositionPreset =
  | 'center'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export interface LogoEditorSettings {
  enabled: boolean;
  defaultLogoUrl: string;
  defaultSizePercent: number;
  defaultPosition: LogoPositionPreset;
  defaultTransparentBg: boolean;
  allowMultipleLogos: boolean;
  exportQuality: 'high' | 'ultra';
}

export interface SiteSettings {
  brandName: string;
  logoUrl: string;
  ownerName?: string;
  ownerEmail?: string;
  ownerProfilePhotoUrl?: string;
  mediaBackups?: Record<string, string>;
  whatsappNumber: string;
  whatsappCommunityUrl?: string;
  instagramUrl: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  websiteDescription: string;
  paymentQrUrl: string;
  upiId: string;
  razorpayEnabled?: boolean;
  razorpayKeyId?: string;
  razorpayMerchantName?: string;
  discountPercent: number;
  discountFlat: number;
  discountLabel: string;
  bannerTitle: string;
  bannerSubtitle: string;
  bannerImageUrl: string;
  sliderImages?: WebsiteSliderItem[];
  galleryImages?: WebsiteGalleryItem[];
  sectionPhotos?: WebsiteSectionPhotos;
  categories?: ServiceCategoryConfig[];
  logoEditorSettings?: LogoEditorSettings;
  videoEditingSeeded?: boolean;
  defaultPricesSeeded?: boolean;
  menuVisibility: MenuVisibility;
  updatedAt?: unknown;
}

export type CatalogBrowseMode = 'category' | 'all' | 'new-arrivals' | 'special-offers';

export type AppView =
  | 'home'
  | 'profile'
  | 'services'
  | 'order-form'
  | 'payment'
  | 'confirm'
  | 'my-orders'
  | 'about'
  | 'contact'
  | 'payment-info'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'shipping'
  | 'admin';
