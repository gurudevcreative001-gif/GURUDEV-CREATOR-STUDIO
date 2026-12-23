import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  History,
  Home,
  List,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Plus,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { auth } from '../lib/firebase';
import type {
  AppView,
  DynamicMenuItem,
  ServiceCategory,
  SiteSettings,
  UiLanguage,
} from '../types/design';
import { UI_LANGUAGES } from '../types/design';
import { resolveAssetUrl, resolveAssetUrlWithFallback } from '../utils/assetUrl';
import { formatNotificationBadgeCount } from '../utils/customerNotificationStorage';
import { getCustomerVisibleDynamicMenuItems } from '../utils/dynamicMenuUtils';
import {
  BOTTOM_NAV_ITEMS,
  getVisibleDrawerMenuItems,
  shouldShowAdminDrawerItem,
} from '../utils/menuConfig';
import { buildWhatsAppUrl } from '../utils/orderUtils';
import {
  clearCustomerLocalSession,
  loadCustomerLocalProfile,
  resolveOfficialOwnerProfile,
} from '../utils/profileUtils';
import { DynamicMenuIcon } from './DynamicMenuIcon';
import { HomeIconSlot } from './HomeIconSlot';
import { SafeImage } from './SafeImage';

const DEFAULT_HEADER_LOGO = '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png';

interface HeaderProps {
  activeView: AppView;
  settings: SiteSettings;
  dynamicMenuItems?: DynamicMenuItem[];
  unreadNotificationCount?: number;
  activeOffersCount?: number;
  drawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
  logoutConfirmOpen?: boolean;
  onLogoutConfirmOpenChange?: (open: boolean) => void;
  onNavigate: (view: AppView) => void;
  onCreateNewOrder?: () => void;
  onBack?: () => void;
  onSelectMenuDestination: (view: AppView, category?: ServiceCategory | 'ALL') => void;
  onOpenNotifications?: () => void;
  onOpenOffers?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  settings,
  dynamicMenuItems = [],
  unreadNotificationCount = 0,
  drawerOpen: controlledDrawerOpen,
  onDrawerOpenChange,
  logoutConfirmOpen: controlledLogoutConfirmOpen,
  onLogoutConfirmOpenChange,
  onNavigate,
  onCreateNewOrder,
  onBack,
  onOpenNotifications,
}) => {
  const { language, setLanguage, t } = useLanguage();
  const [internalDrawerOpen, setInternalDrawerOpen] = useState(false);
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [internalLogoutConfirmOpen, setInternalLogoutConfirmOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [localProfile, setLocalProfile] = useState(() => loadCustomerLocalProfile());
  const [drawerPhotoFailed, setDrawerPhotoFailed] = useState(false);

  const drawerOpen =
    controlledDrawerOpen !== undefined ? controlledDrawerOpen : internalDrawerOpen;
  const setDrawerOpen = (next: boolean) => {
    if (controlledDrawerOpen === undefined) {
      setInternalDrawerOpen(next);
    }
    onDrawerOpenChange?.(next);
  };

  const logoutConfirmOpen =
    controlledLogoutConfirmOpen !== undefined
      ? controlledLogoutConfirmOpen
      : internalLogoutConfirmOpen;
  const setLogoutConfirmOpen = (next: boolean) => {
    if (controlledLogoutConfirmOpen === undefined) {
      setInternalLogoutConfirmOpen(next);
    }
    onLogoutConfirmOpenChange?.(next);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (drawerOpen) {
      setLocalProfile(loadCustomerLocalProfile());
    }
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen && !logoutConfirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (logoutConfirmOpen) {
          if (controlledLogoutConfirmOpen === undefined) {
            setInternalLogoutConfirmOpen(false);
          }
          onLogoutConfirmOpenChange?.(false);
        } else {
          if (controlledDrawerOpen === undefined) {
            setInternalDrawerOpen(false);
          }
          onDrawerOpenChange?.(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    drawerOpen,
    logoutConfirmOpen,
    controlledDrawerOpen,
    controlledLogoutConfirmOpen,
    onDrawerOpenChange,
    onLogoutConfirmOpenChange,
  ]);

  const directWaUrl = buildWhatsAppUrl(
    settings.whatsappNumber || '916353894486',
    `Hello ${settings.brandName || 'Gurudev Studio'}, I need help with a design or video editing order.`
  );

  const isOwnerSignedIn = shouldShowAdminDrawerItem(
    firebaseUser?.email,
    firebaseUser?.emailVerified,
    firebaseUser?.uid ?? null
  );
  const visibleDrawerItems = getVisibleDrawerMenuItems(isOwnerSignedIn);
  const visibleDynamicMenuItems = getCustomerVisibleDynamicMenuItems(dynamicMenuItems);
  const ownerProfile = resolveOfficialOwnerProfile(settings.ownerProfilePhotoUrl);

  const drawerProfileName = isOwnerSignedIn
    ? ownerProfile.name
    : firebaseUser?.displayName || localProfile.name || t.drawerGuestName;
  const drawerProfileSub = isOwnerSignedIn
    ? ownerProfile.email
    : firebaseUser?.email ||
      (localProfile.mobile ? `+91 ${localProfile.mobile}` : t.drawerGuestSub);
  const drawerProfilePhoto = isOwnerSignedIn
    ? resolveAssetUrlWithFallback(ownerProfile.photoUrl, settings.logoUrl)
    : resolveAssetUrl(firebaseUser?.photoURL);

  useEffect(() => {
    setDrawerPhotoFailed(false);
  }, [drawerProfilePhoto]);

  const closeDrawerUncontrolledOnly = () => {
    if (controlledDrawerOpen === undefined) {
      setInternalDrawerOpen(false);
    }
  };

  const handleConfirmLogout = async () => {
    if (controlledLogoutConfirmOpen === undefined) {
      setInternalLogoutConfirmOpen(false);
    }
    closeDrawerUncontrolledOnly();
    clearCustomerLocalSession();
    setLocalProfile({ name: '', mobile: '' });
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut failures cleanly
      }
    }
    onNavigate('home');
  };

  const handleLanguageSelect = (nextLang: UiLanguage) => {
    setLanguage(nextLang);
    setLanguageMenuOpen(false);
  };

  const renderBottomIcon = (id: (typeof BOTTOM_NAV_ITEMS)[number]['id']) => {
    switch (id) {
      case 'home':
        return (
          <HomeIconSlot
            slotId="home-nav-home"
            basePx={22}
            defaultClassName="w-6 h-6 gd-svg-blink-glow"
            renderDefault={({ className, style }) => (
              <Home className={className} style={style} aria-hidden="true" />
            )}
          />
        );
      case 'my-orders':
        return (
          <HomeIconSlot
            slotId="home-nav-orders"
            basePx={22}
            defaultClassName="w-6 h-6 gd-svg-blink-glow"
            renderDefault={({ className, style }) => (
              <History className={className} style={style} aria-hidden="true" />
            )}
          />
        );
      case 'profile':
        return (
          <HomeIconSlot
            slotId="home-nav-profile"
            basePx={22}
            defaultClassName="w-6 h-6 gd-svg-blink-glow"
            renderDefault={({ className, style }) => (
              <User className={className} style={style} aria-hidden="true" />
            )}
          />
        );
    }
  };

  const isBottomTabActive = (view: AppView): boolean => {
    if (view === 'home') {
      return (
        activeView === 'home' ||
        activeView === 'services' ||
        activeView === 'service-detail' ||
        activeView === 'order-form' ||
        activeView === 'payment'
      );
    }
    if (view === 'my-orders') {
      return activeView === 'my-orders' || activeView === 'confirm';
    }
    return activeView === view;
  };

  return (
    <>
      {/* Dark Navy Blue Top App Header */}
      <header className="gd-locked-top-header sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-md text-white">
        <div className="max-w-7xl mx-auto h-14 sm:h-16 gap-1.5 sm:gap-4 px-3 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              {activeView !== 'home' && onBack && (
                <button
                  type="button"
                  data-testid="header-back-btn"
                  onClick={onBack}
                  aria-label="Go back"
                  title="Back"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 text-white inline-flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                data-testid="header-brand-btn"
                onClick={() => onNavigate('home')}
                className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white rounded-full"
              >
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white border border-white/40 p-0.5 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
                  {(() => {
                    const cleanLogo =
                      settings.logoUrl === '/icons/icon-192.png'
                        ? DEFAULT_HEADER_LOGO
                        : (settings.logoUrl || '').trim();
                    const rawBrand = settings.brandName?.trim();
                    const headerBrandLabel =
                      !rawBrand || rawBrand.toLowerCase() === 'gurudev_designs'
                        ? 'GURUDEV STUDIO'
                        : rawBrand;
                    return (
                      <SafeImage
                        src={cleanLogo}
                        fallbackSrc={DEFAULT_HEADER_LOGO}
                        alt={headerBrandLabel}
                        className="w-full h-full object-contain rounded-full"
                        fallbackLabel="GD"
                        eager
                      />
                    );
                  })()}
                </div>
                <div className="min-w-0">
                  <span className="block font-display font-extrabold text-[16px] sm:text-[18px] leading-tight tracking-[-0.015em] text-white truncate">
                    {!settings.brandName?.trim() ||
                    settings.brandName.trim().toLowerCase() === 'gurudev_designs'
                      ? 'GURUDEV STUDIO'
                      : settings.brandName.trim()}
                  </span>
                  <span className="hidden sm:block text-[10px] font-semibold text-[#ACC0ED] truncate">
                    {settings.bannerSubtitle || 'Creative Design & Video Studio'}
                  </span>
                </div>
              </button>
            </div>

          {/* Right Cluster: Desktop Navigation Links + Notification Bell */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 justify-self-end">
            <nav
              aria-label="Desktop Navigation"
              className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded-2xl bg-white/10 border border-white/25"
            >
              {BOTTOM_NAV_ITEMS.map((navItem) => {
                const active = isBottomTabActive(navItem.view);
                return (
                  <button
                    key={navItem.id}
                    type="button"
                    data-testid={`desktop-nav-${navItem.id}`}
                    onClick={() => onNavigate(navItem.view)}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white/25 text-white shadow-[0_2px_10px_rgba(255,255,255,0.2)]'
                        : 'text-[#ACC0ED] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {renderBottomIcon(navItem.id)}
                    <span>{t[navItem.labelKey]}</span>
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="desktop-nav-create-order"
                onClick={() => (onCreateNewOrder ? onCreateNewOrder() : onNavigate('home'))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#1D4ED8] hover:brightness-110 text-white shadow-[0_3px_14px_rgba(37,99,235,0.5)] border border-[#93C5FD]/60 transition-all cursor-pointer whitespace-nowrap"
              >
                <HomeIconSlot
                  slotId="home-nav-create-order"
                  basePx={16}
                  defaultClassName="w-4 h-4"
                  renderDefault={({ className, style }) => (
                    <Plus className={className} style={style} aria-hidden="true" />
                  )}
                />
                <span>{t.navCreateOrder}</span>
              </button>

              <button
                type="button"
                data-testid="desktop-nav-menu"
                onClick={() => setDrawerOpen(true)}
                aria-expanded={drawerOpen}
                aria-controls="site-slide-menu"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  drawerOpen
                    ? 'bg-white/25 text-white shadow-[0_2px_10px_rgba(255,255,255,0.2)]'
                    : 'text-[#ACC0ED] hover:text-white hover:bg-white/10'
                }`}
              >
                <HomeIconSlot
                  slotId="home-nav-menu"
                  basePx={16}
                  defaultClassName="w-4 h-4"
                  renderDefault={({ className, style }) => (
                    <Menu className={className} style={style} aria-hidden="true" />
                  )}
                />
                <span>{t.navMenu}</span>
              </button>
            </nav>

            {activeView === 'home' && onOpenNotifications && (
              <button
                type="button"
                data-testid="header-notification-bell"
                onClick={onOpenNotifications}
                aria-haspopup="dialog"
                aria-label={
                  unreadNotificationCount > 0
                    ? `Notifications (${unreadNotificationCount} unread)`
                    : 'Notifications'
                }
                title="Notifications"
                className="relative w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 active:scale-95 border border-white/20 text-white inline-flex items-center justify-center transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-white shadow-xs"
              >
                <HomeIconSlot
                  slotId="home-notifications-bell"
                  basePx={20}
                  defaultClassName="w-5 h-5 text-white"
                  renderDefault={({ className, style }) => (
                    <Bell className={className} style={style} aria-hidden="true" />
                  )}
                />
                {unreadNotificationCount > 0 && (
                  <span
                    data-testid="header-notification-badge"
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 min-w-[19px] h-[19px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold leading-none inline-flex items-center justify-center ring-2 ring-[#121B30] shadow-md"
                  >
                    {formatNotificationBadgeCount(unreadNotificationCount)}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Slide-Out Backdrop */}
      <div
        aria-hidden={!drawerOpen}
        onClick={() => setDrawerOpen(false)}
        className={`fixed inset-0 z-50 bg-[#121B30]/65 backdrop-blur-xs transition-opacity duration-200 ${
          drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Left Sliding Premium iOS-Style Drawer Menu */}
      <aside
        id="site-slide-menu"
        data-testid="left-slide-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Website Menu"
        aria-hidden={!drawerOpen}
        className={`fixed top-0 left-0 bottom-0 z-50 w-[336px] max-w-[88vw] bg-[#F4F7FD] border-r border-[#4975B9]/30 shadow-[16px_0_48px_rgba(18,27,48,0.3)] flex flex-col transition-[transform,visibility] duration-200 ease-out ${
          drawerOpen
            ? 'translate-x-0 visible pointer-events-auto'
            : '-translate-x-full invisible pointer-events-none'
        }`}
      >
        {/* Drawer Header: Menu Heading + Close (X) Button */}
        <div className="px-4 py-4 border-b border-[#4975B9]/35 flex items-center justify-between gap-3 bg-[#121B30] text-white">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-6 rounded-full bg-[#41D181]" aria-hidden="true" />
            <h2 className="font-display font-extrabold text-lg text-white tracking-tight">
              {t.drawerTitle}
            </h2>
          </div>

          <button
            type="button"
            data-testid="drawer-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu"
            className="w-9 h-9 rounded-full bg-[#4975B9] hover:bg-[#3A63A4] active:scale-95 text-white inline-flex items-center justify-center shadow-[0_4px_14px_rgba(73,117,185,0.35)] cursor-pointer transition-all"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable iOS-Style Grouped Content */}
        <nav
          aria-label="Slide-in Navigation Menu"
          className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
        >
          {/* Profile Card */}
          <button
            type="button"
            data-testid="drawer-profile-card"
            onClick={() => {
              closeDrawerUncontrolledOnly();
              onNavigate('profile');
            }}
            className="w-full p-3.5 rounded-2xl bg-white border border-[#4975B9]/20 hover:border-[#4975B9]/55 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer group shadow-[0_4px_14px_rgba(18,27,48,0.05)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#F4F7FD] border-2 border-[#4975B9]/50 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
                {drawerProfilePhoto && !drawerPhotoFailed ? (
                  <img
                    src={drawerProfilePhoto}
                    alt={drawerProfileName}
                    referrerPolicy="no-referrer"
                    onError={() => setDrawerPhotoFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-6 h-6 text-[#4975B9]" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="font-display font-extrabold text-sm text-[#121B30] truncate">
                    {drawerProfileName}
                  </p>
                  {isOwnerSignedIn && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#4975B9] text-white text-[10px] font-extrabold shrink-0">
                      {t.ownerVerifiedLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4975B9] font-semibold truncate">{drawerProfileSub}</p>
              </div>
            </div>
            <ChevronRight
              className="w-4 h-4 text-[#4975B9] group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>

          {/* Group 1: Primary Navigation (Home, Admin Panel) */}
          <div className="space-y-1.5">
            <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[#4975B9]">
              Studio Navigation
            </p>
            <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-[0_4px_14px_rgba(18,27,48,0.04)]">
              {visibleDrawerItems
                .filter((item) => item.id === 'home' || item.id === 'admin')
                .map((item) => {
                  const icon =
                    item.id === 'home' ? (
                      <Home className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
                    );
                  const isSelected = Boolean(item.view && activeView === item.view);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`drawer-item-${item.id}`}
                      onClick={() => {
                        closeDrawerUncontrolledOnly();
                        if (item.view) {
                          onNavigate(item.view);
                        } else {
                          setDrawerOpen(false);
                        }
                      }}
                      aria-current={isSelected ? 'page' : undefined}
                      className={`w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between text-left text-sm transition-all active:scale-[0.99] cursor-pointer ${
                        isSelected
                          ? 'bg-[#4975B9] text-white font-bold'
                          : 'text-[#121B30] font-semibold hover:bg-[#ACC0ED]/20'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : item.id === 'admin'
                                ? 'bg-[#121B30] text-white'
                                : 'bg-[#ACC0ED]/40 border border-[#4975B9]/25 text-[#4975B9]'
                          }`}
                        >
                          {icon}
                        </span>
                        <span className="truncate">{t[item.labelKey]}</span>
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${isSelected ? 'text-white' : 'text-[#4975B9]/70'}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Group 2: Dynamic Menu Links (Admin-Managed from Firebase) */}
          {visibleDynamicMenuItems.length > 0 && (
            <div className="space-y-1.5" data-testid="drawer-dynamic-links-group">
              <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[#4975B9]">
                Quick Links &amp; Social
              </p>
              <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-[0_4px_14px_rgba(18,27,48,0.04)]">
                {visibleDynamicMenuItems.map((dynItem) => {
                  const isExternal = dynItem.openInNewTab !== false || /^https?:\/\//i.test(dynItem.url);
                  return (
                    <a
                      key={dynItem.id}
                      href={dynItem.url}
                      target={dynItem.openInNewTab !== false ? '_blank' : undefined}
                      rel={dynItem.openInNewTab !== false ? 'noopener noreferrer' : undefined}
                      data-testid={`drawer-dynamic-item-${dynItem.id}`}
                      onClick={() => {
                        closeDrawerUncontrolledOnly();
                        setDrawerOpen(false);
                      }}
                      className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left text-sm text-[#121B30] font-semibold hover:bg-[#ACC0ED]/20 active:scale-[0.99] transition-all"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <DynamicMenuIcon
                          title={dynItem.title}
                          linkType={dynItem.linkType}
                          iconType={dynItem.iconType}
                          iconKey={dynItem.iconKey}
                          customIconUrl={dynItem.customIconUrl}
                          size="sm"
                        />
                        <span className="min-w-0">
                          <span className="block text-[13.5px] font-bold text-[#121B30] truncate">
                            {dynItem.title}
                          </span>
                          {dynItem.subtitle && (
                            <span className="block text-[11px] text-[#4975B9] font-medium truncate">
                              {dynItem.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                      {isExternal ? (
                        <ExternalLink className="w-4 h-4 text-[#4975B9]/75 shrink-0" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#4975B9]/75 shrink-0" aria-hidden="true" />
                      )}
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          {/* Group 3: Preferences & Support (Change Language, Help & Support, Terms & Conditions) */}
          <div className="space-y-1.5">
            <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[#4975B9]">
              Preferences &amp; Help
            </p>
            <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-[0_4px_14px_rgba(18,27,48,0.04)]">
              {visibleDrawerItems
                .filter((item) => item.id === 'language' || item.id === 'support' || item.id === 'terms')
                .map((item) => {
                  if (item.id === 'language') {
                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          data-testid="drawer-item-language"
                          onClick={() => setLanguageMenuOpen((prev) => !prev)}
                          className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between text-left text-sm font-semibold text-[#121B30] hover:bg-[#ACC0ED]/20 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-3">
                            <span className="w-9 h-9 rounded-xl bg-[#ACC0ED]/40 border border-[#4975B9]/25 text-[#4975B9] inline-flex items-center justify-center shrink-0">
                              <Globe className="w-[18px] h-[18px]" aria-hidden="true" />
                            </span>
                            <span>{t.drawerChangeLanguage}</span>
                          </span>
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#F4F7FD] border border-[#4975B9]/25 text-[#121B30] text-[11px] font-bold">
                            {language}
                          </span>
                        </button>

                        {languageMenuOpen && (
                          <div
                            data-testid="drawer-language-options"
                            className="px-3 pb-3 pt-2 flex items-center gap-1.5 bg-[#F4F7FD] border-t border-[#4975B9]/15"
                          >
                            {UI_LANGUAGES.map((langOption) => {
                              const active = language === langOption;
                              return (
                                <button
                                  key={langOption}
                                  type="button"
                                  data-testid={`lang-option-${langOption.toLowerCase()}`}
                                  onClick={() => handleLanguageSelect(langOption)}
                                  className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                                    active
                                      ? 'bg-[#4975B9] text-white shadow-xs'
                                      : 'bg-white border border-[#4975B9]/30 text-[#121B30] hover:border-[#4975B9]'
                                  }`}
                                >
                                  {active && <Check className="w-3 h-3" aria-hidden="true" />}
                                  <span>{langOption}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const icon =
                    item.id === 'support' ? (
                      <HelpCircle className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <FileText className="w-[18px] h-[18px]" aria-hidden="true" />
                    );
                  const isSelected = Boolean(item.view && activeView === item.view);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`drawer-item-${item.id}`}
                      onClick={() => {
                        closeDrawerUncontrolledOnly();
                        if (item.view) {
                          onNavigate(item.view);
                        } else {
                          setDrawerOpen(false);
                        }
                      }}
                      aria-current={isSelected ? 'page' : undefined}
                      className={`w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between text-left text-sm transition-all active:scale-[0.99] cursor-pointer ${
                        isSelected
                          ? 'bg-[#4975B9] text-white font-bold'
                          : 'text-[#121B30] font-semibold hover:bg-[#ACC0ED]/20'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-[#ACC0ED]/40 border border-[#4975B9]/25 text-[#4975B9]'
                          }`}
                        >
                          {icon}
                        </span>
                        <span className="truncate">{t[item.labelKey]}</span>
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 shrink-0 ${isSelected ? 'text-white' : 'text-[#4975B9]/70'}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Gmail Workspace Card */}
          <div className="rounded-2xl bg-white border border-[#4975B9]/30 overflow-hidden shadow-[0_4px_14px_rgba(18,27,48,0.04)]">
            <button
              type="button"
              data-testid="drawer-gmail-btn"
              onClick={() => {
                closeDrawerUncontrolledOnly();
                onNavigate('gmail');
              }}
              aria-current={activeView === 'gmail' ? 'page' : undefined}
              className={`w-full min-h-[50px] px-3.5 py-2.5 flex items-center justify-between text-left text-sm transition-all active:scale-[0.99] cursor-pointer ${
                activeView === 'gmail'
                  ? 'bg-[#4975B9] text-white font-bold'
                  : 'text-[#121B30] font-semibold hover:bg-[#ACC0ED]/20'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                    activeView === 'gmail'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#ACC0ED]/40 border border-[#4975B9]/25 text-[#4975B9]'
                  }`}
                >
                  <Mail className="w-[18px] h-[18px]" aria-hidden="true" />
                </span>
                <span className="truncate">Gmail Workspace</span>
              </span>
              <ChevronRight
                className={`w-4 h-4 shrink-0 ${activeView === 'gmail' ? 'text-white' : 'text-[#4975B9]/70'}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Group 4: Log Out */}
          {visibleDrawerItems.some((item) => item.id === 'logout') && (
            <div className="rounded-2xl bg-white border border-rose-200 overflow-hidden shadow-[0_4px_14px_rgba(18,27,48,0.04)]">
              <button
                type="button"
                data-testid="drawer-item-logout"
                onClick={() => setLogoutConfirmOpen(true)}
                className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center gap-3 text-left text-sm font-bold text-rose-700 hover:bg-rose-50 active:scale-[0.99] transition-all cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 inline-flex items-center justify-center shrink-0">
                  <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
                </span>
                <span>{t.drawerLogOut}</span>
              </button>
            </div>
          )}
        </nav>

        {/* Drawer Bottom Actions */}
        <div className="px-4 py-3.5 border-t border-[#4975B9]/25 bg-white">
          <a
            href={directWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#41D181] hover:bg-[#34C273] active:scale-[0.98] text-[#000000] font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-[0_4px_14px_rgba(65,209,129,0.3)]"
          >
            <MessageCircle className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            <span>WhatsApp: +{settings.whatsappNumber || '916353894486'}</span>
          </a>
        </div>
      </aside>

      {/* Log Out Confirmation Dialog */}
      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="logout-confirm-dialog"
          className="fixed inset-0 z-[60] bg-[#121B30]/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border border-[#4975B9]/40 shadow-2xl max-w-sm w-full p-6 space-y-4 text-[#000000]">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <LogOut className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="text-center space-y-1.5">
              <h3 className="font-display font-extrabold text-lg text-[#000000]">
                {t.logoutConfirmTitle}
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {t.logoutConfirmMessage}
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="logout-cancel-btn"
                onClick={() => setLogoutConfirmOpen(false)}
                className="flex-1 h-11 rounded-xl border border-[#4975B9]/40 bg-white hover:bg-[#ACC0ED]/25 text-[#000000] font-bold text-sm cursor-pointer transition-colors"
              >
                {t.cancelLabel}
              </button>
              <button
                type="button"
                data-testid="logout-confirm-btn"
                onClick={() => void handleConfirmLogout()}
                className="flex-1 h-11 rounded-xl bg-[#4975B9] hover:bg-[#3A63A4] active:scale-95 text-white font-bold text-sm cursor-pointer shadow-sm transition-all"
              >
                {t.logoutConfirmAction}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom Navigation Bar matching reference: My Orders | + Create Order | Menu */}
      <nav
        aria-label="Bottom Navigation"
        data-testid="bottom-navigation"
        className="md:hidden gd-bottom-nav-bar fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg mx-auto h-[72px] px-3 sm:px-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          {/* 1. LEFT: My Orders */}
          <button
            type="button"
            data-testid="nav-my-orders"
            onClick={() => onNavigate('my-orders')}
            aria-label="My Orders"
            aria-current={
              activeView === 'my-orders' || activeView === 'confirm' ? 'page' : undefined
            }
            className="gd-bottom-nav-side-btn flex flex-col items-center justify-center min-h-[54px] px-2 rounded-2xl cursor-pointer select-none justify-self-center focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <HomeIconSlot
              slotId="home-nav-orders"
              basePx={24}
              defaultClassName="w-6 h-6 shrink-0"
              renderDefault={({ className, style }) => (
                <List className={className} style={style} strokeWidth={2.4} aria-hidden="true" />
              )}
            />
            <span className="text-[12.5px] font-bold leading-tight mt-1 tracking-[-0.01em] whitespace-nowrap">
              My Orders
            </span>
          </button>

          {/* 2. CENTER: + Create Order (Prominent Blue Gradient Pill) */}
          <button
            type="button"
            data-testid="nav-create-order"
            onClick={() => (onCreateNewOrder ? onCreateNewOrder() : onNavigate('home'))}
            aria-label="Create Order"
            aria-current={
              activeView === 'home' ||
              activeView === 'services' ||
              activeView === 'service-detail'
                ? 'page'
                : undefined
            }
            className="gd-bottom-nav-create-pill inline-flex items-center justify-center gap-2 h-[50px] px-6 sm:px-8 rounded-full font-display font-bold text-[15.5px] leading-none tracking-[-0.01em] whitespace-nowrap cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <HomeIconSlot
              slotId="home-nav-create-order"
              basePx={18}
              defaultClassName="w-[18px] h-[18px] stroke-[2.8] shrink-0 text-white"
              renderDefault={({ className, style }) => (
                <Plus className={className} style={style} aria-hidden="true" />
              )}
            />
            <span className="text-white">Create Order</span>
          </button>

          {/* 3. RIGHT: Menu */}
          <button
            type="button"
            data-testid="nav-menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Menu"
            aria-expanded={drawerOpen}
            aria-controls="site-slide-menu"
            className="gd-bottom-nav-side-btn flex flex-col items-center justify-center min-h-[54px] px-3 rounded-2xl cursor-pointer select-none justify-self-center focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <HomeIconSlot
              slotId="home-nav-menu"
              basePx={24}
              defaultClassName="w-6 h-6 shrink-0"
              renderDefault={({ className, style }) => (
                <Menu className={className} style={style} strokeWidth={2.4} aria-hidden="true" />
              )}
            />
            <span className="text-[12.5px] font-bold leading-tight mt-1 tracking-[-0.01em] whitespace-nowrap">
              Menu
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
