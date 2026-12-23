import type { OrderRecord } from '../types/design';

export interface GmailHeaderEntry {
  name?: string;
  value?: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeaderEntry[];
  body?: {
    attachmentId?: string;
    size?: number;
    data?: string;
  };
  parts?: GmailMessagePart[];
}

export interface GmailComposeDraft {
  to: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string;
}

export function isValidEmailAddress(email: string): boolean {
  const trimmed = String(email || '').trim();
  if (!trimmed || trimmed.length > 254) return false;
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(trimmed);
}

export function encodeUtf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64UrlToUtf8(encoded: string | undefined | null): string {
  const raw = String(encoded || '').trim();
  if (!raw) return '';
  let normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
  while (normalized.length % 4 !== 0) {
    normalized += '=';
  }
  try {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function encodeRfc2047Utf8Header(value: string): string {
  const clean = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (!clean) return '';
  // ASCII fast path
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export function buildRawMimeEmail(draft: GmailComposeDraft): string {
  const to = String(draft.to || '').replace(/[\r\n]+/g, ' ').trim();
  const subject = encodeRfc2047Utf8Header(draft.subject || '');
  const body = String(draft.body || '').replace(/\r\n/g, '\n');

  const headers: string[] = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];

  if (draft.inReplyTo) {
    const cleanReply = draft.inReplyTo.replace(/[\r\n]+/g, ' ').trim();
    if (cleanReply) headers.push(`In-Reply-To: ${cleanReply}`);
  }
  if (draft.references) {
    const cleanRefs = draft.references.replace(/[\r\n]+/g, ' ').trim();
    if (cleanRefs) headers.push(`References: ${cleanRefs}`);
  }

  const rawEmail = `${headers.join('\r\n')}\r\n\r\n${body}`;
  return encodeUtf8ToBase64Url(rawEmail);
}

export function getGmailHeader(
  headers: GmailHeaderEntry[] | undefined,
  headerName: string
): string {
  if (!Array.isArray(headers)) return '';
  const target = headerName.trim().toLowerCase();
  const match = headers.find((h) => String(h.name || '').trim().toLowerCase() === target);
  return String(match?.value || '').trim();
}

export function stripHtmlToReadableText(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractGmailMessageBody(payload: GmailMessagePart | undefined): string {
  if (!payload) return '';

  const findMimeData = (part: GmailMessagePart, targetMime: string): string => {
    const mime = String(part.mimeType || '').toLowerCase();
    if (mime === targetMime && part.body?.data) {
      return decodeBase64UrlToUtf8(part.body.data);
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        const found = findMimeData(child, targetMime);
        if (found) return found;
      }
    }
    return '';
  };

  const plainText = findMimeData(payload, 'text/plain');
  if (plainText.trim()) return plainText.trim();

  const htmlContent = findMimeData(payload, 'text/html');
  if (htmlContent.trim()) return stripHtmlToReadableText(htmlContent);

  if (payload.body?.data) {
    return decodeBase64UrlToUtf8(payload.body.data).trim();
  }
  return '';
}

export function parseSenderDisplay(rawFrom: string): { name: string; email: string } {
  const clean = String(rawFrom || '').trim();
  if (!clean) return { name: 'Unknown Sender', email: '' };
  const angleMatch = clean.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);
  if (angleMatch) {
    const rawName = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim();
    return { name: rawName || email, email };
  }
  return { name: clean, email: isValidEmailAddress(clean) ? clean : '' };
}

export function formatGmailTimestamp(internalDateMs: string | undefined, fallbackHeader?: string): string {
  const ms = Number(internalDateMs);
  if (Number.isFinite(ms) && ms > 0) {
    return new Date(ms).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return fallbackHeader || '';
}

export function buildOrderEmailDraft(
  order: Pick<
    OrderRecord,
    'orderId' | 'customerName' | 'serviceName' | 'finalAmount' | 'servicePrice' | 'status' | 'paymentStatus'
  >,
  brandName = 'Gurudev Studio'
): GmailComposeDraft {
  const payable =
    typeof order.finalAmount === 'number'
      ? order.finalAmount
      : typeof order.servicePrice === 'number'
        ? order.servicePrice
        : 0;
  return {
    to: '',
    subject: `${brandName} · Order ${order.orderId} Update (${order.serviceName})`,
    body: [
      `Hello ${order.customerName || 'Customer'},`,
      '',
      `Here is the latest update on your ${brandName} order:`,
      `• Order ID: ${order.orderId}`,
      `• Service: ${order.serviceName}`,
      `• Order Amount: ₹${payable}`,
      `• Order Status: ${order.status || 'Pending'}`,
      `• Payment Status: ${order.paymentStatus || 'Pending'}`,
      '',
      'Please reply to this email if you would like to share additional reference files or feedback.',
      '',
      `Warm regards,`,
      brandName,
    ].join('\n'),
  };
}
