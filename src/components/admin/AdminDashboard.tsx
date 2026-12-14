import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  BellRing,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  FolderKanban,
  Images,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  Percent,
  Plus,
  Radio,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../../lib/firebase';
import {
  checkIsAdmin,
  seedDefaultsIfNeeded,
  subscribeAllOrders,
  syncTrackingIndexesForAdmin,
} from '../../services/firebaseService';
import type { OrderRecord, ServiceItem, SiteSettings } from '../../types/design';
import { ADMIN_MENU_ITEMS, type AdminSectionId } from '../../utils/adminMenu';
import {
  computeAdminOrderStats,
  computeOrderAnalyticsSeries,
  detectAdminOrderEvents,
  type AdminNotificationItem,
} from '../../utils/adminStats';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import { markPendingOAuthReturnView } from '../../utils/androidNavigation';
import { formatPriceINR } from '../../utils/orderUtils';
import { playNotificationChime, showBrowserNotification } from '../../utils/soundPlayer';
import { CategoryLogo } from '../CategoryLogo';
import { BouncingDots, FullScreenLoader } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { AdminNotificationsPanel } from './AdminNotificationsPanel';
import { AdminOrdersPanel, type AdminOrdersFilterMode } from './AdminOrdersPanel';
import { AdminServiceDetailsManager } from './AdminServiceDetailsManager';
import { AdminServicesPanel } from './AdminServicesPanel';
import { AdminSettingsAndGalleryPanel } from './AdminSettingsAndGalleryPanel';
import { AdminWebsitePhotosPanel } from './AdminWebsitePhotosPanel';
import { AdminLogoEditorPanel } from './AdminLogoEditorPanel';

const ADMIN_SOUND_KEY = 'gd_admin_sound_on';

const ADMIN_SECTION_ICONS: Record<AdminSectionId, React.ReactNode> = {
  overview: <LayoutDashboard className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  orders: <Package className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  services: <FolderKanban className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  'service-details': <Images className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  'website-photos': <Camera className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  categories: <Layers className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  prices: <Tag className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  deals: <Percent className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  'logo-editor': <Sparkles className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  customers: <Users className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  bookings: <CalendarClock className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  payments: <CreditCard className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  notifications: <Bell className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
  'website-settings': <Settings className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />,
};

interface AdminDashboardProps {
  services: ServiceItem[];
  settings: SiteSettings;
  onExitAdmin: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  services,
  settings,
  onExitAdmin,
  backHandlerRef,
}) => {
  const { startLoading, stopLoading } = useLoading();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<AdminSectionId>('overview');
  const [ordersInitialFilter, setOrdersInitialFilter] = useState<AdminOrdersFilterMode>('ALL');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [didBackfillPhones, setDidBackfillPhones] = useState(false);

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
      if (notifDrawerOpen) {
        setNotifDrawerOpen(false);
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
  }, [backHandlerRef, notifDrawerOpen, activeSection]);

  useEffect(() => {
    const token = startLoading('Verifying owner admin session...');
    void getRedirectResult(auth).catch((err) => {
      const msg = err instanceof Error ? err.message : 'Google redirect sign-in failed.';
      setAuthError(msg);
    });
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdminUser(false);
        setAuthReady(true);
        stopLoading(token);
        return;
      }
      try {
        const allowed = await checkIsAdmin(
          currentUser.uid,
          currentUser.email,
          currentUser.emailVerified
        );
        setIsAdminUser(allowed);
        if (allowed) {
          void seedDefaultsIfNeeded(false).catch((err) => {
            console.warn('Studio defaults check deferred:', err);
          });
        }
      } catch {
        setIsAdminUser(false);
      } finally {
        setAuthReady(true);
        stopLoading(token);
      }
    });
    return () => {
      unsub();
      stopLoading(token);
    };
  }, [startLoading, stopLoading]);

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
    setActiveSection(sec);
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
    navigateSection('orders', 'ALL');
    setFocusOrderId(notif.orderId);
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
        <FullScreenLoader theme="dark" message="Verifying owner admin session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="gd-admin-scope min-h-screen py-14 flex items-center justify-center">
        <div className="max-w-md w-full mx-auto px-4">
          <div className="bg-white border border-[#ACC0ED] rounded-3xl p-7 sm:p-8 text-center space-y-5 shadow-[0_18px_40px_rgba(18,27,48,0.14)]">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-[#ACC0ED]/35 border border-[#ACC0ED] flex items-center justify-center text-[#4975B9] shadow-sm gd-icon-blink-glow">
              <Lock className="w-10 h-10 gd-svg-blink-glow" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#4975B9]">
                GURUDEV DESIGNS Studio Console
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]">
                Owner Admin Login
              </h1>
              <p className="text-sm text-[#000000]/75 leading-relaxed">
                Sign in with authorized owner Google account{' '}
                <strong className="text-[#000000]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong> to manage orders, website photos, products, pricing, and settings.
              </p>
            </div>

            {authError && (
              <p role="alert" className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                {authError}
              </p>
            )}

            <button
              type="button"
              disabled={signingIn}
              data-testid="admin-google-signin-btn"
              onClick={handleGoogleSignIn}
              className="gd-glow-btn-royal w-full min-h-[48px] rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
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
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#ACC0ED] bg-[#ACC0ED]/20 hover:bg-[#ACC0ED]/35 text-[#121B30] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              Use Redirect Sign-In (Android / Mobile WebView)
            </button>

            <button
              type="button"
              onClick={onExitAdmin}
              className="text-xs font-semibold text-[#000000]/70 hover:text-[#4975B9] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Return to Website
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
          <div className="bg-white border border-[#ACC0ED] rounded-3xl p-7 text-center space-y-4 shadow-[0_18px_40px_rgba(18,27,48,0.14)]">
            <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 gd-icon-blink-glow">
              <ShieldAlert className="w-9 h-9 gd-svg-blink-glow" aria-hidden="true" />
            </div>
            <h1 className="font-display font-bold text-xl text-[#000000]">
              Access Denied – You are not an authorized admin
            </h1>
            <p className="text-sm text-[#000000]/75">
              Signed in as <strong className="text-[#000000]">{user.email}</strong>. Full admin access is restricted exclusively to verified owner account{' '}
              <strong className="text-[#4975B9]">{BOOTSTRAPPED_ADMIN_EMAIL}</strong>.
            </p>
            <div className="flex flex-wrap gap-3 justify-center pt-2">
              <button
                type="button"
                onClick={handleSignOut}
                className="px-4 py-2 rounded-xl bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[#000000] hover:bg-[#4975B9] hover:text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Logout / Switch Account</span>
              </button>
              <button
                type="button"
                onClick={onExitAdmin}
                className="gd-glow-btn-royal px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
              >
                Back to Site
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Exact 6 Dashboard Statistics Cards
  const dashboardStatCards: Array<{
    label: string;
    value: string | number;
    subtext: string;
    onClick: () => void;
    icon: React.ReactNode;
    iconBg: string;
    accentClass: string;
  }> = [
    {
      label: 'Total Orders',
      value: stats.totalOrders,
      subtext: 'All customer orders',
      onClick: () => navigateSection('orders', 'ALL'),
      icon: <Package className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />,
      iconBg: 'bg-[#ACC0ED]/35 border-[#ACC0ED]',
      accentClass: 'text-[#000000]',
    },
    {
      label: 'Paid Orders',
      value: stats.paidOrders,
      subtext: 'Verified payments',
      onClick: () => navigateSection('payments', 'ALL'),
      icon: <BadgeCheck className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />,
      iconBg: 'bg-[#ACC0ED]/35 border-[#ACC0ED]',
      accentClass: 'text-[#000000]',
    },
    {
      label: 'Total Customers',
      value: stats.totalCustomers,
      subtext: 'Unique client profiles',
      onClick: () => navigateSection('customers'),
      icon: <Users className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />,
      iconBg: 'bg-[#ACC0ED]/35 border-[#ACC0ED]',
      accentClass: 'text-[#000000]',
    },
    {
      label: 'Total Revenue (₹)',
      value: formatPriceINR(stats.totalRevenue),
      subtext: 'Active non-cancelled total',
      onClick: () => navigateSection('payments', 'ALL'),
      icon: <IndianRupee className="w-6 h-6 text-white" aria-hidden="true" />,
      iconBg: 'bg-[#4975B9] border-[#4975B9]',
      accentClass: 'text-[#4975B9]',
    },
    {
      label: 'Pending Orders',
      value: stats.pendingOrders,
      subtext: 'Awaiting studio action',
      onClick: () => navigateSection('orders', 'PENDING'),
      icon: <Clock className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />,
      iconBg: 'bg-[#ACC0ED]/35 border-[#ACC0ED]',
      accentClass: 'text-[#4975B9]',
    },
    {
      label: 'Completed Orders',
      value: stats.completedOrders,
      subtext: 'Successfully delivered',
      onClick: () => navigateSection('orders', 'COMPLETED'),
      icon: <CheckCircle2 className="w-6 h-6 text-[#000000]" aria-hidden="true" />,
      iconBg: 'bg-[#41D181]/25 border-[#41D181]',
      accentClass: 'text-[#000000]',
    },
  ];

  const statusBreakdownItems = [
    {
      label: 'Pending',
      count: stats.pendingOrders,
      barClass: 'bg-[#ACC0ED]',
      badgeClass: 'bg-[#ACC0ED]/40 text-[#000000] border-[#4975B9]/40',
    },
    {
      label: 'In Progress',
      count: stats.inProgressOrders,
      barClass: 'bg-[#4975B9]',
      badgeClass: 'bg-white text-[#4975B9] border-[#4975B9]/50',
    },
    {
      label: 'Processing',
      count: stats.processingOrders,
      barClass: 'bg-[#121B30]',
      badgeClass: 'bg-[#121B30] text-white border-[#121B30]',
    },
    {
      label: 'Completed',
      count: stats.completedOrders,
      barClass: 'bg-[#41D181]',
      badgeClass: 'bg-[#41D181]/25 text-[#000000] border-[#41D181]',
    },
    {
      label: 'Cancelled',
      count: stats.cancelledOrders,
      barClass: 'bg-slate-300',
      badgeClass: 'bg-slate-100 text-[#000000]/70 border-slate-300',
    },
  ];

  return (
    <div className="gd-admin-scope min-h-screen overflow-x-clip">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
        {/* Live Notification Toast */}
        {toastAlert && (
          <div
            role="alert"
            className="fixed top-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-white rounded-2xl p-4 border-2 border-[#4975B9] shadow-[0_16px_36px_rgba(18,27,48,0.22)] flex items-start gap-3"
          >
            <BellRing className="w-6 h-6 text-[#4975B9] shrink-0 mt-0.5 gd-svg-blink-glow" aria-hidden="true" />
            <div className="flex-1 min-w-0 space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
                {toastAlert.title}
              </p>
              <p className="text-xs text-[#000000] leading-snug">{toastAlert.message}</p>
              <button
                type="button"
                onClick={() => handleOpenNotification(toastAlert)}
                className="text-[11px] font-bold text-[#4975B9] hover:underline cursor-pointer"
              >
                Open Order →
              </button>
            </div>
            <button
              type="button"
              onClick={() => setToastAlert(null)}
              aria-label="Dismiss notification"
              className="text-[#000000]/50 hover:text-[#000000] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 1. TOP HEADER: Dark Navy Blue Header */}
        <header className="bg-[#121B30] text-white border border-[#4975B9]/40 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_10px_28px_rgba(18,27,48,0.25)]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Brand Logo + Title + Owner Active Badge */}
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-white border border-[#ACC0ED] shadow-xs flex items-center justify-center shrink-0 gd-icon-blink-glow">
                {settings.logoUrl ? (
                  <SafeImage
                    src={settings.logoUrl}
                    alt="Gurudev Designs Logo"
                    className="w-full h-full object-cover"
                    fallbackLabel="GD"
                  />
                ) : (
                  <span className="font-display font-extrabold text-base text-[#121B30]">
                    GD
                  </span>
                )}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display font-extrabold text-lg sm:text-2xl tracking-tight text-white truncate">
                    GURUDEV DESIGNS Admin
                  </h1>
                  <span
                    data-testid="admin-access-badge"
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#000000] bg-[#41D181] border border-[#41D181] px-2.5 py-0.5 rounded-lg"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#000000] gd-svg-blink-glow" aria-hidden="true" />
                    <span>Owner Admin Active</span>
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#ACC0ED] bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-lg">
                    <Radio className="w-4 h-4 gd-svg-blink-glow text-[#41D181]" aria-hidden="true" />
                    <span>{stats.totalServices} Services Live</span>
                  </span>
                </div>
                <p className="text-xs text-[#ACC0ED] truncate">
                  Admin Profile: <strong className="text-white">{user.email}</strong>
                </p>
              </div>
            </div>

            {/* Right Header Utility Controls & Logout */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleSound}
                aria-label={`Notification Sound ${soundEnabled ? 'ON' : 'OFF'}`}
                className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  soundEnabled
                    ? 'bg-[#41D181] border-[#41D181] text-[#000000]'
                    : 'bg-white/10 border-white/20 text-[#ACC0ED]'
                }`}
              >
                {soundEnabled ? (
                  <Volume2 className="w-[18px] h-[18px] text-[#000000] gd-svg-blink-glow" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-[18px] h-[18px]" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Sound: {soundEnabled ? 'ON' : 'OFF'}</span>
              </button>

              {pushPermission !== 'unsupported' && pushPermission !== 'denied' && (
                <button
                  type="button"
                  onClick={handleRequestPushPermission}
                  disabled={pushPermission === 'granted'}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                    pushPermission === 'granted'
                      ? 'bg-[#4975B9] border-[#4975B9] text-white'
                      : 'bg-white/10 border-white/20 text-white hover:bg-[#4975B9] hover:border-[#4975B9] cursor-pointer'
                  }`}
                >
                  <Bell className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {pushPermission === 'granted' ? 'Push Active' : 'Enable Push'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setNotifDrawerOpen((o) => !o)}
                aria-label="Open live notifications"
                className="relative px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#4975B9] hover:border-[#4975B9] transition-colors"
              >
                <BellRing
                  className={`w-[18px] h-[18px] gd-svg-blink-glow ${unreadCount > 0 ? 'text-[#41D181]' : 'text-[#ACC0ED]'}`}
                  aria-hidden="true"
                />
                <span>Alerts</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#4975B9] text-white font-mono-tabular text-[10px] font-extrabold">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onExitAdmin}
                className="px-3 py-2 rounded-xl bg-white text-xs font-bold text-[#000000] hover:bg-[#ACC0ED] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-[18px] h-[18px] text-[#4975B9]" aria-hidden="true" />
                <span>View Website</span>
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-400/50 text-xs font-bold text-rose-100 hover:bg-rose-600 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Quick Nav Strip */}
          <nav
            aria-label="Mobile Admin Navigation"
            className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 pt-2 border-t border-white/15"
          >
            {ADMIN_MENU_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSection(item.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${
                    active
                      ? 'bg-[#4975B9] text-white shadow-sm'
                      : 'bg-white/10 text-[#ACC0ED] border border-white/15 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  {ADMIN_SECTION_ICONS[item.id]}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Live Studio Notification Drawer */}
          {notifDrawerOpen && (
            <div className="pt-3 border-t border-white/15 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#ACC0ED]">
                  Live Studio Notifications ({notifications.length})
                </p>
                <div className="flex items-center gap-3 text-[11px]">
                  {notifications.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
                        }
                        className="text-[#41D181] font-semibold hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotifications([])}
                        className="text-[#ACC0ED] hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs text-[#ACC0ED]">
                  Listening in real time for new orders, verified payments, failed payments, cancellations, and custom requests.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-56 overflow-y-auto">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(n)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-3 cursor-pointer ${
                          n.read
                            ? 'bg-white/10 border-white/15 text-[#ACC0ED]'
                            : 'bg-white border-[#4975B9] text-[#000000] shadow-sm'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className={`font-bold mr-2 ${n.read ? 'text-white' : 'text-[#4975B9]'}`}>{n.title}</span>
                          <span className="truncate">{n.message}</span>
                        </div>
                        <span className="text-[10px] opacity-75 font-mono-tabular shrink-0">
                          {new Date(n.createdAtMs).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </header>

        {ordersError && (
          <div role="alert" className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-medium text-rose-700">
            {ordersError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Desktop Sidebar Navigation */}
          <aside className="hidden lg:block lg:col-span-3 bg-white border border-[#ACC0ED] rounded-2xl p-3 sticky top-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
            <p className="px-3 pt-1 pb-2 text-[10px] font-extrabold uppercase tracking-widest text-[#4975B9]">
              Admin Navigation
            </p>
            <nav
              aria-label="Admin navigation"
              data-testid="admin-sidebar-nav"
              className="space-y-1"
            >
              {ADMIN_MENU_ITEMS.map((sec) => {
                const active = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => navigateSection(sec.id)}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                      active
                        ? 'bg-[#4975B9] text-white font-bold shadow-sm'
                        : 'text-[#000000] hover:bg-[#ACC0ED]/35'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {ADMIN_SECTION_ICONS[sec.id]}
                      <span className="truncate">{sec.label}</span>
                    </span>
                    {sec.id === 'orders' && stats.pendingOrders > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular font-extrabold ${
                          active
                            ? 'bg-white text-[#121B30]'
                            : 'bg-[#ACC0ED]/45 text-[#000000] border border-[#ACC0ED]'
                        }`}
                      >
                        {stats.pendingOrders}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Content Workspace */}
          <main className="lg:col-span-9 min-w-0 space-y-6">
            {/* DASHBOARD OVERVIEW */}
            {activeSection === 'overview' && (
              <div className="space-y-6">
                {/* Quick Actions Bar */}
                <div className="bg-white border border-[#ACC0ED] rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
                      Quick Actions
                    </p>
                    <p className="text-xs text-[#000000]/70">
                      Jump directly to studio workflows
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateSection('services')}
                      className="gd-glow-btn-royal px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Manage Services</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('service-details')}
                      className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Images className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Service Details Manager</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('orders', 'PENDING')}
                      className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Clock className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Pending ({stats.pendingOrders})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('payments', 'ALL')}
                      className="gd-glow-btn-whatsapp px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CreditCard className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Verify Payments</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('deals')}
                      className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Percent className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Deals &amp; Offers</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('notifications')}
                      className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bell className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Notifications</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('logo-editor')}
                      className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                      <span>Logo Editor</span>
                    </button>
                  </div>
                </div>

                {/* 6 Statistics Cards */}
                <div
                  data-testid="admin-stats-grid"
                  className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4"
                >
                  {dashboardStatCards.map((stat) => (
                    <button
                      key={stat.label}
                      type="button"
                      onClick={stat.onClick}
                      className="bg-white border border-[#ACC0ED] hover:border-[#4975B9] rounded-2xl p-4 sm:p-5 text-left space-y-2 cursor-pointer group shadow-[0_4px_16px_rgba(18,27,48,0.08)] transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#000000]/75">
                          {stat.label}
                        </span>
                        <span className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 gd-icon-blink-glow ${stat.iconBg}`}>
                          {stat.icon}
                        </span>
                      </div>
                      <p
                        className={`font-mono-tabular text-2xl sm:text-3xl font-extrabold ${stat.accentClass}`}
                      >
                        {stat.value}
                      </p>
                      <p className="text-[11px] text-[#000000]/65 flex items-center justify-between">
                        <span>{stat.subtext}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[#4975B9] opacity-0 group-hover:opacity-100 transition-opacity" aria-hidden="true" />
                      </p>
                    </button>
                  ))}
                </div>

                {/* Order Analytics Chart (7-Day Real Firebase Series) + Order Status Breakdown */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Order Analytics Chart */}
                  <div
                    className="lg:col-span-7 bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_4px_20px_rgba(18,27,48,0.08)]"
                    data-testid="admin-order-analytics-chart"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4975B9]">
                          <TrendingUp className="w-4 h-4" aria-hidden="true" />
                          <span>Order Analytics (Last 7 Days)</span>
                        </div>
                        <p className="text-xs text-[#000000]/65 mt-0.5">
                          Live daily orders and revenue synced from Firestore
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[11px] font-mono-tabular font-bold text-[#000000]">
                        {analyticsSeries.reduce((sum, d) => sum + d.ordersCount, 0)} Orders (7d)
                      </span>
                    </div>

                    <div className="pt-2">
                      <div className="grid grid-cols-7 gap-2 items-end h-40">
                        {analyticsSeries.map((day) => {
                          const heightPct =
                            day.ordersCount > 0
                              ? Math.max(16, Math.round((day.ordersCount / maxDayOrders) * 100))
                              : 6;
                          return (
                            <div
                              key={day.dateKey}
                              className="flex flex-col items-center justify-end h-full gap-1.5 min-w-0"
                              title={`${day.label}: ${day.ordersCount} order(s) · ${formatPriceINR(day.revenue)}`}
                            >
                              <span className="text-[10px] font-mono-tabular font-bold text-[#000000]">
                                {day.ordersCount}
                              </span>
                              <div className="w-full max-w-[36px] flex-1 flex items-end bg-[#ACC0ED]/30 rounded-lg overflow-hidden p-0.5 border border-[#ACC0ED]">
                                <div
                                  className={`w-full rounded-md transition-all duration-300 ${
                                    day.ordersCount > 0
                                      ? 'bg-gradient-to-t from-[#121B30] to-[#4975B9]'
                                      : 'bg-slate-200'
                                  }`}
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-medium text-[#000000]/65 truncate w-full text-center">
                                {day.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Order Status Chart / Breakdown */}
                  <div
                    className="lg:col-span-5 bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_4px_20px_rgba(18,27,48,0.08)]"
                    data-testid="admin-order-status-chart"
                  >
                    <div>
                      <h2 className="font-display font-bold text-base text-[#000000]">
                        Order Status Breakdown
                      </h2>
                      <p className="text-xs text-[#000000]/65">
                        Live distribution across {stats.totalOrders} studio orders
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {statusBreakdownItems.map((item) => {
                        const pct =
                          stats.totalOrders > 0
                            ? Math.round((item.count / stats.totalOrders) * 100)
                            : 0;
                        return (
                          <div key={item.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#000000]">{item.label}</span>
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-mono-tabular font-bold ${item.badgeClass}`}
                              >
                                {item.count} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#ACC0ED]/35 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${item.barClass}`}
                                style={{ width: `${Math.max(item.count > 0 ? 6 : 0, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Category-Wise Analytics Breakdown */}
                <div className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-[0_4px_20px_rgba(18,27,48,0.08)]" data-testid="admin-category-analytics">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display font-bold text-base sm:text-lg text-[#000000]">
                        Category-Wise Performance ({stats.categoryBreakdown.length} Categories)
                      </h2>
                      <p className="text-xs text-[#000000]/70">
                        Live breakdown of active services, customer orders, paid count, and revenue per category.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('categories')}
                      className="gd-glow-btn-blue px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Manage Categories</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {stats.categoryBreakdown.map((item) => {
                      const catConfig = normalizedCategories.find((c) => c.id === item.categoryId);
                      return (
                        <div
                          key={item.categoryId}
                          className="rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3.5 space-y-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {catConfig && <CategoryLogo category={catConfig} size="xs" />}
                            <p className="font-bold text-sm text-[#000000] truncate">
                              {item.categoryName}
                            </p>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-[11px] pt-1.5 border-t border-[#ACC0ED]">
                            <div>
                              <span className="text-[#000000]/65 block">Services</span>
                              <span className="font-mono-tabular font-bold text-[#000000]">
                                {item.activeServices}/{item.totalServices}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#000000]/65 block">Orders</span>
                              <span className="font-mono-tabular font-bold text-[#000000]">
                                {item.totalOrders} ({item.paidOrders} paid)
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[#000000]/65 block">Revenue</span>
                              <span className="font-mono-tabular font-bold text-[#4975B9]">
                                {formatPriceINR(item.totalRevenue)}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Orders Section */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display font-bold text-lg sm:text-xl text-[#000000]">
                        Recent Orders
                      </h2>
                      <p className="text-xs text-[#000000]/75">
                        Newest studio orders first ({stats.inProgressOrders} In Progress · {stats.processingOrders} Processing)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('orders', 'ALL')}
                      className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>View All Orders</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <AdminOrdersPanel
                    orders={orders.slice(0, 15)}
                    services={services}
                    settings={settings}
                    statusFilterMode="ALL"
                    viewVariant="orders"
                    focusOrderId={focusOrderId}
                    onClearFocusOrder={() => setFocusOrderId(null)}
                  />
                </div>
              </div>
            )}

            {/* ORDERS */}
            {activeSection === 'orders' && (
              <AdminOrdersPanel
                orders={orders}
                services={services}
                settings={settings}
                statusFilterMode={ordersInitialFilter}
                viewVariant="orders"
                focusOrderId={focusOrderId}
                onClearFocusOrder={() => setFocusOrderId(null)}
                titleOverride={`All Studio Orders (${orders.length})`}
              />
            )}

            {/* BOOKINGS */}
            {activeSection === 'bookings' && (
              <AdminOrdersPanel
                orders={orders}
                services={services}
                settings={settings}
                statusFilterMode="ALL"
                viewVariant="bookings"
                focusOrderId={focusOrderId}
                onClearFocusOrder={() => setFocusOrderId(null)}
                titleOverride={`Service Bookings & Customer Briefs (${orders.length})`}
              />
            )}

            {/* PAYMENT STATUS */}
            {activeSection === 'payments' && (
              <AdminOrdersPanel
                orders={orders}
                services={services}
                settings={settings}
                statusFilterMode="ALL"
                viewVariant="payments"
                focusOrderId={focusOrderId}
                onClearFocusOrder={() => setFocusOrderId(null)}
                titleOverride={`Payment Status & Verification (${orders.length})`}
              />
            )}

            {/* PRODUCTS / SERVICES */}
            {activeSection === 'services' && (
              <AdminServicesPanel services={services} settings={settings} mode="services" />
            )}

            {/* SERVICE DETAILS MANAGER */}
            {activeSection === 'service-details' && (
              <AdminServiceDetailsManager services={services} settings={settings} />
            )}

            {/* MANAGE WEBSITE PHOTOS */}
            {activeSection === 'website-photos' && (
              <AdminWebsitePhotosPanel
                mode="website-photos"
                settings={settings}
                services={services}
              />
            )}

            {/* MANAGE CATEGORIES */}
            {activeSection === 'categories' && (
              <AdminSettingsAndGalleryPanel
                section="categories"
                orders={orders}
                settings={settings}
                services={services}
              />
            )}

            {/* MANAGE PRICES */}
            {activeSection === 'prices' && (
              <AdminServicesPanel services={services} settings={settings} mode="prices" />
            )}

            {/* MANAGE DEALS / OFFERS */}
            {activeSection === 'deals' && (
              <AdminServicesPanel services={services} settings={settings} mode="deals" />
            )}

            {/* LOGO & IMAGE EDITOR MANAGER */}
            {activeSection === 'logo-editor' && (
              <AdminLogoEditorPanel settings={settings} services={services} />
            )}

            {/* CUSTOMERS */}
            {activeSection === 'customers' && (
              <AdminSettingsAndGalleryPanel
                section="customers"
                orders={orders}
                settings={settings}
              />
            )}

            {/* NOTIFICATIONS */}
            {activeSection === 'notifications' && <AdminNotificationsPanel />}

            {/* WEBSITE SETTINGS */}
            {activeSection === 'website-settings' && (
              <AdminSettingsAndGalleryPanel
                section="website"
                orders={orders}
                settings={settings}
                services={services}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
