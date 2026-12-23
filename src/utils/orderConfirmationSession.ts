import type { ConfirmedOrderSummary, OrderStatus } from '../types/design.ts';
import { normalizeOrderStatus } from './orderUtils.ts';

export const ACTIVE_CONFIRMATION_STORAGE_KEY = 'gd_active_order_confirm_v1';
export const DEFAULT_CONFIRM_REDIRECT_SECONDS = 5;
export const ACTIVE_CONFIRMATION_MAX_AGE_MS = 5 * 60 * 1000;

export interface SessionStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface StoredOrderConfirmation {
  summary: ConfirmedOrderSummary;
  redirectAtMs: number;
  createdAtMs: number;
}

function resolveSessionStorage(storage?: SessionStorageLike | null): SessionStorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window !== 'undefined') {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }
  return null;
}

export function saveActiveOrderConfirmation(
  summary: ConfirmedOrderSummary,
  countdownSeconds = DEFAULT_CONFIRM_REDIRECT_SECONDS,
  storage?: SessionStorageLike | null,
  now = Date.now()
): void {
  const store = resolveSessionStorage(storage);
  if (!store || !summary?.orderId) return;
  const safeSeconds = Math.max(1, Math.min(30, Math.round(countdownSeconds)));
  const payload: StoredOrderConfirmation = {
    summary,
    redirectAtMs: now + safeSeconds * 1000,
    createdAtMs: now,
  };
  try {
    store.setItem(ACTIVE_CONFIRMATION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota/security errors
  }
}

export function loadActiveOrderConfirmation(
  storage?: SessionStorageLike | null,
  now = Date.now()
): {
  summary: ConfirmedOrderSummary;
  remainingSeconds: number;
} | null {
  const store = resolveSessionStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(ACTIVE_CONFIRMATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOrderConfirmation>;
    if (
      !parsed ||
      !parsed.summary ||
      typeof parsed.summary.orderId !== 'string' ||
      typeof parsed.createdAtMs !== 'number' ||
      typeof parsed.redirectAtMs !== 'number'
    ) {
      store.removeItem(ACTIVE_CONFIRMATION_STORAGE_KEY);
      return null;
    }

    if (now < parsed.createdAtMs || now - parsed.createdAtMs > ACTIVE_CONFIRMATION_MAX_AGE_MS) {
      store.removeItem(ACTIVE_CONFIRMATION_STORAGE_KEY);
      return null;
    }

    const msLeft = parsed.redirectAtMs - now;
    const remainingSeconds =
      msLeft > 0 ? Math.min(DEFAULT_CONFIRM_REDIRECT_SECONDS, Math.ceil(msLeft / 1000)) : 1;

    return {
      summary: parsed.summary,
      remainingSeconds,
    };
  } catch {
    try {
      store.removeItem(ACTIVE_CONFIRMATION_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors
    }
    return null;
  }
}

export function clearActiveOrderConfirmation(storage?: SessionStorageLike | null): void {
  const store = resolveSessionStorage(storage);
  if (!store) return;
  try {
    store.removeItem(ACTIVE_CONFIRMATION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getConfirmationOrderStatusDisplay(rawStatus: OrderStatus | string): {
  label: 'Pending' | 'Processing' | 'Completed' | 'Cancelled' | 'Confirmed';
  badgeClass: string;
} {
  const normalized = normalizeOrderStatus(rawStatus);
  switch (normalized) {
    case 'Completed':
      return {
        label: 'Completed',
        badgeClass: 'bg-[#E8F8EF] text-[#15803D] border-[#86EFAC]',
      };
    case 'Cancelled':
      return {
        label: 'Cancelled',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'Processing':
    case 'In Progress':
      return {
        label: 'Processing',
        badgeClass: 'bg-[#EEF4FF] text-[#1D4ED8] border-[#93C5FD]',
      };
    case 'Confirmed':
      return {
        label: 'Confirmed',
        badgeClass: 'bg-[#ECFDF5] text-[#047857] border-[#6EE7B7]',
      };
    case 'Pending':
    default:
      return {
        label: 'Pending',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      };
  }
}
