import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
import { AboutUsSection } from './components/AboutUsSection';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { ConfirmOrderPage } from './components/ConfirmOrderPage';
import { ContactSection } from './components/ContactSection';
import { CustomerNotificationModal } from './components/CustomerNotificationModal';
import { CustomFontStyleInjector } from './components/CustomFontStyleInjector';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingWhatsAppWidget } from './components/FloatingWhatsAppWidget';
import { GlobalBackgroundLayer } from './components/GlobalBackgroundLayer';
import { GmailWorkspacePanel } from './components/GmailWorkspacePanel';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { InfoAndPolicyPages } from './components/InfoAndPolicyPages';
import { GlobalLoader } from './components/Loaders';
import { OrderAndPaymentPage } from './components/OrderAndPaymentPage';
import { OffersModal } from './components/OffersModal';
import { OrderTrackingSection } from './components/OrderTrackingSection';
import { ProfilePage } from './components/ProfilePage';
import { ServiceDetailModal } from './components/ServiceDetailModal';
import { ServiceDetailsPage } from './components/ServiceDetailsPage';
import { ServicesSection } from './components/ServicesSection';
import { SplashScreen } from './components/SplashScreen';
import { IconCustomizationProvider } from './context/IconCustomizationContext';
import { LanguageProvider } from './context/LanguageContext';
import { LoadingProvider, useLoading } from './context/LoadingContext';
import { ServiceLogosProvider } from './context/ServiceLogosContext';

import { DEFAULT_SITE_SETTINGS, SEED_SERVICES } from './data/seedCatalog';
import {
  subscribeMenuItems,
  subscribeNotifications,
  subscribePromoOffers,
  subscribeServices,
  subscribeSiteSettings,
} from './services/firebaseService';
import type {
  AppView,
  CatalogBrowseMode,
  ConfirmedOrderSummary,
  DynamicMenuItem,
  NotificationItem,
  PhotoLockMap,
  PromotionalOffer,
  ServiceCategory,
  ServiceItem,
  SiteSettings,
} from './types/design';
import { normalizeLockedPhotosMap } from './utils/photoLockUtils';
import {
  buildCustomFontCssVariables,
  hasActiveCustomFontOverrides,
  mapAppViewToFontPageKey,
} from './utils/customFontUtils';
import { writeCachedSplashLogoUrl } from './utils/splashLogoUtils';
import {
  buildServiceDetailHash,
  parseServiceIdFromHash,
} from './utils/servicePackages';
import {
  canNavigateBackInsideApp,
  getHashForAppView,
  getParentBackView,
  isInAppHistoryState,
  parseAppViewFromLocation,
  pushViewHistoryStack,
  readInAppHistoryDepth,
  resolveInitialBootView,
  resolveNavigationHistoryTransition,
  resolvePoppedAppView,
  resolveReopenResetView,
  resolveSafeHistoryView,
  resolveTopOverlayToClose,
  shouldSkipSplashAnimation,
} from './utils/androidNavigation';
import {
  PLATFORM_CATEGORY_IDS,
  normalizeServiceRecord,
  resolveServiceCategoryId,
} from './utils/categoryUtils';
import {
  computeUnreadCount,
  getReadNotificationIds,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './utils/customerNotificationStorage';
import { fetchLiveBuildFingerprint, shouldReloadForServerBuild } from './utils/liveSync';
import {
  clearActiveOrderConfirmation,
  DEFAULT_CONFIRM_REDIRECT_SECONDS,
  loadActiveOrderConfirmation,
  saveActiveOrderConfirmation,
} from './utils/orderConfirmationSession';
import { filterCustomerVisiblePromoOffers } from './utils/promoOfferUtils';
import { buildAiThemeCssVariables } from './utils/aiDesignTheme';
import { hasActiveBackgroundCustomization } from './utils/iconBackgroundUtils';

declare global {
  interface Window {
    handleAndroidBack?: () => boolean;
  }
}

const INITIAL_BOOT_ROUTE =
  typeof window === 'undefined'
    ? { initialView: 'home' as AppView, shouldNormalizeUrl: false, targetUrl: '/' }
    : resolveInitialBootView({
        pathname: window.location.pathname,
        hash: window.location.hash,
        search: window.location.search,
        basePath: import.meta.env.BASE_URL,
      });

const INITIAL_CONFIRMATION_BOOT =
  typeof window !== 'undefined' && window.location.hash.trim().toLowerCase() === '#confirm'
    ? loadActiveOrderConfirmation()
    : null;

const INITIAL_EFFECTIVE_VIEW: AppView = INITIAL_CONFIRMATION_BOOT
  ? 'confirm'
  : INITIAL_BOOT_ROUTE.initialView;

const INITIAL_SHOULD_NORMALIZE_URL = INITIAL_CONFIRMATION_BOOT
  ? false
  : INITIAL_BOOT_ROUTE.shouldNormalizeUrl;

function AppShell() {
  const { startLoading, stopLoading } = useLoading();
  const [activeView, setActiveView] = useState<AppView>(INITIAL_EFFECTIVE_VIEW);
  const [catalogBrowseMode, setCatalogBrowseMode] = useState<CatalogBrowseMode>('category');
  const [services, setServices] = useState<ServiceItem[]>(SEED_SERVICES);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory>(
    PLATFORM_CATEGORY_IDS.INSTAGRAM
  );
  const [detailService, setDetailService] = useState<ServiceItem | null>(null);
  const [selectedDetailServiceId, setSelectedDetailServiceId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseServiceIdFromHash(window.location.hash) : null
  );
  const [selectedOrderService, setSelectedOrderService] = useState<ServiceItem | null>(null);
  const [latestConfirmedOrder, setLatestConfirmedOrder] =
    useState<ConfirmedOrderSummary | null>(() => INITIAL_CONFIRMATION_BOOT?.summary ?? null);
  const [confirmCountdownInit, setConfirmCountdownInit] = useState<number>(
    () => INITIAL_CONFIRMATION_BOOT?.remainingSeconds ?? DEFAULT_CONFIRM_REDIRECT_SECONDS
  );
  const [orderSuccessToast, setOrderSuccessToast] =
    useState<ConfirmedOrderSummary | null>(null);

  const [trackingTargetOrderId, setTrackingTargetOrderId] = useState('');
  const [trackingTargetKey, setTrackingTargetKey] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [listenerEpoch, setListenerEpoch] = useState(0);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dynamicMenuItems, setDynamicMenuItems] = useState<DynamicMenuItem[]>([]);
  const [promoOffers, setPromoOffers] = useState<PromotionalOffer[]>([]);
  const [promoOffersLoading, setPromoOffersLoading] = useState(true);
  const [promoOffersError, setPromoOffersError] = useState<string | null>(null);
  const [focusedOfferId, setFocusedOfferId] = useState<string | null>(null);
  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() =>
    getReadNotificationIds()
  );
  const [isNotificationModalOpen, setIsNotificationModalOpen] = useState(false);
  const [isOffersModalOpen, setIsOffersModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [whatsappPanelOpen, setWhatsappPanelOpen] = useState(false);

  // Fullscreen Splash Screen state
  const [bootDataReady, setBootDataReady] = useState(false);
  const [showSplash, setShowSplash] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : !shouldSkipSplashAnimation(window.location.search)
  );
  const [splashExiting, setSplashExiting] = useState(false);
  const splashMountTimeRef = useRef<number>(Date.now());

  // Live WebView connection & pull-to-refresh state
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const initialBuildIdRef = useRef<string | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const viewStackRef = useRef<AppView[]>(
    activeView === 'home' ? ['home'] : ['home', activeView]
  );
  const hasCategoryContextRef = useRef(false);
  const skipNextPopCountRef = useRef(0);
  const skipPopResetTimerRef = useRef<number | null>(null);
  const pushedOverlayDepthRef = useRef(0);
  const inAppHistoryDepthRef = useRef<number>(0);
  const lastPopStateAtRef = useRef<number>(0);
  const lastPopStateHashRef = useRef<string>('');
  const backStepCooldownUntilRef = useRef(0);
  const drawerOpenRef = useRef(false);
  const logoutConfirmOpenRef = useRef(false);
  const whatsappPanelOpenRef = useRef(false);
  const notificationModalOpenRef = useRef(false);
  const offersModalOpenRef = useRef(false);
  const detailServiceRef = useRef<ServiceItem | null>(null);
  const adminBackHandlerRef = useRef<(() => boolean) | null>(null);
  const ordersBackHandlerRef = useRef<(() => boolean) | null>(null);
  const checkoutEpochRef = useRef(0);
  const activeViewRef = useRef<AppView>(activeView);
  activeViewRef.current = activeView;
  const selectedDetailServiceIdRef = useRef<string | null>(selectedDetailServiceId);
  selectedDetailServiceIdRef.current = selectedDetailServiceId;
  const selectedOrderServiceRef = useRef<ServiceItem | null>(selectedOrderService);
  selectedOrderServiceRef.current = selectedOrderService;
  const selectedCategoryRef = useRef<ServiceCategory>(selectedCategory);
  selectedCategoryRef.current = selectedCategory;
  const catalogBrowseModeRef = useRef<CatalogBrowseMode>(catalogBrowseMode);
  catalogBrowseModeRef.current = catalogBrowseMode;
  const servicesRef = useRef<ServiceItem[]>(services);
  servicesRef.current = services;
  const settingsRef = useRef<SiteSettings>(settings);
  settingsRef.current = settings;

  useEffect(() => {
    if (!orderSuccessToast) return undefined;
    const timer = window.setTimeout(() => {
      setOrderSuccessToast(null);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [orderSuccessToast]);

  const handleLockedPhotosUpdated = useCallback((nextLocks: PhotoLockMap) => {
    const normalized = normalizeLockedPhotosMap(nextLocks);
    setSettings((prev) => ({
      ...prev,
      lockedPhotos: normalized,
    }));
  }, []);

  // Subscribe live Firestore collections (services, site settings, notifications)
  useEffect(() => {
    setSyncError(null);
    const bootId = startLoading('Syncing Gurudev Studio...');
    let servicesReady = false;
    let settingsReady = false;
    let bootReleased = false;
    const releaseBoot = () => {
      if (!bootReleased && servicesReady && settingsReady) {
        bootReleased = true;
        setBootDataReady(true);
        stopLoading(bootId);
      }
    };
    const safetyTimer = window.setTimeout(() => {
      if (!bootReleased) {
        bootReleased = true;
        setBootDataReady(true);
        stopLoading(bootId);
      }
    }, 6000);

    const unsubServices = subscribeServices(
      (list) => {
        setServices(list);
        servicesReady = true;
        releaseBoot();
      },
      () => {
        servicesReady = true;
        releaseBoot();
        setSyncError('Live catalog connection interrupted. Tap Retry Sync to reconnect.');
      }
    );
    const unsubSettings = subscribeSiteSettings(
      (nextSettings) => {
        setSettings(nextSettings);
        const resolvedCacheLogo =
          nextSettings.splashScreenSettings?.logoUrl || nextSettings.splashLogoUrl || '';
        if (
          nextSettings.splashScreenSettings !== undefined ||
          typeof nextSettings.splashLogoUrl === 'string'
        ) {
          writeCachedSplashLogoUrl(resolvedCacheLogo);
        }
        settingsReady = true;
        releaseBoot();
      },
      () => {
        settingsReady = true;
        releaseBoot();
        setSyncError('Live settings connection interrupted. Tap Retry Sync to reconnect.');
      }
    );
    const unsubNotifications = subscribeNotifications(
      (list) => {
        setNotifications(list.filter((n) => n.enabled !== false));
      },
      () => {
        // Soft error handling
      }
    );
    const unsubMenuItems = subscribeMenuItems(
      (list) => {
        setDynamicMenuItems(list);
      },
      () => {
        // Soft error handling
      }
    );
    setPromoOffersLoading(true);
    setPromoOffersError(null);
    const unsubPromoOffers = subscribePromoOffers(
      (list) => {
        setPromoOffers(list);
        setPromoOffersLoading(false);
        setPromoOffersError(null);
      },
      (err) => {
        setPromoOffersLoading(false);
        setPromoOffersError(
          err?.message?.includes('permission')
            ? 'Offer permissions could not be verified. Please refresh.'
            : 'Live offers connection interrupted. Tap Retry Sync to reconnect.'
        );
      }
    );

    return () => {
      window.clearTimeout(safetyTimer);
      stopLoading(bootId);
      unsubServices();
      unsubSettings();
      unsubNotifications();
      unsubMenuItems();
      unsubPromoOffers();
    };
  }, [listenerEpoch, startLoading, stopLoading]);

  // Dismiss fullscreen Splash Screen smoothly once data is ready based on configured duration
  useEffect(() => {
    if (!showSplash) return undefined;
    if (settings.splashScreenSettings?.enabled === false) {
      setShowSplash(false);
      return undefined;
    }
    const targetDurationMs = Math.round((settings.splashScreenSettings?.durationSeconds ?? 1.5) * 1000);
    const elapsed = Date.now() - splashMountTimeRef.current;
    const waitMs = bootDataReady
      ? Math.max(0, targetDurationMs - elapsed)
      : Math.max(0, Math.max(1200, targetDurationMs) - elapsed);

    let unmountTimer = 0;
    const fadeTimer = window.setTimeout(() => {
      setSplashExiting(true);
      unmountTimer = window.setTimeout(() => {
        setShowSplash(false);
      }, 350);
    }, waitMs);

    return () => {
      window.clearTimeout(fadeTimer);
      if (unmountTimer) window.clearTimeout(unmountTimer);
    };
  }, [showSplash, bootDataReady, settings.splashScreenSettings?.durationSeconds, settings.splashScreenSettings?.enabled]);

  const unreadNotificationCount = computeUnreadCount(notifications, readNotificationIds);

  const pushOverlayHistoryEntry = useCallback((overlayName: string) => {
    if (typeof window === 'undefined') return;
    try {
      pushedOverlayDepthRef.current += 1;
      inAppHistoryDepthRef.current += 1;
      const curView = viewStackRef.current[viewStackRef.current.length - 1] || activeViewRef.current;
      window.history.pushState(
        {
          gdApp: true,
          gdDepth: inAppHistoryDepthRef.current,
          gdOverlay: overlayName,
          gdView: curView,
          gdOrderEpoch: checkoutEpochRef.current,
          gdCatalogMode: catalogBrowseModeRef.current,
          gdCategory: selectedCategoryRef.current,
          gdServiceId: selectedDetailServiceIdRef.current || selectedOrderServiceRef.current?.id || undefined,
        },
        '',
        window.location.href
      );
    } catch {
      // Ignore history push errors in restricted contexts
    }
  }, []);

  const popOverlayHistoryIfNeeded = useCallback(() => {
    if (typeof window === 'undefined' || pushedOverlayDepthRef.current <= 0) return;
    pushedOverlayDepthRef.current -= 1;
    inAppHistoryDepthRef.current = Math.max(0, inAppHistoryDepthRef.current - 1);
    skipNextPopCountRef.current += 1;
    if (skipPopResetTimerRef.current !== null) {
      window.clearTimeout(skipPopResetTimerRef.current);
    }
    // Safety release so a suppressed overlay pop never swallows a later real Back tap
    skipPopResetTimerRef.current = window.setTimeout(() => {
      skipNextPopCountRef.current = 0;
      skipPopResetTimerRef.current = null;
    }, 350);
    try {
      window.history.back();
    } catch {
      skipNextPopCountRef.current = Math.max(0, skipNextPopCountRef.current - 1);
      if (skipPopResetTimerRef.current !== null) {
        window.clearTimeout(skipPopResetTimerRef.current);
        skipPopResetTimerRef.current = null;
      }
    }
  }, []);

  const handleOpenNotificationModal = useCallback(() => {
    if (notificationModalOpenRef.current) return;
    notificationModalOpenRef.current = true;
    setIsNotificationModalOpen(true);
    pushOverlayHistoryEntry('notifications');
  }, [pushOverlayHistoryEntry]);

  const handleCloseNotificationModal = useCallback(() => {
    if (!notificationModalOpenRef.current) return;
    notificationModalOpenRef.current = false;
    setIsNotificationModalOpen(false);
    popOverlayHistoryIfNeeded();
  }, [popOverlayHistoryIfNeeded]);

  const handleOpenOffersModal = useCallback(
    (offerId?: string | null) => {
      setFocusedOfferId(typeof offerId === 'string' && offerId.trim() ? offerId.trim() : null);
      if (offersModalOpenRef.current) return;
      offersModalOpenRef.current = true;
      setIsOffersModalOpen(true);
      pushOverlayHistoryEntry('offersModal');
    },
    [pushOverlayHistoryEntry]
  );

  const handleCloseOffersModal = useCallback(() => {
    if (!offersModalOpenRef.current) return;
    offersModalOpenRef.current = false;
    setIsOffersModalOpen(false);
    setFocusedOfferId(null);
    popOverlayHistoryIfNeeded();
  }, [popOverlayHistoryIfNeeded]);

  const handleOpenDetailService = useCallback(
    (svc: ServiceItem) => {
      const wasOpen = Boolean(detailServiceRef.current);
      detailServiceRef.current = svc;
      setDetailService(svc);
      if (!wasOpen) {
        pushOverlayHistoryEntry('serviceDetail');
      }
    },
    [pushOverlayHistoryEntry]
  );

  const handleCloseDetailService = useCallback(() => {
    if (!detailServiceRef.current) return;
    detailServiceRef.current = null;
    setDetailService(null);
    popOverlayHistoryIfNeeded();
  }, [popOverlayHistoryIfNeeded]);

  const handleDrawerOpenChange = useCallback(
    (nextOpen: boolean) => {
      const prev = drawerOpenRef.current;
      if (nextOpen === prev) return;
      drawerOpenRef.current = nextOpen;
      setDrawerOpen(nextOpen);
      if (nextOpen) {
        pushOverlayHistoryEntry('drawer');
      } else {
        popOverlayHistoryIfNeeded();
      }
    },
    [pushOverlayHistoryEntry, popOverlayHistoryIfNeeded]
  );

  const handleLogoutConfirmOpenChange = useCallback(
    (nextOpen: boolean) => {
      const prev = logoutConfirmOpenRef.current;
      if (nextOpen === prev) return;
      logoutConfirmOpenRef.current = nextOpen;
      setLogoutConfirmOpen(nextOpen);
      if (nextOpen) {
        pushOverlayHistoryEntry('logoutConfirm');
      } else {
        popOverlayHistoryIfNeeded();
      }
    },
    [pushOverlayHistoryEntry, popOverlayHistoryIfNeeded]
  );

  const handleWhatsappPanelOpenChange = useCallback(
    (nextOpen: boolean) => {
      const prev = whatsappPanelOpenRef.current;
      if (nextOpen === prev) return;
      whatsappPanelOpenRef.current = nextOpen;
      setWhatsappPanelOpen(nextOpen);
      if (nextOpen) {
        pushOverlayHistoryEntry('whatsappPanel');
      } else {
        popOverlayHistoryIfNeeded();
      }
    },
    [pushOverlayHistoryEntry, popOverlayHistoryIfNeeded]
  );


  const handleMarkAllNotificationsAsRead = useCallback(() => {
    const updated = markAllNotificationsAsRead(notifications.map((n) => n.id));
    setReadNotificationIds(new Set(updated));
  }, [notifications]);

  const handleMarkSingleNotificationAsRead = useCallback((id: string) => {
    const updated = markNotificationAsRead(id);
    setReadNotificationIds(new Set(updated));
  }, []);

  // Silent live-build check (auto-reloads WebView when website deployment changes and safe to reload)
  const checkAndSyncLiveWebsite = useCallback(
    async (forceReloadIfUnchanged = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setListenerEpoch((e) => e + 1);
      const latest = await fetchLiveBuildFingerprint();
      if (!initialBuildIdRef.current && latest) {
        initialBuildIdRef.current = latest;
        if (forceReloadIfUnchanged) {
          setIsRefreshing(false);
        }
        return;
      }
      const isMidCheckout = activeView === 'payment' || activeView === 'order-form';
      if (shouldReloadForServerBuild(initialBuildIdRef.current, latest) && !isMidCheckout) {
        window.location.reload();
        return;
      }
      if (forceReloadIfUnchanged && !isMidCheckout) {
        window.location.reload();
      }
    },
    [activeView]
  );

  useEffect(() => {
    void fetchLiveBuildFingerprint().then((fp) => {
      if (fp && !initialBuildIdRef.current) {
        initialBuildIdRef.current = fp;
      }
    });

    const handleOnline = () => {
      setIsOnline(true);
      setSyncError(null);
      void checkAndSyncLiveWebsite(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkAndSyncLiveWebsite(false);
      }
    };

    const handleHashChange = () => {
      // Ignore only the duplicate hashchange emitted for the exact popstate we just handled
      if (
        Date.now() - lastPopStateAtRef.current < 260 &&
        window.location.hash === lastPopStateHashRef.current
      ) {
        return;
      }
      const rawView = parseAppViewFromLocation(window.location.pathname, window.location.hash);
      const stateObj =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : null;
      const isTaggedInApp = isInAppHistoryState(stateObj);
      const nextView = resolveSafeHistoryView({
        targetView: rawView,
        stateOrderEpoch: stateObj?.gdOrderEpoch,
        currentOrderEpoch: checkoutEpochRef.current,
      });
      if (nextView !== rawView) {
        navigateToRef.current('home', { historyMode: 'replace' });
        return;
      }
      const hashServiceId =
        nextView === 'service-detail'
          ? (typeof stateObj?.gdServiceId === 'string' && stateObj.gdServiceId.trim()
              ? stateObj.gdServiceId.trim()
              : parseServiceIdFromHash(window.location.hash))
          : null;
      const stateCategory =
        typeof stateObj?.gdCategory === 'string'
          ? (stateObj.gdCategory as ServiceCategory)
          : undefined;
      const stateCatalogMode =
        typeof stateObj?.gdCatalogMode === 'string'
          ? (stateObj.gdCatalogMode as CatalogBrowseMode)
          : undefined;

      if (!isTaggedInApp) {
        // Direct URL/hash entry inside active tab: hydrate cleanly instead of bouncing to Home
        navigateToRef.current(nextView, {
          historyMode: 'replace',
          category: stateCategory,
          catalogMode: stateCatalogMode,
          serviceId: hashServiceId || undefined,
        });
        return;
      }
      if (hashServiceId) {
        setSelectedDetailServiceId(hashServiceId);
      }
      if (stateCategory) {
        setSelectedCategory(stateCategory);
      }
      if (stateCatalogMode) {
        setCatalogBrowseMode(stateCatalogMode);
      }
      if (nextView === 'services' || nextView === 'service-detail') {
        hasCategoryContextRef.current = true;
      }
      viewStackRef.current = pushViewHistoryStack(viewStackRef.current, nextView);
      setActiveView(nextView);
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const resetView = resolveReopenResetView(activeViewRef.current);
      if (resetView === 'home') {
        setSelectedOrderService(null);
        setSelectedDetailServiceId(null);
        setSelectedPromoCode('');
        setLatestConfirmedOrder(null);
        setOrderSuccessToast(null);
        hasCategoryContextRef.current = false;
        viewStackRef.current = ['home'];
        inAppHistoryDepthRef.current = 0;
        navigateToRef.current('home', { historyMode: 'replace' });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkAndSyncLiveWebsite(false);
      }
    }, 60_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [checkAndSyncLiveWebsite]);

  // Mobile / WebView Pull-to-Refresh gesture (without clearing WebView cache or form storage)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 0 && !detailService && !isRefreshing && e.touches.length === 1) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || window.scrollY > 0) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 12) {
      setPullDistance(Math.min(88, Math.round(delta * 0.45)));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    const triggered = pullDistance >= 56;
    touchStartYRef.current = null;
    setPullDistance(0);
    if (triggered && navigator.onLine) {
      setIsRefreshing(true);
      void checkAndSyncLiveWebsite(true).finally(() => {
        setTimeout(() => setIsRefreshing(false), 600);
      });
    }
  };

  const navigateTo = useCallback(
    (
      view: AppView,
      options?: {
        catalogMode?: CatalogBrowseMode;
        category?: ServiceCategory;
        serviceId?: string;
        scrollToCategories?: boolean;
        historyMode?: 'push' | 'replace' | 'none';
      }
    ) => {
      // Clear any previous back-tap cooldown once a transition executes so rapid step-back never feels stuck
      backStepCooldownUntilRef.current = 0;

      // Close open overlays cleanly before transitioning without firing competing async history.back() calls
      if (logoutConfirmOpenRef.current) {
        logoutConfirmOpenRef.current = false;
        setLogoutConfirmOpen(false);
      }
      if (drawerOpenRef.current) {
        drawerOpenRef.current = false;
        setDrawerOpen(false);
      }
      if (notificationModalOpenRef.current) {
        notificationModalOpenRef.current = false;
        setIsNotificationModalOpen(false);
      }
      if (offersModalOpenRef.current) {
        offersModalOpenRef.current = false;
        setIsOffersModalOpen(false);
      }
      if (whatsappPanelOpenRef.current) {
        whatsappPanelOpenRef.current = false;
        setWhatsappPanelOpen(false);
      }
      if (detailServiceRef.current) {
        detailServiceRef.current = null;
        setDetailService(null);
      }

      const nextCategory = options?.category ?? selectedCategoryRef.current;
      if (options?.category) {
        selectedCategoryRef.current = options.category;
        setSelectedCategory(options.category);
      }

      const nextCatalogMode =
        options?.catalogMode ?? (view === 'home' ? 'category' : catalogBrowseModeRef.current);
      if (options?.catalogMode) {
        catalogBrowseModeRef.current = options.catalogMode;
        setCatalogBrowseMode(options.catalogMode);
      } else if (view === 'home') {
        catalogBrowseModeRef.current = 'category';
        setCatalogBrowseMode('category');
      }

      const effectiveServiceId =
        options?.serviceId ??
        selectedDetailServiceIdRef.current ??
        selectedOrderServiceRef.current?.id ??
        '';

      if (options?.serviceId) {
        selectedDetailServiceIdRef.current = options.serviceId;
        setSelectedDetailServiceId(options.serviceId);
      }

      if (activeViewRef.current === 'confirm' && view !== 'confirm') {
        clearActiveOrderConfirmation();
      }
      if (view === 'services' || view === 'service-detail') {
        hasCategoryContextRef.current = true;
      } else if (view === 'home') {
        hasCategoryContextRef.current = false;
        selectedOrderServiceRef.current = null;
        selectedDetailServiceIdRef.current = null;
        setSelectedOrderService(null);
        setSelectedDetailServiceId(null);
        setSelectedPromoCode('');
      }

      const effectiveRequestedMode =
        options?.historyMode ??
        (view === 'home' && activeViewRef.current === 'home' ? 'replace' : 'push');

      viewStackRef.current = pushViewHistoryStack(viewStackRef.current, view);
      activeViewRef.current = view;
      setActiveView(view);

      const transition = resolveNavigationHistoryTransition(
        pushedOverlayDepthRef.current,
        effectiveRequestedMode
      );
      if (transition.consumedOverlayDepth > 0) {
        pushedOverlayDepthRef.current = Math.max(
          0,
          pushedOverlayDepthRef.current - transition.consumedOverlayDepth
        );
      }

      if (typeof window !== 'undefined' && transition.mode !== 'none') {
        const mode = transition.mode;
        if (mode === 'push') {
          inAppHistoryDepthRef.current += 1;
        }
        const nextHash =
          view === 'service-detail' && effectiveServiceId
            ? buildServiceDetailHash(effectiveServiceId)
            : getHashForAppView(view);
        const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
        const statePayload = {
          gdApp: true,
          gdDepth: inAppHistoryDepthRef.current,
          gdView: view,
          gdOrderEpoch: checkoutEpochRef.current,
          gdCatalogMode: nextCatalogMode,
          gdCategory: nextCategory,
          gdServiceId:
            view === 'service-detail' ||
            view === 'order-form' ||
            view === 'payment'
              ? effectiveServiceId || undefined
              : undefined,
        };
        try {
          if (mode === 'replace') {
            window.history.replaceState(statePayload, '', nextUrl);
          } else {
            window.history.pushState(statePayload, '', nextUrl);
          }
        } catch {
          // Ignore restricted history API calls
        }
      }

      if (options?.scrollToCategories) {
        window.setTimeout(() => {
          const el = document.getElementById('categories-heading');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }, 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    []
  );

  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;

  // Android WebView & Browser Back-Button Navigation
  const performAndroidBackStep = useCallback(
    (fromPopState = false, poppedState: unknown = null): boolean => {
      const topOverlay = resolveTopOverlayToClose({
        logoutConfirmOpen: logoutConfirmOpenRef.current || logoutConfirmOpen,
        drawerOpen: drawerOpenRef.current || drawerOpen,
        serviceDetailOpen: Boolean(detailServiceRef.current || detailService),
        notificationsOpen: notificationModalOpenRef.current || isNotificationModalOpen,
        offersModalOpen: offersModalOpenRef.current || isOffersModalOpen,
        whatsappPanelOpen: whatsappPanelOpenRef.current || whatsappPanelOpen,
      });

      if (topOverlay === 'logoutConfirm') {
        logoutConfirmOpenRef.current = false;
        setLogoutConfirmOpen(false);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }
      if (topOverlay === 'drawer') {
        drawerOpenRef.current = false;
        setDrawerOpen(false);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }
      if (topOverlay === 'serviceDetail') {
        detailServiceRef.current = null;
        setDetailService(null);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }
      if (topOverlay === 'notifications') {
        notificationModalOpenRef.current = false;
        setIsNotificationModalOpen(false);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }
      if (topOverlay === 'offersModal') {
        offersModalOpenRef.current = false;
        setIsOffersModalOpen(false);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }
      if (topOverlay === 'whatsappPanel') {
        whatsappPanelOpenRef.current = false;
        setWhatsappPanelOpen(false);
        if (fromPopState) {
          pushedOverlayDepthRef.current = Math.max(0, pushedOverlayDepthRef.current - 1);
        } else {
          popOverlayHistoryIfNeeded();
        }
        return true;
      }

      if (!fromPopState && activeView === 'admin' && adminBackHandlerRef.current?.()) {
        return true;
      }

      if (!fromPopState && activeView === 'my-orders' && ordersBackHandlerRef.current?.()) {
        return true;
      }

      if (fromPopState) {
        const locationView =
          typeof window !== 'undefined'
            ? parseAppViewFromLocation(window.location.pathname, window.location.hash)
            : 'home';
        const rawTargetView = resolvePoppedAppView(poppedState, locationView);
        const stateObj =
          poppedState && typeof poppedState === 'object'
            ? (poppedState as Record<string, unknown>)
            : null;
        const targetView = resolveSafeHistoryView({
          targetView: rawTargetView,
          stateOrderEpoch: stateObj?.gdOrderEpoch,
          currentOrderEpoch: checkoutEpochRef.current,
        });
        const clampedToHome = targetView !== rawTargetView;
        const poppedCatalogMode =
          !clampedToHome && stateObj?.gdApp === true && typeof stateObj.gdCatalogMode === 'string'
            ? (stateObj.gdCatalogMode as CatalogBrowseMode)
            : undefined;
        const poppedCategory =
          !clampedToHome && stateObj?.gdApp === true && typeof stateObj.gdCategory === 'string'
            ? (stateObj.gdCategory as ServiceCategory)
            : undefined;
        const poppedServiceId =
          !clampedToHome && stateObj?.gdApp === true && typeof stateObj.gdServiceId === 'string' && stateObj.gdServiceId.trim()
            ? stateObj.gdServiceId.trim()
            : typeof window !== 'undefined'
              ? parseServiceIdFromHash(window.location.hash) || undefined
              : undefined;
        if (targetView === 'home') {
          viewStackRef.current = ['home'];
          if (clampedToHome) {
            inAppHistoryDepthRef.current = 0;
          }
        } else if (
          viewStackRef.current.length >= 2 &&
          viewStackRef.current[viewStackRef.current.length - 2] === targetView
        ) {
          viewStackRef.current = viewStackRef.current.slice(0, -1);
        } else {
          viewStackRef.current = pushViewHistoryStack(viewStackRef.current, targetView);
        }

        navigateTo(targetView, {
          historyMode: clampedToHome ? 'replace' : 'none',
          catalogMode: poppedCatalogMode,
          category: poppedCategory,
          serviceId: poppedServiceId,
        });
        return true;
      }

      const parentView = getParentBackView({
        activeView,
        hasCategoryContext: hasCategoryContextRef.current,
        viewStack: viewStackRef.current,
      });

      if (!parentView) {
        return false;
      }

      // If an in-app browser history entry exists AND matches an actual previous app state,
      // step back through browser history so UI Back, Header Back, and hardware Back stay in sync.
      if (
        typeof window !== 'undefined' &&
        canNavigateBackInsideApp(inAppHistoryDepthRef.current, window.history.state)
      ) {
        try {
          window.history.back();
          return true;
        } catch {
          // Fall through to safe in-app replacement
        }
      }

      // No previous in-app history entry (e.g., direct deep-link launch):
      // move safely inside the app to the exact parent view preserving service/package/category.
      if (viewStackRef.current.length > 1) {
        viewStackRef.current = viewStackRef.current.slice(0, -1);
      }
      navigateTo(parentView, {
        historyMode: 'replace',
        category: selectedCategoryRef.current,
        catalogMode: catalogBrowseModeRef.current,
        serviceId:
          selectedDetailServiceIdRef.current || selectedOrderServiceRef.current?.id || undefined,
      });
      return true;
    },
    [
      activeView,
      detailService,
      drawerOpen,
      isNotificationModalOpen,
      isOffersModalOpen,
      logoutConfirmOpen,
      navigateTo,
      popOverlayHistoryIfNeeded,
      whatsappPanelOpen,
    ]
  );

  // Always reset initial history entry cleanly to root depth (0) on load or refresh
  useEffect(() => {
    if (typeof window === 'undefined') return;
    inAppHistoryDepthRef.current = 0;
    try {
      window.history.replaceState(
        {
          gdApp: true,
          gdDepth: 0,
          gdView: INITIAL_EFFECTIVE_VIEW,
          gdOrderEpoch: checkoutEpochRef.current,
          gdCatalogMode: catalogBrowseModeRef.current,
          gdCategory: selectedCategoryRef.current,
          gdServiceId: selectedDetailServiceIdRef.current || undefined,
        },
        '',
        INITIAL_SHOULD_NORMALIZE_URL ? INITIAL_BOOT_ROUTE.targetUrl : window.location.href
      );
    } catch {
      // Ignore restricted history API calls
    }
  }, []);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      lastPopStateAtRef.current = Date.now();
      lastPopStateHashRef.current = window.location.hash;
      backStepCooldownUntilRef.current = 0;
      if (skipNextPopCountRef.current > 0) {
        skipNextPopCountRef.current -= 1;
        if (skipNextPopCountRef.current === 0 && skipPopResetTimerRef.current !== null) {
          window.clearTimeout(skipPopResetTimerRef.current);
          skipPopResetTimerRef.current = null;
        }
        return;
      }
      if (!isInAppHistoryState(event.state)) {
        const rawHash = window.location.hash;
        if (rawHash && rawHash !== '#') {
          const hashView = parseAppViewFromLocation(window.location.pathname, rawHash);
          const safeHashView = resolveSafeHistoryView({
            targetView: hashView,
            stateOrderEpoch: undefined,
            currentOrderEpoch: checkoutEpochRef.current,
          });
          const isMissingOrderContext =
            (safeHashView === 'payment' || safeHashView === 'order-form') &&
            !selectedOrderServiceRef.current;
          if (hashView !== 'home' && safeHashView === hashView && !isMissingOrderContext) {
            const hashServiceId =
              safeHashView === 'service-detail'
                ? parseServiceIdFromHash(rawHash) || undefined
                : undefined;
            inAppHistoryDepthRef.current = 0;
            if (safeHashView === 'services' || safeHashView === 'service-detail') {
              hasCategoryContextRef.current = true;
            }
            viewStackRef.current =
              safeHashView === 'service-detail'
                ? ['home', 'services', 'service-detail']
                : pushViewHistoryStack(['home'], safeHashView);
            navigateToRef.current(safeHashView, {
              historyMode: 'replace',
              category: selectedCategoryRef.current,
              catalogMode: catalogBrowseModeRef.current,
              serviceId: hashServiceId,
            });
            return;
          }
          if (safeHashView !== hashView || isMissingOrderContext) {
            inAppHistoryDepthRef.current = 0;
            viewStackRef.current = ['home'];
            navigateToRef.current('home', { historyMode: 'replace' });
            return;
          }
        }
        // Stay safely inside app when popped past root entry
        inAppHistoryDepthRef.current = 0;
        const fallbackParent = getParentBackView({
          activeView: activeViewRef.current,
          hasCategoryContext: hasCategoryContextRef.current,
          viewStack: viewStackRef.current,
        });
        navigateToRef.current(fallbackParent || 'home', {
          historyMode: 'replace',
          category: selectedCategoryRef.current,
          catalogMode: catalogBrowseModeRef.current,
          serviceId:
            selectedDetailServiceIdRef.current || selectedOrderServiceRef.current?.id || undefined,
        });
        return;
      }
      const nextDepth = readInAppHistoryDepth(event.state);
      if (nextDepth !== null) {
        inAppHistoryDepthRef.current = nextDepth;
      } else {
        inAppHistoryDepthRef.current = Math.max(0, inAppHistoryDepthRef.current - 1);
      }
      performAndroidBackStep(true, event.state);
    };

    window.addEventListener('popstate', onPopState);
    window.handleAndroidBack = () => performAndroidBackStep(false);

    return () => {
      window.removeEventListener('popstate', onPopState);
      if (window.handleAndroidBack) {
        delete window.handleAndroidBack;
      }
      if (skipPopResetTimerRef.current !== null) {
        window.clearTimeout(skipPopResetTimerRef.current);
        skipPopResetTimerRef.current = null;
      }
    };
  }, [performAndroidBackStep]);

  const handleBackButtonClick = useCallback(() => {
    const now = Date.now();
    if (now < backStepCooldownUntilRef.current) return;
    backStepCooldownUntilRef.current = now + 180;
    performAndroidBackStep(false);
  }, [performAndroidBackStep]);

  const handleSelectCategory = (category: ServiceCategory) => {
    selectedCategoryRef.current = category;
    catalogBrowseModeRef.current = 'category';
    setSelectedCategory(category);
    setCatalogBrowseMode('category');
    hasCategoryContextRef.current = true;
    navigateTo('services', { catalogMode: 'category', category });
  };

  const handleSelectMenuDestination = (view: AppView, category?: ServiceCategory | 'ALL') => {
    if (category && category !== 'ALL') {
      selectedCategoryRef.current = category;
      setSelectedCategory(category);
      navigateTo(view, { category });
      return;
    }
    if (view === 'services') {
      navigateTo('home');
      return;
    }
    navigateTo(view);
  };

  const handleStartOrder = (service: ServiceItem) => {
    selectedOrderServiceRef.current = service;
    selectedDetailServiceIdRef.current = service.id;
    setSelectedOrderService(service);
    setSelectedDetailServiceId(service.id);
    navigateTo('order-form', { serviceId: service.id });
  };

  const handleOpenServiceDetailsPage = (service: ServiceItem) => {
    selectedDetailServiceIdRef.current = service.id;
    selectedOrderServiceRef.current = service;
    setSelectedDetailServiceId(service.id);
    setSelectedOrderService(service);
    navigateTo('service-detail', { serviceId: service.id });
  };

  const handleOrderConfirmed = (summary: ConfirmedOrderSummary) => {
    if (summary.orderId) setTrackingTargetOrderId(summary.orderId);
    if (summary.trackingKey) setTrackingTargetKey(summary.trackingKey);
    checkoutEpochRef.current += 1;
    setSelectedOrderService(null);
    setSelectedDetailServiceId(null);
    setSelectedPromoCode('');
    saveActiveOrderConfirmation(summary, DEFAULT_CONFIRM_REDIRECT_SECONDS);
    setConfirmCountdownInit(DEFAULT_CONFIRM_REDIRECT_SECONDS);
    setLatestConfirmedOrder(summary);
    setOrderSuccessToast(null);
    hasCategoryContextRef.current = false;
    viewStackRef.current = ['home', 'confirm'];
    inAppHistoryDepthRef.current = 0;
    navigateTo('confirm', { historyMode: 'replace' });
  };

  const handleGoToMyOrders = (targetOrderId?: string, targetTrackingKey?: string) => {
    clearActiveOrderConfirmation();
    setLatestConfirmedOrder(null);
    if (targetOrderId) {
      setTrackingTargetOrderId(targetOrderId);
    }
    if (targetTrackingKey) {
      setTrackingTargetKey(targetTrackingKey);
    }
    navigateTo('my-orders');
  };

  const handleStartNewOrder = () => {
    clearActiveOrderConfirmation();
    setLatestConfirmedOrder(null);
    setSelectedOrderService(null);
    setSelectedDetailServiceId(null);
    setSelectedPromoCode('');
    navigateTo('home');
  };



  const servicesForDisplay = useMemo(() => {
    const normalized = services.map((s) =>
      normalizeServiceRecord(s, settings, settings.categories)
    );
    if (settings.videoEditingSeeded) return normalized;
    const hasAnyVideoEditing = normalized.some(
      (s) =>
        resolveServiceCategoryId(s, settings.categories) ===
        PLATFORM_CATEGORY_IDS.VIDEO_EDITING
    );
    if (hasAnyVideoEditing) return normalized;
    const initialVideoServices = SEED_SERVICES.filter(
      (s) => s.categoryId === PLATFORM_CATEGORY_IDS.VIDEO_EDITING
    ).map((s) => normalizeServiceRecord(s, settings, settings.categories));
    return [...normalized, ...initialVideoServices];
  }, [services, settings]);

  const activePromoOffers = useMemo(
    () => filterCustomerVisiblePromoOffers(promoOffers),
    [promoOffers]
  );

  const enabledCount = servicesForDisplay.filter((s) => s.enabled && s.isActive !== false).length;
  const liveDetailService = detailService
    ? servicesForDisplay.find((s) => s.id === detailService.id) || detailService
    : null;
  const liveDetailPageService = useMemo(() => {
    const idToFind =
      selectedDetailServiceId ||
      (typeof window !== 'undefined' ? parseServiceIdFromHash(window.location.hash) : null) ||
      selectedOrderService?.id ||
      null;
    if (!idToFind) return null;
    return servicesForDisplay.find((s) => s.id === idToFind) || null;
  }, [selectedDetailServiceId, selectedOrderService?.id, servicesForDisplay]);
  const liveSelectedOrderService = selectedOrderService
    ? servicesForDisplay.find((s) => s.id === selectedOrderService.id) || selectedOrderService
    : null;

  const isGradientSelectionView =
    activeView === 'services' ||
    activeView === 'service-detail';

  const isAiThemeActive =
    activeView !== 'admin' &&
    Boolean(settings.aiDesignTheme?.enabled);
  const aiThemeCssVars = useMemo(
    () =>
      isAiThemeActive
        ? (buildAiThemeCssVariables(settings.aiDesignTheme) as React.CSSProperties)
        : undefined,
    [isAiThemeActive, settings.aiDesignTheme]
  );

  const isCustomFontActive =
    activeView !== 'admin' &&
    hasActiveCustomFontOverrides(settings.fontSettings, activeView);
  const customFontCssVars = useMemo(
    () =>
      isCustomFontActive
        ? (buildCustomFontCssVariables(settings.fontSettings, activeView) as React.CSSProperties)
        : undefined,
    [isCustomFontActive, settings.fontSettings, activeView]
  );
  const combinedRootStyle = useMemo(
    () =>
      aiThemeCssVars || customFontCssVars
        ? ({ ...aiThemeCssVars, ...customFontCssVars } as React.CSSProperties)
        : undefined,
    [aiThemeCssVars, customFontCssVars]
  );
  const activeFontPageKey =
    activeView !== 'admin' ? mapAppViewToFontPageKey(activeView) || undefined : undefined;

  const isCustomBackgroundActive =
    activeView !== 'admin' &&
    hasActiveBackgroundCustomization(settings.iconBackgroundSettings?.background);

  return (
    <ErrorBoundary>
      <IconCustomizationProvider value={settings.iconBackgroundSettings}>
        <CustomFontStyleInjector
          fontSettings={settings.fontSettings}
          includeAllForPreview={activeView === 'admin'}
        />
        {showSplash && <SplashScreen settings={settings} exiting={splashExiting} />}
        <GlobalLoader isDarkRoute={false} />
        <div
          data-ai-theme={isAiThemeActive ? 'active' : undefined}
          data-gd-fonts={isCustomFontActive ? 'active' : undefined}
          data-gd-page={activeFontPageKey}
          data-custom-bg={isCustomBackgroundActive ? 'active' : undefined}
          style={combinedRootStyle}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className={`min-h-screen flex flex-col overflow-x-clip text-[#000000] transition-colors duration-300 relative ${
            isCustomBackgroundActive
              ? 'bg-transparent'
              : isGradientSelectionView
                ? 'bg-gradient-to-b from-[#F4F8FF] via-[#BDD3FF] to-[#6B95FF]'
                : 'bg-gradient-to-b from-[#EEF4FF] via-[#CEDFFF] to-[#7BA5FF]'
          }`}
        >
          {activeView !== 'admin' && (
            <GlobalBackgroundLayer
              background={settings.iconBackgroundSettings?.background}
              isGradientSelectionView={isGradientSelectionView}
            />
          )}
        {activeView !== 'admin' && (
          <Header
            activeView={activeView}
            settings={settings}
            dynamicMenuItems={dynamicMenuItems}
            unreadNotificationCount={unreadNotificationCount}
            activeOffersCount={activePromoOffers.length}
            drawerOpen={drawerOpen}
            onDrawerOpenChange={handleDrawerOpenChange}
            logoutConfirmOpen={logoutConfirmOpen}
            onLogoutConfirmOpenChange={handleLogoutConfirmOpenChange}
            onNavigate={(view) => {
              if (view === 'order-form') {
                setSelectedOrderService(null);
              }
              navigateTo(view);
            }}
            onCreateNewOrder={() => {
              setSelectedOrderService(null);
              navigateTo('home', { scrollToCategories: true });
            }}
            onBack={handleBackButtonClick}
            onSelectMenuDestination={handleSelectMenuDestination}
            onOpenNotifications={handleOpenNotificationModal}
            onOpenOffers={handleOpenOffersModal}
          />
        )}

        {/* Pull-to-refresh indicator */}
        {(pullDistance > 16 || isRefreshing) && (
          <div
            aria-live="polite"
            className="max-w-7xl mx-auto px-4 sm:px-6 pt-3 flex justify-center"
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl bg-white border border-[#4975B9]/40 shadow-md text-xs font-semibold text-[#000000]">
              <RefreshCw
                className={`w-[18px] h-[18px] text-[#4975B9] ${isRefreshing ? 'gd-svg-blink-glow' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isRefreshing
                  ? 'Refreshing live website...'
                  : pullDistance >= 56
                    ? 'Release to refresh'
                    : 'Pull down to refresh'}
              </span>
            </div>
          </div>
        )}

        <main className={`relative z-10 flex-1 min-w-0 ${activeView === 'admin' ? '' : 'pt-4 sm:pt-6 pb-24 md:pb-10'}`}>
          {/* Graceful Internet Disconnection Banner (auto-reloads when connection returns) */}
          {!isOnline && (
            <div
              role="alert"
              data-testid="offline-banner"
              className="max-w-5xl mx-auto px-4 sm:px-6 mb-4"
            >
              <div className="rounded-2xl bg-white border border-[#4975B9]/40 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#000000] shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <WifiOff className="w-5 h-5 text-[#4975B9] shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                  <span>
                    No internet connection. Live website will reload automatically when your connection returns.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void checkAndSyncLiveWebsite(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#4975B9] hover:bg-[#3A63A4] active:scale-95 text-white font-bold text-xs cursor-pointer shrink-0 transition-all shadow-sm"
                >
                  Retry
                </button>
              </div>
            </div>
          )}

          {syncError && isOnline && (
            <div
              role="alert"
              className="max-w-5xl mx-auto px-4 sm:px-6 mb-4"
            >
              <div className="rounded-2xl bg-white border border-[#4975B9]/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#000000] shadow-sm">
                <span>{syncError}</span>
                <button
                  type="button"
                  onClick={() => void checkAndSyncLiveWebsite(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#4975B9] hover:bg-[#3A63A4] active:scale-95 text-white font-bold text-xs cursor-pointer shrink-0 transition-all shadow-sm"
                >
                  Retry Sync
                </button>
              </div>
            </div>
          )}

          {/* Non-blocking order placement toast on Home Screen (never stored across sessions/refreshes) */}
          {activeView === 'home' && orderSuccessToast && (
            <div
              role="status"
              aria-live="polite"
              data-testid="home-order-success-toast"
              className="max-w-5xl mx-auto px-4 sm:px-6 mb-4"
            >
              <div className="rounded-2xl bg-white border-2 border-[#41D181] px-4 py-3 flex items-center justify-between gap-3 shadow-[0_8px_24px_rgba(18,27,48,0.12)]">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[#41D181] text-[#000000] inline-flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display font-extrabold text-xs sm:text-sm text-[#121B30] truncate">
                      Order Placed Successfully ({orderSuccessToast.orderId})
                    </p>
                    <p className="text-[11px] sm:text-xs text-slate-600 truncate">
                      Saved in My Orders for live tracking anytime.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderSuccessToast(null);
                      handleGoToMyOrders(orderSuccessToast.orderId, orderSuccessToast.trackingKey);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#121B30] hover:bg-[#1E2E52] text-white text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    My Orders
                  </button>
                  <button
                    type="button"
                    aria-label="Dismiss order notification"
                    onClick={() => setOrderSuccessToast(null)}
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* HOME SCREEN = MAIN SERVICE CATEGORIES & WHATSAPP COMMUNITY */}
          {activeView === 'home' && (
            <HeroSection
              settings={settings}
              notifications={notifications}
              promoOffers={activePromoOffers}
              promoOffersLoading={promoOffersLoading}
              promoOffersError={promoOffersError}
              readIds={readNotificationIds}
              onSelectCategory={handleSelectCategory}
              onOpenNotifications={handleOpenNotificationModal}
              onOpenOffers={() => handleOpenOffersModal(null)}
              onOpenOfferDetails={(offer) => handleOpenOffersModal(offer.id)}
              onRetryOffers={() => setListenerEpoch((e) => e + 1)}
              onMarkAsRead={handleMarkSingleNotificationAsRead}
              onOpenHistory={() => navigateTo('my-orders')}
              onCreateOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home', { scrollToCategories: true });
              }}
            />
          )}

          {/* PROFILE PAGE (CUSTOMER PROFILE + OFFICIAL OWNER CARD) */}
          {activeView === 'profile' && (
            <ProfilePage
              settings={settings}
              onNavigate={navigateTo}
            />
          )}

          {/* STEP 2: SIMPLIFIED SELECT SERVICE PAGE (ONLY BACK BUTTON + SERVICE CARDS) */}
          {activeView === 'services' && (
            <div key="view-services" className="gd-view-enter">
              <ServicesSection
                services={servicesForDisplay}
                settings={settings}
                selectedCategory={selectedCategory}
                browseMode={catalogBrowseMode}
                onBack={handleBackButtonClick}
                onBackToHome={() => navigateTo('home')}
                onSelectService={handleOpenServiceDetailsPage}
                onOrderService={(svc) => handleStartOrder(svc)}
              />
            </div>
          )}

          {/* STEP 3: DEDICATED DYNAMIC SERVICE DETAILS PAGE */}
          {activeView === 'service-detail' && (
            <div key={`view-service-detail-${selectedDetailServiceId || 'none'}`} className="gd-view-enter">
              <ServiceDetailsPage
                service={liveDetailPageService}
                settings={settings}
                onBack={handleBackButtonClick}
                onBookNow={(svc: ServiceItem) => handleStartOrder(svc)}
              />
            </div>
          )}

          {/* STEP 4: ORDER FORM & PAYMENT SCREEN (kept mounted across both steps to preserve form/files) */}
          {(activeView === 'order-form' || activeView === 'payment') && (
            <div key="view-order-flow" className="gd-view-enter">
              <OrderAndPaymentPage
                step={activeView === 'payment' ? 'payment' : 'order-form'}
                selectedService={liveSelectedOrderService}
                services={servicesForDisplay}
                settings={settings}
                activePromoOffers={activePromoOffers}
                initialPromoCode={selectedPromoCode}
                onBackToServices={handleBackButtonClick}
                onProceedToPayment={() => navigateTo('payment')}
                onBackToOrderForm={handleBackButtonClick}
                onOrderConfirmed={handleOrderConfirmed}
              />
            </div>
          )}

          {/* ORDER CONFIRMATION SCREEN */}
          {activeView === 'confirm' && (
            <div key="view-confirm" className="gd-view-enter">
              <ConfirmOrderPage
                latestOrder={latestConfirmedOrder}
                initialCountdownSeconds={confirmCountdownInit}
                settings={settings}
                onGoToMyOrders={handleGoToMyOrders}
                onNewOrder={handleStartNewOrder}
              />
            </div>
          )}

          {/* LIVE ORDER TRACKING */}
          {activeView === 'my-orders' && (
            <div key="view-my-orders" className="gd-view-enter">
              <OrderTrackingSection
                initialOrderId={trackingTargetOrderId}
                initialTrackingKey={trackingTargetKey}
                settings={settings}
                services={servicesForDisplay}
                backHandlerRef={ordersBackHandlerRef}
                onCreateOrder={() => {
                  setSelectedOrderService(null);
                  navigateTo('home', { scrollToCategories: true });
                }}
              />
            </div>
          )}



          {/* MENU PAGES: ABOUT US, CONTACT US, PAYMENT INFO, TERMS, PRIVACY, REFUND */}
          {activeView === 'about' && (
            <AboutUsSection
              settings={settings}
              serviceCount={enabledCount}
              onExploreServices={() => navigateTo('home')}
              onPlaceOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home');
              }}
            />
          )}

          {activeView === 'contact' && (
            <ContactSection
              settings={settings}
              onPlaceOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home');
              }}
            />
          )}

          {(activeView === 'payment-info' ||
            activeView === 'terms' ||
            activeView === 'privacy' ||
            activeView === 'refund' ||
            activeView === 'shipping') && (
            <InfoAndPolicyPages
              page={activeView}
              settings={settings}
              onCreateOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home');
              }}
            />
          )}

          {/* GMAIL WORKSPACE */}
          {activeView === 'gmail' && (
            <GmailWorkspacePanel onBack={handleBackButtonClick} />
          )}

          {/* SECURE ADMIN PANEL */}
          {activeView === 'admin' && (
            <AdminDashboard
              services={servicesForDisplay}
              settings={settings}
              dynamicMenuItems={dynamicMenuItems}
              promoOffers={promoOffers}
              onExitAdmin={() => navigateTo('home')}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
              backHandlerRef={adminBackHandlerRef}
            />
          )}
        </main>

        {/* WhatsApp automatic redirection disabled. WhatsApp opens ONLY on manual customer button click. */}

        <ServiceDetailModal
          service={liveDetailService}
          settings={settings}
          onClose={handleCloseDetailService}
          onOrderNow={handleStartOrder}
        />

        <CustomerNotificationModal
          isOpen={isNotificationModalOpen}
          onClose={handleCloseNotificationModal}
          notifications={notifications}
          readIds={readNotificationIds}
          onMarkAllAsRead={handleMarkAllNotificationsAsRead}
          onMarkSingleAsRead={handleMarkSingleNotificationAsRead}
          onNavigateToOrder={() => {
            setSelectedOrderService(null);
            navigateTo('home');
          }}
          settings={settings}
        />

        <OffersModal
          isOpen={isOffersModalOpen}
          onClose={handleCloseOffersModal}
          offers={activePromoOffers}
          focusedOfferId={focusedOfferId}
          loading={promoOffersLoading}
          error={promoOffersError}
          onRetry={() => setListenerEpoch((e) => e + 1)}
          onBrowseDeals={() => {
            navigateTo('services', { catalogMode: 'special-offers' });
          }}
          onUseOfferForOrder={(offer) => {
            setSelectedPromoCode(offer.promoCode || '');
            setSelectedOrderService(null);
            navigateTo('order-form');
          }}
        />

        <GurudevAiChatWidget
          settings={settings}
          services={servicesForDisplay}
          activeView={activeView}
          onNavigateToService={handleOpenServiceDetailsPage}
          onNavigateToOrder={handleStartOrder}
        />

        {!['confirm', 'order-form', 'payment'].includes(activeView) && (
          <FloatingWhatsAppWidget
            settings={settings}
            hasBottomNav={activeView !== 'admin'}
            open={whatsappPanelOpen}
            onOpenChange={handleWhatsappPanelOpenChange}
          />
        )}
      </div>
      </IconCustomizationProvider>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <LoadingProvider>
        <ServiceLogosProvider>
          <AppShell />
        </ServiceLogosProvider>
      </LoadingProvider>
    </LanguageProvider>
  );
}
