import type { AppView } from '../types/design';

export type OverlayKey =
  | 'logoutConfirm'
  | 'logoEditor'
  | 'drawer'
  | 'serviceDetail'
  | 'offersModal'
  | 'notifications'
  | 'whatsappPanel';

export interface OverlayVisibilityState {
  logoutConfirmOpen?: boolean;
  logoEditorOpen?: boolean;
  drawerOpen?: boolean;
  serviceDetailOpen?: boolean;
  offersModalOpen?: boolean;
  notificationsOpen?: boolean;
  whatsappPanelOpen?: boolean;
}

export interface BackNavigationContext {
  activeView: AppView;
  hasCategoryContext?: boolean;
  viewStack?: AppView[];
}

export function parseAppViewFromLocation(pathname: string, hash: string): AppView {
  const path = String(pathname || '').toLowerCase();
  const cleanHash = String(hash || '').toLowerCase();
  if (path.startsWith('/admin') || cleanHash === '#admin') return 'admin';
  if (cleanHash === '#profile') return 'profile';
  if (cleanHash === '#services') return 'services';
  if (cleanHash.startsWith('#service/')) return 'service-detail';
  if (cleanHash.startsWith('#packages/')) return 'service-detail';
  if (cleanHash === '#packages') return 'services';
  if (cleanHash === '#order' || cleanHash === '#create-order') return 'order-form';
  if (cleanHash === '#payment') return 'payment';
  if (cleanHash === '#confirm') return 'confirm';
  if (cleanHash === '#my-orders' || cleanHash === '#orders') return 'my-orders';
  if (cleanHash === '#about') return 'about';
  if (cleanHash === '#contact') return 'contact';
  if (cleanHash === '#payment-info') return 'payment-info';
  if (cleanHash === '#privacy') return 'privacy';
  if (cleanHash === '#terms') return 'terms';
  if (cleanHash === '#refund') return 'refund';
  if (cleanHash === '#shipping') return 'shipping';
  if (cleanHash === '#gmail') return 'gmail';
  return 'home';
}

export function getHashForAppView(view: AppView): string {
  switch (view) {
    case 'home':
      return '';
    case 'order-form':
      return '#order';
    case 'payment':
      return '#payment';
    case 'confirm':
      return '#confirm';
    case 'my-orders':
      return '#my-orders';
    case 'profile':
      return '#profile';
    case 'services':
      return '#services';
    case 'service-detail':
      return '#service';
    case 'about':
      return '#about';
    case 'contact':
      return '#contact';
    case 'payment-info':
      return '#payment-info';
    case 'terms':
      return '#terms';
    case 'privacy':
      return '#privacy';
    case 'refund':
      return '#refund';
    case 'shipping':
      return '#shipping';
    case 'gmail':
      return '#gmail';
    case 'admin':
      return '#admin';
    default:
      return '';
  }
}

/**
 * Resolves the highest-priority open modal/drawer/panel so Android Back closes UI overlays
 * one layer at a time before navigating away from the current screen.
 */
export function resolveTopOverlayToClose(state: OverlayVisibilityState): OverlayKey | null {
  if (state.logoutConfirmOpen) return 'logoutConfirm';
  if (state.logoEditorOpen) return 'logoEditor';
  if (state.drawerOpen) return 'drawer';
  if (state.serviceDetailOpen) return 'serviceDetail';
  if (state.offersModalOpen) return 'offersModal';
  if (state.notificationsOpen) return 'notifications';
  if (state.whatsappPanelOpen) return 'whatsappPanel';
  return null;
}

/**
 * Deterministic fallback parent view when stepping backward in Android WebView / browser Back.
 * Returns null only when already on the root 'home' view.
 */
export function getParentBackView(ctx: BackNavigationContext): AppView | null {
  const {
    activeView,
    hasCategoryContext = false,
    viewStack = [],
  } = ctx;
  if (activeView === 'home') return null;

  // Multi-step flows enforce strict logical step-back before consulting stack
  if (activeView === 'payment') return 'order-form';
  if (activeView === 'confirm') return 'my-orders';
  if (activeView === 'service-detail') return hasCategoryContext ? 'services' : 'home';
  if (activeView === 'order-form') {
    if (viewStack.length >= 2) {
      const prev = viewStack[viewStack.length - 2];
      if (
        prev &&
        prev !== 'payment' &&
        prev !== 'confirm' &&
        prev !== 'order-form'
      ) {
        return prev;
      }
    }
    return hasCategoryContext ? 'services' : 'home';
  }

  if (viewStack.length >= 2) {
    const prev = viewStack[viewStack.length - 2];
    if (prev && prev !== activeView) {
      return prev;
    }
  }

  return 'home';
}

export function pushViewHistoryStack(stack: AppView[], nextView: AppView): AppView[] {
  if (nextView === 'home') {
    return ['home'];
  }
  const base = stack.length > 0 ? stack : ['home' as AppView];
  if (base[base.length - 1] === nextView) {
    return base;
  }
  // Avoid loops if navigating back to an earlier view in the stack
  const existingIdx = base.lastIndexOf(nextView);
  if (existingIdx >= 0) {
    return base.slice(0, existingIdx + 1);
  }
  return [...base, nextView].slice(-12);
}

export function shouldSkipSplashAnimation(search: string): boolean {
  const clean = String(search || '').toLowerCase();
  return clean.includes('nosplash=1') || clean.includes('autostart=1');
}

export function isInAppHistoryState(historyState: unknown): boolean {
  if (!historyState || typeof historyState !== 'object') return false;
  return (historyState as Record<string, unknown>).gdApp === true;
}

export function readInAppHistoryDepth(historyState: unknown): number | null {
  if (!historyState || typeof historyState !== 'object') return null;
  const candidate = historyState as Record<string, unknown>;
  if (candidate.gdApp !== true) return null;
  if (typeof candidate.gdDepth !== 'number' || !Number.isFinite(candidate.gdDepth)) {
    return null;
  }
  return Math.max(0, Math.floor(candidate.gdDepth));
}

export function canNavigateBackInsideApp(
  inAppDepth: number,
  historyState: unknown
): boolean {
  if (Number.isFinite(inAppDepth) && inAppDepth > 0) return true;
  const stateDepth = readInAppHistoryDepth(historyState);
  return stateDepth !== null && stateDepth > 0;
}

export function resolvePoppedAppView(
  historyState: unknown,
  fallbackLocationView: AppView
): AppView {
  if (historyState && typeof historyState === 'object') {
    const candidate = historyState as Record<string, unknown>;
    if (candidate.gdApp === true && typeof candidate.gdView === 'string') {
      return candidate.gdView as AppView;
    }
  }
  return fallbackLocationView;
}

export function resolveNavigationHistoryTransition(
  pushedOverlayDepth: number,
  requestedMode: 'push' | 'replace' | 'none' = 'push'
): {
  mode: 'push' | 'replace' | 'none';
  consumedOverlayDepth: number;
} {
  if (requestedMode === 'none') {
    return { mode: 'none', consumedOverlayDepth: 0 };
  }
  if (pushedOverlayDepth > 0) {
    return { mode: 'replace', consumedOverlayDepth: 1 };
  }
  return { mode: requestedMode, consumedOverlayDepth: 0 };
}

export const PENDING_OAUTH_RETURN_STORAGE_KEY = 'gd_pending_oauth_return_view';
export const PENDING_OAUTH_RETURN_TTL_MS = 3 * 60 * 1000;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function normalizeAppBasePath(basePath?: string): string {
  const raw = String(basePath || '').trim();
  if (!raw || !raw.startsWith('/')) return '/';
  const collapsed = `/${raw.replace(/^\/+|\/+$/g, '')}`;
  return collapsed === '/' ? '/' : `${collapsed}/`;
}

export function buildRootHomeUrl(search = '', basePath = '/'): string {
  const cleanSearch = typeof search === 'string' && search.startsWith('?') ? search : '';
  const rootPath = normalizeAppBasePath(basePath);
  return `${rootPath}${cleanSearch}`;
}

export function markPendingOAuthReturnView(
  view: 'admin' | 'profile',
  storage?: StorageLike | null,
  now = Date.now()
): void {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;
  if (!targetStorage) return;
  try {
    targetStorage.setItem(
      PENDING_OAUTH_RETURN_STORAGE_KEY,
      JSON.stringify({ view, ts: now })
    );
  } catch {
    // Ignore restricted sessionStorage failures
  }
}

export function consumePendingOAuthReturnView(
  storage?: StorageLike | null,
  now = Date.now()
): 'admin' | 'profile' | null {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;
  if (!targetStorage) return null;
  try {
    const raw = targetStorage.getItem(PENDING_OAUTH_RETURN_STORAGE_KEY);
    if (!raw) return null;
    targetStorage.removeItem(PENDING_OAUTH_RETURN_STORAGE_KEY);
    const parsed = JSON.parse(raw) as { view?: unknown; ts?: unknown };
    if (
      (parsed.view === 'admin' || parsed.view === 'profile') &&
      typeof parsed.ts === 'number' &&
      now - parsed.ts >= 0 &&
      now - parsed.ts <= PENDING_OAUTH_RETURN_TTL_MS
    ) {
      return parsed.view;
    }
  } catch {
    try {
      targetStorage.removeItem(PENDING_OAUTH_RETURN_STORAGE_KEY);
    } catch {
      // Ignore cleanup failure
    }
  }
  return null;
}

export function resolveInitialBootView(options: {
  pathname?: string;
  hash?: string;
  search?: string;
  basePath?: string;
  storage?: StorageLike | null;
  now?: number;
}): {
  initialView: AppView;
  shouldNormalizeUrl: boolean;
  targetUrl: string;
} {
  const pathname = String(options.pathname || '/');
  const hash = String(options.hash || '');
  const search = String(options.search || '');
  const normalizedBase = normalizeAppBasePath(options.basePath);
  const rootHomeUrl = buildRootHomeUrl(search, normalizedBase);

  const oauthReturnView = consumePendingOAuthReturnView(options.storage, options.now);
  if (oauthReturnView) {
    const oauthHash = getHashForAppView(oauthReturnView);
    return {
      initialView: oauthReturnView,
      shouldNormalizeUrl: pathname !== normalizedBase || hash !== oauthHash,
      targetUrl: `${rootHomeUrl}${oauthHash}`,
    };
  }

  if (search) {
    try {
      const params = new URLSearchParams(search);
      const rawTrackId = (params.get('track') || params.get('orderId') || '').trim().toUpperCase();
      if (/^GD-\d{6}-\d{4}$/.test(rawTrackId)) {
        const myOrdersHash = getHashForAppView('my-orders');
        return {
          initialView: 'my-orders',
          shouldNormalizeUrl: pathname !== normalizedBase || hash !== myOrdersHash,
          targetUrl: `${rootHomeUrl}${myOrdersHash}`,
        };
      }
    } catch {
      // Ignore malformed query string
    }
  }

  return {
    initialView: 'home',
    shouldNormalizeUrl: pathname !== normalizedBase || hash.length > 0,
    targetUrl: rootHomeUrl,
  };
}

/**
 * Prevents old Order Confirmation or previously submitted Order Form / Payment pages
 * from reopening via browser Back / Forward or hashchange navigation.
 */
export function resolveSafeHistoryView(options: {
  targetView: AppView;
  stateOrderEpoch?: unknown;
  currentOrderEpoch: number;
}): AppView {
  const { targetView, stateOrderEpoch, currentOrderEpoch } = options;
  if (targetView === 'confirm') {
    return 'home';
  }
  if (targetView === 'order-form' || targetView === 'payment') {
    const entryEpoch =
      typeof stateOrderEpoch === 'number' && Number.isFinite(stateOrderEpoch)
        ? stateOrderEpoch
        : 0;
    if (entryEpoch < currentOrderEpoch) {
      return 'home';
    }
  }
  return targetView;
}

/**
 * When a browser tab or WebView is restored from bfcache (pageshow.persisted),
 * reopen on Home Screen instead of a stale customer form, payment, or confirmation page.
 */
export function resolveReopenResetView(currentView: AppView): AppView {
  if (currentView === 'admin') {
    return 'admin';
  }
  return 'home';
}

