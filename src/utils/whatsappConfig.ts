export const WHATSAPP_COMMUNITY_URL =
  'https://chat.whatsapp.com/BjEKKyj7cuIClYj0eOMG0h?s=cl&p=a&iam=2';

export const DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT =
  '📢 New Services Updates • Exclusive Offers • Special Discounts • Latest Updates • GURUDEV STUDIO';

export function resolveWhatsAppCommunityUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return WHATSAPP_COMMUNITY_URL;
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return WHATSAPP_COMMUNITY_URL;
}

export function resolveWhatsAppCommunityMarqueeText(rawText?: string | null): string {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT;
  return trimmed.slice(0, 400);
}

export function resolveWhatsAppCommunityEnabled(rawValue: unknown): boolean {
  return rawValue !== false;
}

export interface WhatsAppSupportContact {
  id: string;
  digits: string;
  displayNumber: string;
  roleLabel: string;
}

export const WHATSAPP_SUPPORT_NUMBERS: readonly WhatsAppSupportContact[] = [
  {
    id: 'wa-support-1',
    digits: '916353894486',
    displayNumber: '+91 63538 94486',
    roleLabel: 'Support Desk 1',
  },
  {
    id: 'wa-support-2',
    digits: '919909404141',
    displayNumber: '+91 99094 04141',
    roleLabel: 'Support Desk 2',
  },
  {
    id: 'wa-support-3',
    digits: '919714171301',
    displayNumber: '+91 97141 71301',
    roleLabel: 'Support Desk 3',
  },
] as const;

export function buildWhatsAppSupportChatUrl(
  digits: string,
  brandName = 'Gurudev Studio'
): string {
  const cleanDigits = digits.replace(/\D/g, '');
  const message = `Hello ${brandName}, I need support regarding your design and video editing services.`;
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppMediaSubmissionUrl(
  digits: string,
  opts: {
    brandName?: string;
    orderId?: string;
    customerName?: string;
    serviceName?: string;
  } = {}
): string {
  const cleanDigits = digits.replace(/\D/g, '');
  const brand = opts.brandName || 'gurudev_designs';
  const lines = [`Hello ${brand}, I am sending photos/videos for my order.`];
  if (opts.orderId) {
    lines.push(`Order ID: ${opts.orderId}`);
  }
  if (opts.customerName) {
    lines.push(`Customer Name: ${opts.customerName}`);
  }
  if (opts.serviceName) {
    lines.push(`Service: ${opts.serviceName}`);
  }
  if (!opts.orderId) {
    lines.push('Order ID: ');
    lines.push('Customer Name: ');
  }
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export const ORDER_MEDIA_WHATSAPP_NUMBER = '916353894486';

/**
 * Builds the direct WhatsApp click-to-chat URL for sending order photos/videos
 * to +91 6353894486 on the Order Confirmation page.
 */
export function buildOrderConfirmationWhatsAppUrl(
  orderId: string,
  customerName?: string
): string {
  const cleanOrderId = orderId.trim();
  const cleanName = (customerName || '').trim() || 'Customer';
  const lines = [
    'Hello, I want to send photos/videos for my order.',
    `Order ID: ${cleanOrderId}`,
    `Customer Name: ${cleanName}`,
  ];
  return `https://wa.me/${ORDER_MEDIA_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

