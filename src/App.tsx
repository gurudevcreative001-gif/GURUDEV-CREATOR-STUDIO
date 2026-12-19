import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, RefreshCw, WifiOff, X } from 'lucide-react';
import { AboutUsSection } from './components/AboutUsSection';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { ConfirmOrderPage } from './components/ConfirmOrderPage';
import { ContactSection } from './components/ContactSection';
import { CustomerNotificationModal } from './components/CustomerNotificationModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingWhatsAppWidget } from './components/FloatingWhatsAppWidget';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { InfoAndPolicyPages } from './components/InfoAndPolicyPages';
import { GlobalLoader } from './components/Loaders';
import { OrderAndPaymentPage } from './components/OrderAndPaymentPage';
import { OffersModal } from './components/OffersModal';
import { OrderTrackingSection } from './components/OrderTrackingSection';
import { ProfilePage } from './components/ProfilePage';
import { ServiceDetailModal } from './components/ServiceDetailModal';
import { ServicesSection } from './components/ServicesSection';
import { SplashScreen } from './components/SplashScreen';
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
  PromotionalOffer,
  ServiceCategory,
  ServiceItem,
  SiteSettings,
} from './types/design';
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
import { filterCustomerVisiblePromoOffers } from './utils/promoOfferUtils';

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

function AppShell() {
  const { startLoading, stopLoading } = useLoading();
  const [activeView, setActiveView] = useState<AppView>(INITIAL_BOOT_ROUTE.initialView);
  const [catalogBrowseMode, setCatalogBrowseMode] = useState<CatalogBrowseMode>('category');
  const [services, setServices] = useState<ServiceItem[]>(SEED_SERVICES);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory>(
    PLATFORM_CATEGORY_IDS.INSTAGRAM
  );
  const [detailService, setDetailService] = useState<ServiceItem | null>(null);
  const [selectedOrderService, setSelectedOrderService] = useState<ServiceItem | null>(null);
  const [latestConfirmedOrder, setLatestConfirmedOrder] =
    useState<ConfirmedOrderSummary | null>(null);
  const [orderSuccessToast, setOrderSuccessToast] =
    useState<ConfirmedOrderSummary | null>(null);

  const [trackingTargetOrderId, setTrackingTargetOrderId] = useState('');
  const [trackingTargetKey, setTrackingTargetKey] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [listenerEpoch, setListenerEpoch] = useState(0);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [dynamicMenuItems, setDynamicMenuItems] = useState<DynamicMenuItem[]>([]);
  const [promoOffers, setPromoOffers] = useState<PromotionalOffer[]>([]);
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
  const pushedOverlayDepthRef = useRef(0);
  const inAppHistoryDepthRef = useRef<number>(0);
  const lastPopStateAtRef = useRef<number>(0);
  const backStepCooldownUntilRef = useRef(0);
  const drawerOpenRef = useRef(false);
  const logoutConfirmOpenRef = useRef(false);
  const whatsappPanelOpenRef = useRef(false);
  const notificationModalOpenRef = useRef(false);
  const offersModalOpenRef = useRef(false);
  const detailServiceRef = useRef<ServiceItem | null>(null);
  const adminBackHandlerRef = useRef<(() => boolean) | null>(null);
  const checkoutEpochRef = useRef(0);
  const activeViewRef = useRef<AppView>(activeView);
  activeViewRef.current = activeView;

  useEffect(() => {
    if (!orderSuccessToast) return undefined;
    const timer = window.setTimeout(() => {
      setOrderSuccessToast(null);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [orderSuccessToast]);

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
    const unsubPromoOffers = subscribePromoOffers(
      (list) => {
        setPromoOffers(list);
      },
      () => {
        // Soft error handling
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

  // Dismiss fullscreen Splash Screen smoothly once data is ready (min 650ms, max 1350ms)
  useEffect(() => {
    if (!showSplash) return undefined;
    const elapsed = Date.now() - splashMountTimeRef.current;
    const waitMs = bootDataReady
      ? Math.max(0, 650 - elapsed)
      : Math.max(0, 1350 - elapsed);

    let unmountTimer = 0;
    const fadeTimer = window.setTimeout(() => {
      setSplashExiting(true);
      unmountTimer = window.setTimeout(() => {
        setShowSplash(false);
      }, 280);
    }, waitMs);

    return () => {
      window.clearTimeout(fadeTimer);
      if (unmountTimer) window.clearTimeout(unmountTimer);
    };
  }, [showSplash, bootDataReady]);

  const unreadNotificationCount = computeUnreadCount(notifications, readNotificationIds);

  const pushOverlayHistoryEntry = useCallback((overlayName: string) => {
    if (typeof window === 'undefined') return;
    try {
      pushedOverlayDepthRef.current += 1;
      inAppHistoryDepthRef.current += 1;
      window.history.pushState(
        {
          gdApp: true,
          gdDepth: inAppHistoryDepthRef.current,
          gdOverlay: overlayName,
          gdView: viewStackRef.current[viewStackRef.current.length - 1] || 'home',
          gdOrderEpoch: checkoutEpochRef.current,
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
    try {
      window.history.back();
    } catch {
      skipNextPopCountRef.current = Math.max(0, skipNextPopCountRef.current - 1);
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

  const handleOpenOffersModal = useCallback(() => {
    if (offersModalOpenRef.current) return;
    offersModalOpenRef.current = true;
    setIsOffersModalOpen(true);
    pushOverlayHistoryEntry('offersModal');
  }, [pushOverlayHistoryEntry]);

  const handleCloseOffersModal = useCallback(() => {
    if (!offersModalOpenRef.current) return;
    offersModalOpenRef.current = false;
    setIsOffersModalOpen(false);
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
      if (Date.now() - lastPopStateAtRef.current < 80) {
        return;
      }
      if (!isInAppHistoryState(window.history.state)) {
        inAppHistoryDepthRef.current = 0;
        navigateToRef.current('home', { historyMode: 'replace' });
        return;
      }
      const rawView = parseAppViewFromLocation(window.location.pathname, window.location.hash);
      const stateObj =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : null;
      const nextView = resolveSafeHistoryView({
        targetView: rawView,
        stateOrderEpoch: stateObj?.gdOrderEpoch,
        currentOrderEpoch: checkoutEpochRef.current,
      });
      if (nextView !== rawView) {
        navigateToRef.current('home', { historyMode: 'replace' });
        return;
      }
      viewStackRef.current = pushViewHistoryStack(viewStackRef.current, nextView);
      setActiveView(nextView);
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      const resetView = resolveReopenResetView(activeViewRef.current);
      if (resetView === 'home') {
        setSelectedOrderService(null);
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
        scrollToCategories?: boolean;
        historyMode?: 'push' | 'replace' | 'none';
      }
    ) => {
      const navLoadId = startLoading('Opening page...');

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

      if (options?.category) {
        setSelectedCategory(options.category);
      }
      if (options?.catalogMode) {
        setCatalogBrowseMode(options.catalogMode);
      } else if (view !== 'services') {
        setCatalogBrowseMode('category');
      }
      if (view === 'services') {
        hasCategoryContextRef.current = true;
      } else if (view === 'home') {
        hasCategoryContextRef.current = false;
        setSelectedOrderService(null);
        setSelectedPromoCode('');
      }

      const effectiveRequestedMode =
        options?.historyMode ??
        (view === 'home' && activeViewRef.current === 'home' ? 'replace' : 'push');

      viewStackRef.current = pushViewHistoryStack(viewStackRef.current, view);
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
        const nextHash = getHashForAppView(view);
        const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
        const statePayload = {
          gdApp: true,
          gdDepth: inAppHistoryDepthRef.current,
          gdView: view,
          gdOrderEpoch: checkoutEpochRef.current,
          gdCatalogMode: options?.catalogMode ?? (view === 'services' ? catalogBrowseMode : 'category'),
          gdCategory: options?.category ?? selectedCategory,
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
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      window.setTimeout(() => stopLoading(navLoadId), 260);
    },
    [catalogBrowseMode, selectedCategory, startLoading, stopLoading]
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

      // If an in-app browser history entry exists, step back through real browser history
      // so hardware back and UI back keep browser history completely synchronized.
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
      // move safely inside the app without exiting to an external page or closing the WebView.
      if (viewStackRef.current.length > 1) {
        viewStackRef.current = viewStackRef.current.slice(0, -1);
      }
      navigateTo(parentView, { historyMode: 'replace' });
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
          gdView: INITIAL_BOOT_ROUTE.initialView,
          gdOrderEpoch: checkoutEpochRef.current,
        },
        '',
        INITIAL_BOOT_ROUTE.shouldNormalizeUrl ? INITIAL_BOOT_ROUTE.targetUrl : window.location.href
      );
    } catch {
      // Ignore restricted history API calls
    }
  }, []);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      lastPopStateAtRef.current = Date.now();
      backStepCooldownUntilRef.current = 0;
      if (skipNextPopCountRef.current > 0) {
        skipNextPopCountRef.current -= 1;
        return;
      }
      if (!isInAppHistoryState(event.state)) {
        inAppHistoryDepthRef.current = 0;
        navigateToRef.current('home', { historyMode: 'replace' });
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
    };
  }, [performAndroidBackStep]);

  const handleBackButtonClick = useCallback(() => {
    const now = Date.now();
    if (now < backStepCooldownUntilRef.current) return;
    backStepCooldownUntilRef.current = now + 280;
    performAndroidBackStep(false);
  }, [performAndroidBackStep]);

  const handleSelectCategory = (category: ServiceCategory) => {
    setSelectedCategory(category);
    setCatalogBrowseMode('category');
    hasCategoryContextRef.current = true;
    navigateTo('services', { catalogMode: 'category', category });
  };

  const handleSelectMenuDestination = (view: AppView, category?: ServiceCategory | 'ALL') => {
    if (category && category !== 'ALL') {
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
    setSelectedOrderService(service);
    navigateTo('order-form');
  };

  const handleOrderConfirmed = (summary: ConfirmedOrderSummary) => {
    if (summary.orderId) setTrackingTargetOrderId(summary.orderId);
    if (summary.trackingKey) setTrackingTargetKey(summary.trackingKey);
    checkoutEpochRef.current += 1;
    setSelectedOrderService(null);
    setSelectedPromoCode('');
    setLatestConfirmedOrder(null);
    hasCategoryContextRef.current = false;
    viewStackRef.current = ['home'];
    inAppHistoryDepthRef.current = 0;
    setOrderSuccessToast(summary);
    navigateTo('home', { historyMode: 'replace' });
  };

  const handleGoToMyOrders = (targetOrderId?: string, targetTrackingKey?: string) => {
    if (targetOrderId) {
      setTrackingTargetOrderId(targetOrderId);
    }
    if (targetTrackingKey) {
      setTrackingTargetKey(targetTrackingKey);
    }
    navigateTo('my-orders');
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
  const liveSelectedOrderService = selectedOrderService
    ? servicesForDisplay.find((s) => s.id === selectedOrderService.id) || selectedOrderService
    : null;

  return (
    <ErrorBoundary>
      {showSplash && <SplashScreen settings={settings} exiting={splashExiting} />}
      <GlobalLoader isDarkRoute={false} />
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="min-h-screen flex flex-col overflow-x-clip bg-gradient-to-b from-[#C7DCFF] via-[#DCE8FF] to-[#EEF4FF] text-[#000000]"
      >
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

        <main className={`flex-1 min-w-0 ${activeView === 'admin' ? '' : 'pt-4 sm:pt-6 pb-28 md:pb-10'}`}>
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
              readIds={readNotificationIds}
              onSelectCategory={handleSelectCategory}
              onOpenNotifications={handleOpenNotificationModal}
              onOpenOffers={handleOpenOffersModal}
              onMarkAsRead={handleMarkSingleNotificationAsRead}
              onOpenHistory={() => navigateTo('my-orders')}
              onCreateOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home');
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

          {/* DEDICATED CATEGORY SERVICE PAGE (ACTIVE SERVICES FOR SELECTED CATEGORY OR BROWSE MODE) */}
          {activeView === 'services' && (
            <ServicesSection
              services={servicesForDisplay}
              settings={settings}
              selectedCategory={selectedCategory}
              browseMode={catalogBrowseMode}
              onBrowseModeChange={setCatalogBrowseMode}
              onCategoryChange={setSelectedCategory}
              onBack={handleBackButtonClick}
              onBackToHome={() => navigateTo('home')}
              onViewDetails={handleOpenDetailService}
              onOrderService={handleStartOrder}
            />
          )}

          {/* TWO-STEP ORDER FORM & PAYMENT SCREEN (kept mounted across both steps to preserve form/files) */}
          {(activeView === 'order-form' || activeView === 'payment') && (
            <OrderAndPaymentPage
              step={activeView === 'payment' ? 'payment' : 'order-form'}
              selectedService={liveSelectedOrderService}
              services={servicesForDisplay}
              settings={settings}
              activePromoOffers={activePromoOffers}
              initialPromoCode={selectedPromoCode}
              onBackToServices={() => {
                const stepped = performAndroidBackStep(false);
                if (!stepped) {
                  navigateTo(hasCategoryContextRef.current ? 'services' : 'home');
                }
              }}
              onProceedToPayment={() => navigateTo('payment')}
              onBackToOrderForm={() => {
                const stepped = performAndroidBackStep(false);
                if (!stepped) {
                  navigateTo('order-form');
                }
              }}
              onOrderConfirmed={handleOrderConfirmed}
            />
          )}

          {/* ORDER CONFIRMATION SCREEN */}
          {activeView === 'confirm' && (
            <ConfirmOrderPage
              latestOrder={latestConfirmedOrder}
              settings={settings}
              onGoToMyOrders={handleGoToMyOrders}
              onBackToHome={() => navigateTo('home')}
            />
          )}

          {/* LIVE ORDER TRACKING */}
          {activeView === 'my-orders' && (
            <OrderTrackingSection
              initialOrderId={trackingTargetOrderId}
              initialTrackingKey={trackingTargetKey}
              settings={settings}
              services={servicesForDisplay}
              onCreateOrder={() => {
                setSelectedOrderService(null);
                navigateTo('home');
              }}
            />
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

          {/* SECURE ADMIN PANEL */}
          {activeView === 'admin' && (
            <AdminDashboard
              services={servicesForDisplay}
              settings={settings}
              dynamicMenuItems={dynamicMenuItems}
              promoOffers={promoOffers}
              onExitAdmin={() => navigateTo('home')}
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
          onBrowseDeals={() => {
            navigateTo('services', { catalogMode: 'special-offers' });
          }}
          onUseOfferForOrder={(offer) => {
            setSelectedPromoCode(offer.promoCode || '');
            setSelectedOrderService(null);
            navigateTo('order-form');
          }}
        />

        <FloatingWhatsAppWidget
          settings={settings}
          hasBottomNav={activeView !== 'admin'}
          open={whatsappPanelOpen}
          onOpenChange={handleWhatsappPanelOpenChange}
        />
      </div>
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
