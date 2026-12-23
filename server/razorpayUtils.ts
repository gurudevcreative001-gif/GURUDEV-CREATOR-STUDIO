export type RazorpayKeyMode = 'live' | 'test' | 'unknown' | 'unconfigured';

export function detectRazorpayKeyMode(keyId: string | undefined): RazorpayKeyMode {
  const clean = String(keyId || '').trim();
  if (!clean) return 'unconfigured';
  if (clean.startsWith('rzp_live_')) return 'live';
  if (clean.startsWith('rzp_test_')) return 'test';
  return 'unknown';
}

export function maskRazorpayKeyId(keyId: string | undefined): string {
  const clean = String(keyId || '').trim();
  if (!clean) return '';
  if (clean.length <= 12) return clean;
  return `${clean.slice(0, 11)}••••${clean.slice(-4)}`;
}

export function convertInrToPaise(amountInInr: number): number | null {
  if (!Number.isFinite(amountInInr)) return null;
  const paise = Math.round(amountInInr * 100);
  if (paise < 100 || paise > 100_000_000) return null;
  return paise;
}

export function sanitizeReceiptId(rawReceipt: unknown): string | null {
  const clean = String(rawReceipt || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-_]/g, '')
    .slice(0, 40);
  return clean.length >= 4 ? clean : null;
}

export function isValidRazorpayOrderId(orderId: unknown): boolean {
  return typeof orderId === 'string' && /^order_[A-Za-z0-9]{6,40}$/.test(orderId.trim());
}

export function isValidRazorpayPaymentId(paymentId: unknown): boolean {
  return typeof paymentId === 'string' && /^pay_[A-Za-z0-9]{6,40}$/.test(paymentId.trim());
}

export function isValidRazorpaySignatureHex(signature: unknown): boolean {
  return typeof signature === 'string' && /^[a-fA-F0-9]{64}$/.test(signature.trim());
}

export interface RazorpayOrderCreateRequestPayload {
  amount: number;
  currency: 'INR';
  receipt: string;
  payment_capture: 1;
  notes: {
    serviceId?: string;
    serviceName: string;
    customerName: string;
    promoCode?: string;
  };
}

export function buildRazorpayOrderPayload(params: {
  amountInInr: number;
  receipt: string;
  serviceId?: string;
  serviceName?: string;
  customerName?: string;
  promoCode?: string;
}): RazorpayOrderCreateRequestPayload | null {
  const amountPaise = convertInrToPaise(params.amountInInr);
  const receipt = sanitizeReceiptId(params.receipt);
  if (!amountPaise || !receipt) return null;

  const cleanPromo = String(params.promoCode || '')
    .trim()
    .toUpperCase()
    .slice(0, 40);

  return {
    amount: amountPaise,
    currency: 'INR',
    receipt,
    payment_capture: 1,
    notes: {
      ...(params.serviceId ? { serviceId: String(params.serviceId).trim().slice(0, 80) } : {}),
      serviceName: String(params.serviceName || 'Design Service').trim().slice(0, 100),
      customerName: String(params.customerName || '').trim().slice(0, 80),
      ...(cleanPromo ? { promoCode: cleanPromo } : {}),
    },
  };
}

export interface RazorpayPaymentVerificationCheck {
  ok: boolean;
  paymentStatus: 'PAYMENT VERIFIED' | 'PAYMENT FAILED';
  reason?: string;
}

export function evaluateVerifiedRazorpayPayment(params: {
  paymentData: {
    order_id?: string;
    currency?: string;
    amount?: number;
    status?: string;
  };
  expectedOrderId: string;
  expectedAmountPaise: number;
}): RazorpayPaymentVerificationCheck {
  const { paymentData, expectedOrderId, expectedAmountPaise } = params;
  if (paymentData.order_id !== expectedOrderId) {
    return {
      ok: false,
      paymentStatus: 'PAYMENT FAILED',
      reason: 'Razorpay order ID mismatch detected.',
    };
  }
  if (paymentData.currency !== 'INR') {
    return {
      ok: false,
      paymentStatus: 'PAYMENT FAILED',
      reason: 'Payment currency must be INR.',
    };
  }
  if (paymentData.amount !== expectedAmountPaise) {
    return {
      ok: false,
      paymentStatus: 'PAYMENT FAILED',
      reason: 'Paid amount does not match the order INR amount.',
    };
  }
  if (paymentData.status !== 'captured') {
    return {
      ok: false,
      paymentStatus: 'PAYMENT FAILED',
      reason: `Payment is not captured yet (status: ${paymentData.status || 'unknown'}).`,
    };
  }
  return {
    ok: true,
    paymentStatus: 'PAYMENT VERIFIED',
  };
}
