import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Bell,
  BellRing,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  FolderKanban,
  Gift,
  ImagePlus,
  Images,
  IndianRupee,
  Layers,
  LayoutDashboard,
  ListPlus,
  Lock,
  LogOut,
  Mail,
  Menu,
  Package,
  Percent,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  TrendingUp,
  Type,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { useLoading } from '../../context/LoadingContext';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../../lib/firebase';
import {
  fetchLatestLockedPhotosFromServer,
  seedDefaultsIfNeeded,
  subscribeAllOrders,
  syncTrackingIndexesForAdmin,
  verifyAndSyncAdminSession,
  type AdminSessionVerificationResult,
} from '../../services/firebaseService';
import type {
  DynamicMenuItem,
  OrderRecord,
  PhotoLockMap,
  PromotionalOffer,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { ADMIN_MENU_ITEMS, type AdminSectionId } from '../../utils/adminMenu';
import {
  computeAdminOrderStats,
  computeOrderAnalyticsSeries,
  detectAdminOrderEvents,
  type AdminNotificationItem,
} from '../../utils/adminStats';
import { markPendingOAuthReturnView } from '../../utils/androidNavigation';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import { formatPriceINR, isPaymentSettled } from '../../utils/orderUtils';
import { normalizeLockedPhotosMap } from '../../utils/photoLockUtils';
import { buildOrderEmailDraft, type GmailComposeDraft } from '../../utils/gmailUtils';
import { playNotificationChime, showBrowserNotification } from '../../utils/soundPlayer';
import { GmailWorkspacePanel } from '../GmailWorkspacePanel';
import { BouncingDots, FullScreenLoader } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { AdminAiDesignPanel } from './AdminAiDesignPanel';
import { AdminDiscountManagementPanel } from './AdminDiscountManagementPanel';
import { AdminFontManagementPanel } from './AdminFontManagementPanel';
import { AdminHomeBannerManager } from './AdminHomeBannerManager';
import { AdminIconBackgroundPanel } from './AdminIconBackgroundPanel';
import { AdminLogoEditorPanel } from './AdminLogoEditorPanel';
import { AdminMenuManagementPanel } from './AdminMenuManagementPanel';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AdminOfferManagementPanel } from './AdminOfferManagementPanel';
import { AdminOrdersPanel, type AdminOrdersFilterMode } from './AdminOrdersPanel';
import { AdminReportsPanel } from './AdminReportsPanel';
import { AdminServiceDetailsManager } from './AdminServiceDetailsManager';
import { AdminServiceLogoManager } from './AdminServiceLogoManager';
import { AdminServicesPanel } from './AdminServicesPanel';
import { AdminSettingsAndGalleryPanel } from './AdminSettingsAndGalleryPanel';
import { AdminSplashScreenPanel } from './AdminSplashScreenPanel';
import { AdminWebsitePhotosPanel } from './AdminWebsitePhotosPanel';

const ADMIN_SOUND_KEY = 'gd_admin_sound_on';

const ADMIN_SECTION_ICONS: Record<AdminSectionId, React.ReactNode> = {
  overview: <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />,
  analytics: <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />,
  orders: <Package className="w-4 h-4 shrink-0" aria-hidden="true" />,
  services: <FolderKanban className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'service-details': <Images className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'service-logo-manager': <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'website-photos': <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />,
  categories: <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />,
  prices: <Tag className="w-4 h-4 shrink-0" aria-hidden="true" />,
  deals: <Percent className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'discount-management': <Percent className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'offer-management': <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'logo-editor': <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />,
  customers: <Users className="w-4 h-4 shrink-0" aria-hidden="true" />,
  bookings: <FolderKanban className="w-4 h-4 shrink-0" aria-hidden="true" />,
  payments: <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />,
  reports: <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />,
  notifications: <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'menu-management': <ListPlus className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'home-banner': <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'splash-screen': <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'icon-background': <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'ai-design-generator': <Wand2 className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'font-management': <Type className="w-4 h-4 shrink-0" aria-hidden="true" />,
  'website-settings': <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />,
};

interface AdminDashboardProps {
  services: ServiceItem[];
  settings: SiteSettings;
  dynamicMenuItems?: DynamicMenuItem[];
  promoOffers?: PromotionalOffer[];
  onExitAdmin: () => void;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  services,
  settings,
  dynamicMenuItems = [],
  promoOffers = [],
  onExitAdmin,
  onLockedPhotosUpdated,
  backHandlerRef,
}) => {
  const { startLoading, stopLoading } = useLoading();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [adminSessionInfo, setAdminSessionInfo] =
    useState<AdminSessionVerificationResult | null>(null);
  const [verifyingPermissions, setVerifyingPermissions] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [ordersInitialFilter, setOrdersInitialFilter] = useState<AdminOrdersFilterMode>('ALL');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [didBackfillPhones, setDidBackfillPhones] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [adminGmailOpen, setAdminGmailOpen] = useState(false);
  const [adminGmailDraft, setAdminGmailDraft] = useState<GmailComposeDraft | null>(null);

  // Live notification & sound states
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [toastAlert, setToastAlert] = useState<AdminNotificationItem | null>(null);
  const [focusOrderId, setFocusOrderId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(ADMIN_SOUND_KEY);
      return saved !== 'false';
    } catch {
      return true;
    }
  });
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const prevOrdersRef = useRef<OrderRecord[]>([]);
  const initialOrdersLoadedRef = useRef<boolean>(false);
  const soundEnabledRef = useRef<boolean>(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try {
      window.localStorage.setItem(ADMIN_SOUND_KEY, String(soundEnabled));
    } catch {
      // Ignore storage failures
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (!toastAlert) return;
    const timer = window.setTimeout(() => setToastAlert(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toastAlert]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
        return true;
      }
      if (notifDrawerOpen) {
        setNotifDrawerOpen(false);
        return true;
      }
      if (adminGmailOpen) {
        setAdminGmailOpen(false);
        return true;
      }
      if (activeSection !== 'overview') {
        setActiveSection('overview');
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, mobileDrawerOpen, notifDrawerOpen, adminGmailOpen, activeSection]);

  const runAdminSessionVerification = async (targetUser: User | null) => {
    if (!targetUser) {
      setAdminSessionInfo(null);
      setIsAdminUser(false);
      return;
    }
    setVerifyingPermissions(true);
    try {
      const result = await verifyAndSyncAdminSession(targetUser);
      setAdminSessionInfo(result);
      setIsAdminUser(result.authorized);
      if (result.authorized) {
        void seedDefaultsIfNeeded(false).catch((err) => {
          console.warn('Studio defaults check deferred:', err);
        });
      }
    } catch {
      setAdminSessionInfo(null);
      setIsAdminUser(false);
    } finally {
      setVerifyingPermissions(false);
    }
  };

  useEffect(() => {
    const token = startLoading('Verifying owner admin session...');
    void getRedirectResult(auth).catch((err) => {
      const msg = err instanceof Error ? err.message : 'Google redirect sign-in failed.';
      setAuthError(msg);
    });
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      await runAdminSessionVerification(currentUser);
      setAuthReady(true);
      stopLoading(token);
    });
    return () => {
      unsub();
      stopLoading(token);
    };
  }, [startLoading, stopLoading]);

  const [syncedLockedPhotos, setSyncedLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings.lockedPhotos)
  );

  useEffect(() => {
    setSyncedLockedPhotos(normalizeLockedPhotosMap(settings.lockedPhotos));
  }, [settings.lockedPhotos]);

  const handleLockedPhotosUpdated = (nextLocks: PhotoLockMap) => {
    const normalized = normalizeLockedPhotosMap(nextLocks);
    setSyncedLockedPhotos(normalized);
    onLockedPhotosUpdated?.(normalized);
  };

  const settingsWithLocks = useMemo<SiteSettings>(
    () => ({
      ...settings,
      lockedPhotos: syncedLockedPhotos,
    }),
    [settings, syncedLockedPhotos]
  );

  // Pull authoritative photo lock status straight from Firestore server on admin panel open/refresh
  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    let active = true;
    void fetchLatestLockedPhotosFromServer()
      .then((serverLocks) => {
        if (!active) return;
        setSyncedLockedPhotos(serverLocks);
        onLockedPhotosUpdated?.(serverLocks);
      })
      .catch((err) => {
        console.warn('Could not refresh photo lock status from server:', err);
      });
    return () => {
      active = false;
    };
  }, [authReady, isAdminUser, onLockedPhotosUpdated]);

  // Stream Real-Time Studio Orders from Firestore
  useEffect(() => {
    if (!authReady || !isAdminUser) return;
    initialOrdersLoadedRef.current = false;
    prevOrdersRef.current = [];
    setOrdersError(null);

    const streamToken = startLoading('Syncing live studio orders...');
    const unsubOrders = subscribeAllOrders(
      (list) => {
        stopLoading(streamToken);
        if (initialOrdersLoadedRef.current) {
          const events = detectAdminOrderEvents(prevOrdersRef.current, list);
          if (events.length > 0) {
            setNotifications((prev) => [...events, ...prev].slice(0, 30));
            const newest = events[0];
            setToastAlert(newest);
            if (soundEnabledRef.current) {
              playNotificationChime(
                newest.type === 'NEW PAYMENT RECEIVED' ? 'payment' : 'order'
              );
            }
            showBrowserNotification(newest.title, newest.message);
          }
        }
        initialOrdersLoadedRef.current = true;
        prevOrdersRef.current = list;
        setOrders(list);
        setOrdersError(null);

        if (!didBackfillPhones && list.length > 0) {
          setDidBackfillPhones(true);
          void syncTrackingIndexesForAdmin(list);
        }
      },
      () => {
        stopLoading(streamToken);
        setOrdersError('Could not stream orders from Firestore. Retrying automatically...');
      }
    );

    return () => {
      unsubOrders();
      stopLoading(streamToken);
    };
  }, [authReady, isAdminUser, didBackfillPhones, startLoading, stopLoading]);

  const normalizedCategories = useMemo(
    () => normalizeCategoryConfigList(settings.categories),
    [settings.categories]
  );

  const stats = useMemo(
    () => computeAdminOrderStats(orders, services, normalizedCategories),
    [orders, services, normalizedCategories]
  );
  const analyticsSeries = useMemo(() => computeOrderAnalyticsSeries(orders, 7), [orders]);
  const maxDayOrders = useMemo(
    () => Math.max(1, ...analyticsSeries.map((d) => d.ordersCount)),
    [analyticsSeries]
  );
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const navigateSection = (sec: AdminSectionId, orderFilter: AdminOrdersFilterMode = 'ALL') => {
    setOrdersInitialFilter(orderFilter);
    setAdminGmailOpen(false);
    setActiveSection(sec);
    setMobileDrawerOpen(false);
  };

  const handleOpenAdminOrderGmail = (order: OrderRecord) => {
    setAdminGmailDraft(
      buildOrderEmailDraft({
        orderId: order.orderId,
        customerName: order.customerName,
        serviceName: order.serviceName,
        status: order.status,
        paymentStatus: order.paymentStatus,
        finalAmount: order.finalAmount,
        servicePrice: order.servicePrice,
      })
    );
    setAdminGmailOpen(true);
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        playNotificationChime('order');
      }
      return next;
    });
  };

  const handleRequestPushPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await window.Notification.requestPermission();
      setPushPermission(res);
    } catch {
      // Ignore blocked prompts
    }
  };

  const handleOpenNotification = (notif: AdminNotificationItem) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    setNotifDrawerOpen(false);
    setToastAlert(null);
    setFocusOrderId(notif.orderId);
    navigateSection('orders', 'ALL');
  };

  const handleGoogleRedirectSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      markPendingOAuthReturnView('admin');
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google redirect sign-in could not start.'
      );
      setSigningIn(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setSigningIn(false);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        try {
          markPendingOAuthReturnView('admin');
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Google sign-in could not be completed in this browser.'
          );
        }
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Google sign-in popup was closed or blocked.'
        );
      }
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="gd-admin-scope min-h-screen">
        <FullScreenLoader theme="light" message="Verifying owner admin session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="gd-admin-scope min-h-screen py-14 flex items-center justify-center">
        <div className="max-w-md w-full mx-auto px-4">
          <div className="gd-card rounded-3xl p-7 sm:p-8 text-center space-y-5">
            <div className="mx-auto w-20 h-20 rounded-2xl gd-admin-gradient-badge flex items-center justify-center shadow-md">
              <Lock className="w-10 h-10 text-white" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#4975B9]">
                GURUDEV STUDIO · Admin Control Panel
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#121B30]">
                Owner Admin Login
              </h1>
              <p className="text-sm text-[#000000]/75 leading-relaxed">
                Sign in with authorized owner Google account{' '}
                <strong className="text-[#121B30]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong> to manage orders, services, prices, discounts, photos, and settings.
              </p>
            </div>

            {authError && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5"
              >
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={signingIn}
              data-testid="admin-google-signin-btn"
              onClick={handleGoogleSignIn}
              className="gd-glow-btn-royal w-full min-h-[48px] rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
            >
              {signingIn ? (
                <BouncingDots size="sm" variant="white" label="Signing in..." />
              ) : (
                'Sign in with Google'
              )}
            </button>

            <button
              type="button"
              disabled={signingIn}
              data-testid="admin-google-redirect-btn"
              onClick={handleGoogleRedirectSignIn}
              className="gd-glow-btn-blue w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              Use Redirect Sign-In (Android / Mobile WebView)
            </button>

            <button
              type="button"
              onClick={onExitAdmin}
              className="min-h-[44px] px-3 text-xs font-bold text-[#4975B9] hover:text-[#121B30] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Return to Website</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdminUser) {
    return (
      <div className="gd-admin-scope min-h-screen py-14 flex items-center justify-center">
        <div className="max-w-md w-full mx-auto px-4">
          <div className="gd-card border-rose-300 rounded-3xl p-7 text-center space-y-4">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
              <ShieldAlert className="w-9 h-9" aria-hidden="true" />
            </div>
            <h1 className="font-display font-bold text-xl text-[#121B30]">
              Access Denied – Not an Authorized Admin
            </h1>
            <p className="text-sm text-[#000000]/75">
              Signed in as <strong className="text-[#121B30]">{user.email}</strong> (UID:{' '}
              <span className="font-mono-tabular text-xs">{user.uid}</span>). Full admin access requires owner permissions (
              <strong className="text-[#4975B9]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong>).
            </p>
            {adminSessionInfo?.message && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {adminSessionInfo.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2.5 justify-center pt-2">
              <button
                type="button"
                disabled={verifyingPermissions}
                onClick={() => void runAdminSessionVerification(auth.currentUser)}
                className="gd-glow-btn-royal px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{verifyingPermissions ? 'Verifying...' : 'Re-verify Permissions'}</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="gd-glow-btn-blue px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
              <button
                type="button"
                onClick={onExitAdmin}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-[#ACC0ED]/35 border border-[#4975B9]/40 text-[#121B30] hover:bg-[#ACC0ED]/60 text-sm font-bold cursor-pointer"
              >
                Back to Site
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeMenuLabel =
    ADMIN_MENU_ITEMS.find((i) => i.id === activeSection)?.label || 'Dashboard';

  const dashboardStatCards: Array<{
    label: string;
    value: string | number;
    subtext: string;
    onClick: () => void;
    icon: React.ReactNode;
  }> = [
    {
      label: 'Total Revenue',
      value: formatPriceINR(stats.totalRevenue),
      subtext: 'Active non-cancelled total',
      onClick: () => navigateSection('payments', 'ALL'),
      icon: <IndianRupee className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Total Orders',
      value: stats.totalOrders,
      subtext: 'All customer orders',
      onClick: () => navigateSection('orders', 'ALL'),
      icon: <Package className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Pending Orders',
      value: stats.pendingOrders,
      subtext: 'Awaiting studio action',
      onClick: () => navigateSection('orders', 'PENDING'),
      icon: <Clock className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Completed Orders',
      value: stats.completedOrders,
      subtext: 'Successfully delivered',
      onClick: () => navigateSection('orders', 'COMPLETED'),
      icon: <CheckCircle2 className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Customers',
      value: stats.totalCustomers,
      subtext: 'Unique client profiles',
      onClick: () => navigateSection('customers'),
      icon: <Users className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Cancelled Orders',
      value: stats.cancelledOrders,
      subtext: 'Cancelled transactions',
      onClick: () => navigateSection('orders', 'CANCELLED'),
      icon: <ShieldAlert className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Total Services',
      value: stats.totalServices,
      subtext: 'Configured in catalog',
      onClick: () => navigateSection('services'),
      icon: <FolderKanban className="w-5 h-5 text-white" aria-hidden="true" />,
    },
    {
      label: 'Active Services',
      value: stats.categoryBreakdown.reduce((sum, c) => sum + c.activeServices, 0),
      subtext: 'Live on website',
      onClick: () => navigateSection('services'),
      icon: <BadgeCheck className="w-5 h-5 text-white" aria-hidden="true" />,
    },
  ];

  return (
    <div className="gd-admin-scope min-h-screen flex flex-col lg:flex-row overflow-x-clip">
      {/* Live Notification Toast */}
      {toastAlert && (
        <div
          role="alert"
          className="fixed top-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-white text-[#000000] rounded-2xl p-4 border-2 border-[#4975B9] shadow-[0_16px_36px_rgba(18,27,48,0.22)] flex items-start gap-3"
        >
          <span className="w-9 h-9 rounded-xl gd-admin-gradient-badge flex items-center justify-center shrink-0 mt-0.5">
            <BellRing className="w-5 h-5 text-white" aria-hidden="true" />
          </span>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
              {toastAlert.title}
            </p>
            <p className="text-xs text-[#000000] leading-snug">{toastAlert.message}</p>
            <button
              type="button"
              onClick={() => handleOpenNotification(toastAlert)}
              className="text-[11px] font-bold text-[#4975B9] hover:text-[#121B30] hover:underline cursor-pointer"
            >
              Open Order →
            </button>
          </div>
          <button
            type="button"
            onClick={() => setToastAlert(null)}
            aria-label="Dismiss notification"
            className="p-1 text-[#000000]/50 hover:text-[#000000] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MOBILE HEADER BAR */}
      <header className="lg:hidden bg-white/95 backdrop-blur-md border-b border-[#ACC0ED] px-3 py-2.5 flex items-center justify-between gap-2 sticky top-0 z-40 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen((prev) => !prev)}
            aria-label="Open Admin Navigation Menu"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#ACC0ED]/30 border border-[#4975B9]/35 text-[#121B30] flex items-center justify-center cursor-pointer shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="font-display font-extrabold text-sm text-[#121B30] truncate">
              GURUDEV STUDIO
            </p>
            <p className="text-[10px] font-bold text-[#4975B9] truncate">{activeMenuLabel}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={soundEnabled ? 'Mute alert sound' : 'Unmute alert sound'}
            className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer ${
              soundEnabled
                ? 'bg-[#41D181]/25 border-[#2EBB6C] text-[#121B30]'
                : 'bg-[#ACC0ED]/25 border-[#ACC0ED] text-[#4975B9]'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setNotifDrawerOpen((o) => !o)}
            aria-label="Live Alerts"
            className="relative min-w-[44px] min-h-[44px] rounded-xl bg-[#ACC0ED]/30 border border-[#4975B9]/35 text-[#121B30] flex items-center justify-center cursor-pointer"
          >
            <BellRing className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[9px] font-extrabold">
                {unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAdminGmailOpen((prev) => !prev)}
            aria-label="Toggle Studio Gmail"
            className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer ${
              adminGmailOpen
                ? 'bg-[#4975B9] border-[#4975B9] text-white'
                : 'bg-[#ACC0ED]/30 border-[#4975B9]/35 text-[#121B30]'
            }`}
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onExitAdmin}
            className="gd-glow-btn-royal min-h-[44px] px-3 rounded-xl font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Site</span>
          </button>
        </div>
      </header>

      {/* MOBILE NAVIGATION DRAWER */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#121B30]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] bg-white border-r border-[#ACC0ED] p-4 flex flex-col h-full overflow-y-auto space-y-4 z-10 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#ACC0ED]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl overflow-hidden gd-admin-gradient-badge flex items-center justify-center font-display font-extrabold text-sm shrink-0">
                  {settings.logoUrl ? (
                    <SafeImage
                      src={settings.logoUrl}
                      alt="Logo"
                      className="w-full h-full object-cover"
                      fallbackLabel="GD"
                    />
                  ) : (
                    'GD'
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-display font-bold text-sm text-[#121B30] truncate">
                    GURUDEV STUDIO
                  </p>
                  <p className="text-[10px] font-bold text-[#4975B9] uppercase tracking-wider">
                    Admin Panel
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close Navigation Menu"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#121B30] hover:bg-[#ACC0ED]/30 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Admin Mobile Navigation" className="space-y-1 flex-1">
              {ADMIN_MENU_ITEMS.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateSection(item.id)}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-left text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      active
                        ? 'gd-admin-gradient-badge text-white'
                        : 'text-[#121B30] hover:bg-[#ACC0ED]/30'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={active ? 'text-white' : 'text-[#4975B9]'}>
                        {ADMIN_SECTION_ICONS[item.id]}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'orders' && stats.pendingOrders > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-extrabold ${
                          active ? 'bg-white text-[#121B30]' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {stats.pendingOrders}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-4 border-t border-[#ACC0ED] space-y-2">
              <div className="px-3 py-2 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-[11px] text-[#121B30]">
                <p className="font-bold truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden lg:flex flex-col w-72 bg-white/95 backdrop-blur-md border-r border-[#ACC0ED] p-5 sticky top-0 h-screen overflow-y-auto shrink-0 shadow-[4px_0_24px_rgba(18,27,48,0.08)]">
        {/* Brand Header */}
        <div className="flex items-center gap-3.5 pb-4 border-b border-[#ACC0ED]">
          <div className="w-12 h-12 rounded-2xl overflow-hidden gd-admin-gradient-badge flex items-center justify-center shrink-0">
            {settings.logoUrl ? (
              <SafeImage
                src={settings.logoUrl}
                alt="Logo"
                className="w-full h-full object-cover"
                fallbackLabel="GD"
              />
            ) : (
              <span className="font-display font-extrabold text-white text-base">GD</span>
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base tracking-tight gd-admin-gradient-text truncate">
              GURUDEV STUDIO
            </h1>
            <p className="text-[11px] font-bold text-[#4975B9] uppercase tracking-wider">
              Admin Dashboard
            </p>
          </div>
        </div>

        {/* Sidebar Menu Links */}
        <nav aria-label="Admin Desktop Navigation" className="space-y-1 py-4 flex-1">
          {ADMIN_MENU_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateSection(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-bold flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                  active
                    ? 'gd-admin-gradient-badge text-white'
                    : 'text-[#121B30] hover:bg-[#ACC0ED]/30'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={active ? 'text-white' : 'text-[#4975B9]'}>
                    {ADMIN_SECTION_ICONS[item.id]}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'orders' && stats.pendingOrders > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-extrabold ${
                      active ? 'bg-white text-[#121B30]' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {stats.pendingOrders}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer / Logout */}
        <div className="pt-4 border-t border-[#ACC0ED] space-y-2.5">
          <div className="px-3 py-2 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-[11px] text-[#121B30] space-y-0.5">
            <p className="font-bold text-[#121B30] truncate">{user.email}</p>
            <p className="font-mono-tabular text-[10px] text-[#4975B9]">
              UID: {user.uid.slice(0, 10)}...
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-center gap-2 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar for Desktop */}
        <header className="hidden lg:flex items-center justify-between bg-white/95 backdrop-blur-md border-b border-[#ACC0ED] px-6 py-3.5 sticky top-0 z-30 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <span className="px-3 py-1 rounded-lg gd-admin-gradient-badge text-xs font-bold uppercase tracking-wider shrink-0">
              {activeMenuLabel}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#121B30]/75 truncate">
              <Radio className="w-3.5 h-3.5 text-[#41D181] shrink-0" aria-hidden="true" />
              <span>
                Firebase Live Sync ({stats.totalServices} Services · {stats.totalOrders} Orders)
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {pushPermission === 'default' && (
              <button
                type="button"
                onClick={handleRequestPushPermission}
                className="gd-glow-btn-blue px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                <span>Enable Alerts</span>
              </button>
            )}

            {/* Sound Toggle */}
            <button
              type="button"
              onClick={handleToggleSound}
              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-[#41D181] border-[#2EBB6C] text-[#000000]'
                  : 'bg-white border-[#ACC0ED] text-[#4975B9] hover:bg-[#ACC0ED]/20'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Sound: {soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            {/* Notifications Drawer Button */}
            <button
              type="button"
              onClick={() => setNotifDrawerOpen((o) => !o)}
              className="gd-glow-btn-blue relative px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <BellRing className="w-4 h-4" aria-hidden="true" />
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono-tabular text-[10px] font-extrabold">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Studio Gmail Toggle */}
            <button
              type="button"
              data-testid="admin-gmail-toggle-btn"
              onClick={() => setAdminGmailOpen((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                adminGmailOpen
                  ? 'bg-[#4975B9] border-[#4975B9] text-white shadow-xs'
                  : 'gd-glow-btn-blue'
              }`}
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              <span>Studio Gmail</span>
            </button>

            {/* View Website */}
            <button
              type="button"
              onClick={onExitAdmin}
              className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>View Website</span>
            </button>
          </div>
        </header>

        {/* Live Notifications Dropdown / Drawer */}
        {notifDrawerOpen && (
          <div className="bg-white border-b border-[#ACC0ED] p-4 space-y-3 z-40 shadow-md">
            <div className="flex items-center justify-between">
              <p className="text-xs font-extrabold text-[#121B30]">
                Live Order Notifications ({notifications.length})
              </p>
              <div className="flex items-center gap-3 text-xs">
                {notifications.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
                      }
                      className="font-bold text-[#4975B9] hover:underline cursor-pointer"
                    >
                      Mark all read
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifications([])}
                      className="font-semibold text-[#000000]/60 hover:text-[#000000] cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setNotifDrawerOpen(false)}
                  aria-label="Close alerts drawer"
                  className="text-[#121B30] hover:text-[#4975B9] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-[#000000]/65">
                No new alerts. Listening for real-time order events...
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleOpenNotification(n)}
                    className={`w-full text-left p-3 rounded-xl border text-xs flex items-center justify-between gap-3 cursor-pointer ${
                      n.read
                        ? 'bg-[#ACC0ED]/15 border-[#ACC0ED] text-[#000000]/75'
                        : 'bg-white border-[#4975B9] text-[#000000] shadow-xs font-bold'
                    }`}
                  >
                    <div>
                      <p className="text-[#4975B9] font-extrabold">{n.title}</p>
                      <p>{n.message}</p>
                    </div>
                    <span className="text-[10px] font-mono-tabular text-[#000000]/60 shrink-0">
                      {new Date(n.createdAtMs).toLocaleTimeString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MAIN PANEL VIEW CONTAINER */}
        <main className="p-4 sm:p-6 lg:p-8 space-y-6 flex-1">
          {adminSessionInfo?.syncError && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900"
            >
              {adminSessionInfo.syncError}
            </div>
          )}

          {ordersError && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-rose-50 border border-rose-300 text-xs font-semibold text-rose-800"
            >
              {ordersError}
            </div>
          )}

          {adminGmailOpen ? (
            <GmailWorkspacePanel
              initialDraft={adminGmailDraft}
              onClearInitialDraft={() => setAdminGmailDraft(null)}
              onBack={() => setAdminGmailOpen(false)}
              compactHeader
            />
          ) : (
            <>
          {/* 1. DASHBOARD OVERVIEW */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              {/* Quick Summary KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {dashboardStatCards.map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={stat.onClick}
                    className="gd-admin-stat-card rounded-2xl p-4 sm:p-5 text-left space-y-2 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] sm:text-xs font-bold text-[#121B30]/75 uppercase tracking-wider">
                        {stat.label}
                      </span>
                      <span className="w-10 h-10 rounded-xl gd-admin-gradient-badge flex items-center justify-center shrink-0">
                        {stat.icon}
                      </span>
                    </div>
                    <p className="font-mono-tabular text-xl sm:text-3xl font-extrabold text-[#121B30]">
                      {stat.value}
                    </p>
                    <p className="text-[11px] text-[#000000]/65 flex items-center justify-between gap-1">
                      <span className="truncate">{stat.subtext}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#4975B9] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                    </p>
                  </button>
                ))}
              </div>

              {/* Quick Admin Shortcuts */}
              <div className="gd-card rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base text-[#121B30]">
                    Quick Studio Controls
                  </h2>
                  <span className="text-[11px] font-semibold text-[#4975B9]">
                    Instant Firebase Sync
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigateSection('services')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FolderKanban className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Services</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('prices')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Tag className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Manage Prices</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('deals')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Percent className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Discounts &amp; Offers</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('offer-management')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Offer Management</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('categories')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Categories</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('service-logo-manager')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Service Logos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('website-photos')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Website Photos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('orders')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Package className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Orders</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('menu-management')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ListPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Menu Links</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('ai-design-generator')}
                    className="gd-admin-gradient-badge px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Wand2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>AI Design Generator</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('font-management')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Type className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Font Management</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateSection('website-settings')}
                    className="gd-glow-btn-blue px-3 py-2.5 min-h-[44px] rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Settings</span>
                  </button>
                </div>
              </div>

              {/* Order Analytics Chart Preview */}
              <div className="gd-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-lg text-[#121B30] flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                      <span>Sales &amp; Order Volume Trend (Last 7 Days)</span>
                    </h3>
                    <p className="text-xs text-[#000000]/65 mt-0.5">
                      Live activity synced directly from Firebase Firestore
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateSection('analytics')}
                    className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    View Full Analytics →
                  </button>
                </div>

                <div className="pt-4 pb-2">
                  <div className="grid grid-cols-7 gap-3 items-end h-44">
                    {analyticsSeries.map((day) => {
                      const heightPct =
                        day.ordersCount > 0
                          ? Math.max(16, Math.round((day.ordersCount / maxDayOrders) * 100))
                          : 8;
                      return (
                        <div
                          key={day.dateKey}
                          className="flex flex-col items-center gap-2 h-full justify-end"
                        >
                          <span className="text-[11px] font-mono-tabular font-bold text-[#121B30]">
                            {day.ordersCount > 0 ? day.ordersCount : ''}
                          </span>
                          <div
                            className="w-full max-w-[50px] rounded-t-lg bg-[#4975B9] hover:bg-[#121B30] transition-all relative group"
                            style={{ height: `${heightPct}%` }}
                          >
                            <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-[#121B30] text-white text-[10px] px-2 py-1 rounded shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-10">
                              {day.dateKey}: {day.ordersCount} orders ({formatPriceINR(day.revenue)})
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold text-[#000000]/70 truncate max-w-full">
                            {day.dateKey.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Recent Orders Table on Dashboard */}
              <div className="gd-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-lg text-[#121B30]">
                      Recent Customer Orders
                    </h3>
                    <p className="text-xs text-[#000000]/65">Latest incoming studio orders</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateSection('orders')}
                    className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Manage All Orders ({orders.length}) →
                  </button>
                </div>

                {orders.length === 0 ? (
                  <p className="text-xs text-[#000000]/65 py-8 text-center">
                    No orders placed yet. Orders will appear here in real time.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-[#121B30] text-white font-bold">
                          <th className="p-3 rounded-tl-xl">Order ID</th>
                          <th className="p-3">Customer Name</th>
                          <th className="p-3">Service</th>
                          <th className="p-3">Amount</th>
                          <th className="p-3">Payment</th>
                          <th className="p-3">Status</th>
                          <th className="p-3 rounded-tr-xl text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ACC0ED]/60">
                        {orders.slice(0, 6).map((ord) => {
                          const paid = isPaymentSettled(ord.paymentStatus);
                          return (
                            <tr
                              key={ord.orderId}
                              className="hover:bg-[#ACC0ED]/15 transition-colors"
                            >
                              <td className="p-3 font-mono-tabular font-bold text-[#121B30]">
                                {ord.orderId}
                              </td>
                              <td className="p-3 font-semibold text-[#000000]">
                                {ord.customerName}
                              </td>
                              <td className="p-3 text-[#000000]/80">{ord.serviceName}</td>
                              <td className="p-3 font-mono-tabular font-bold text-[#4975B9]">
                                {formatPriceINR(ord.finalAmount || ord.servicePrice || 0)}
                              </td>
                              <td className="p-3">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                    paid
                                      ? 'bg-[#41D181]/25 border-[#2EBB6C] text-[#000000]'
                                      : 'bg-amber-50 border-amber-300 text-amber-900'
                                  }`}
                                >
                                  {ord.paymentMethod || 'Online'} · {ord.paymentStatus || 'Pending'}
                                </span>
                              </td>
                              <td className="p-3">
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#ACC0ED]/35 border border-[#4975B9]/30 text-[#121B30]">
                                  {ord.status || 'Pending'}
                                </span>
                              </td>
                              <td className="p-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFocusOrderId(ord.orderId);
                                    navigateSection('orders', 'ALL');
                                  }}
                                  className="gd-glow-btn-blue px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                                >
                                  Manage
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. ANALYTICS */}
          {activeSection === 'analytics' && (
            <AdminAnalyticsPanel orders={orders} services={services} />
          )}

          {/* 3. ORDERS MANAGEMENT */}
          {activeSection === 'orders' && (
            <AdminOrdersPanel
              orders={orders}
              services={services}
              statusFilterMode={ordersInitialFilter}
              focusOrderId={focusOrderId}
              onClearFocusOrder={() => setFocusOrderId(null)}
              settings={settings}
              onComposeOrderEmail={handleOpenAdminOrderGmail}
            />
          )}

          {/* 4. SERVICES MANAGEMENT */}
          {activeSection === 'services' && (
            <AdminServicesPanel services={services} settings={settingsWithLocks} mode="services" />
          )}

          {/* 5. SERVICE DETAILS MANAGER */}
          {activeSection === 'service-details' && (
            <AdminServiceDetailsManager
              services={services}
              settings={settingsWithLocks}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 6. SERVICE LOGO MANAGER */}
          {activeSection === 'service-logo-manager' && (
            <AdminServiceLogoManager
              services={services}
              settings={settingsWithLocks}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* HOME BANNER IMAGE MANAGER */}
          {activeSection === 'home-banner' && (
            <AdminHomeBannerManager
              settings={settingsWithLocks}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* SPLASH SCREEN SETTINGS */}
          {activeSection === 'splash-screen' && (
            <AdminSplashScreenPanel
              settings={settingsWithLocks}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* ICON & BACKGROUND CUSTOMIZATION */}
          {activeSection === 'icon-background' && (
            <AdminIconBackgroundPanel settings={settingsWithLocks} services={services} />
          )}

          {/* AI DESIGN GENERATOR */}
          {activeSection === 'ai-design-generator' && (
            <AdminAiDesignPanel settings={settingsWithLocks} services={services} />
          )}

          {/* FONT MANAGEMENT */}
          {activeSection === 'font-management' && (
            <AdminFontManagementPanel settings={settingsWithLocks} />
          )}

          {/* 7. WEBSITE PHOTOS */}
          {activeSection === 'website-photos' && (
            <AdminWebsitePhotosPanel
              settings={settingsWithLocks}
              services={services}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 8. CATEGORIES MANAGEMENT */}
          {activeSection === 'categories' && (
            <AdminSettingsAndGalleryPanel
              section="categories"
              orders={orders}
              settings={settingsWithLocks}
              services={services}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 9. MANAGE PRICES */}
          {activeSection === 'prices' && (
            <AdminServicesPanel services={services} settings={settingsWithLocks} mode="prices" />
          )}

          {/* 10. DISCOUNTS & OFFERS */}
          {activeSection === 'deals' && (
            <AdminServicesPanel services={services} settings={settingsWithLocks} mode="deals" />
          )}

          {/* DISCOUNT MANAGEMENT */}
          {activeSection === 'discount-management' && (
            <AdminDiscountManagementPanel settings={settingsWithLocks} services={services} />
          )}

          {/* OFFER MANAGEMENT */}
          {activeSection === 'offer-management' && (
            <AdminOfferManagementPanel
              offers={promoOffers}
              settings={settingsWithLocks}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 11. LOGO & IMAGE EDITOR */}
          {activeSection === 'logo-editor' && (
            <AdminLogoEditorPanel
              settings={settingsWithLocks}
              services={services}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 12. CUSTOMERS */}
          {activeSection === 'customers' && (
            <AdminSettingsAndGalleryPanel
              section="customers"
              orders={orders}
              settings={settingsWithLocks}
              services={services}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}

          {/* 13. BOOKINGS */}
          {activeSection === 'bookings' && (
            <AdminOrdersPanel
              orders={orders}
              services={services}
              statusFilterMode="ALL"
              viewVariant="bookings"
              settings={settingsWithLocks}
            />
          )}

          {/* 14. PAYMENTS */}
          {activeSection === 'payments' && (
            <AdminOrdersPanel
              orders={orders}
              services={services}
              statusFilterMode="ALL"
              viewVariant="payments"
              settings={settingsWithLocks}
            />
          )}

          {/* 15. REPORTS */}
          {activeSection === 'reports' && (
            <AdminReportsPanel orders={orders} services={services} />
          )}

          {/* 16. NOTIFICATIONS */}
          {activeSection === 'notifications' && <AdminNotificationsPanel />}

          {/* 17. MENU MANAGEMENT */}
          {activeSection === 'menu-management' && (
            <AdminMenuManagementPanel
              menuItems={dynamicMenuItems}
              services={services}
              settings={settingsWithLocks}
            />
          )}

          {/* 18. SETTINGS */}
          {activeSection === 'website-settings' && (
            <AdminSettingsAndGalleryPanel
              section="website"
              orders={orders}
              settings={settingsWithLocks}
              services={services}
              onLockedPhotosUpdated={handleLockedPhotosUpdated}
            />
          )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
