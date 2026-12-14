import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  Check,
  ChevronRight,
  FileText,
  Globe,
  HelpCircle,
  History,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { auth } from '../lib/firebase';
import type { AppView, ServiceCategory, SiteSettings, UiLanguage } from '../types/design';
import { UI_LANGUAGES } from '../types/design';
import { resolveAssetUrl, resolveAssetUrlWithFallback } from '../utils/assetUrl';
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
import { SafeImage } from './SafeImage';

const DEFAULT_HEADER_LOGO = '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png';

interface HeaderProps {
  activeView: AppView;
  settings: SiteSettings;
  unreadNotificationCount?: number;
  drawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
  logoutConfirmOpen?: boolean;
  onLogoutConfirmOpenChange?: (open: boolean) => void;
  onNavigate: (view: AppView) => void;
  onSelectMenuDestination: (view: AppView, category?: ServiceCategory | 'ALL') => void;
  onOpenNotifications?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  settings,
  unreadNotificationCount = 0,
  drawerOpen: controlledDrawerOpen,
  onDrawerOpenChange,
  logoutConfirmOpen: controlledLogoutConfirmOpen,
  onLogoutConfirmOpenChange,
  onNavigate,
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
  }, [drawerOpen, activeView]);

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
    firebaseUser?.emailVerified
  );
  const visibleDrawerItems = getVisibleDrawerMenuItems(isOwnerSignedIn);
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
        return <Home className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />;
      case 'my-orders':
        return <History className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />;
      case 'profile':
        return <User className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />;
    }
  };

  const isBottomTabActive = (view: AppView): boolean => {
    if (view === 'home') {
      return (
        activeView === 'home' ||
        activeView === 'services' ||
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
      {/* Dark Navy Top App Header */}
      <header className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] bg-[#121B30]/95 backdrop-blur-md border-b border-[#4975B9]/40 shadow-[0_4px_20px_rgba(18,27,48,0.35)] text-white">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-15 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">


            <button
              type="button"
              data-testid="header-brand-btn"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-2 text-left min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ACC0ED] rounded-xl"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white border border-[#ACC0ED]/70 p-0.5 flex items-center justify-center shrink-0 shadow-xs overflow-hidden gd-icon-blink-glow">
                {(() => {
                  const cleanLogo =
                    settings.logoUrl === '/icons/icon-192.png'
                      ? DEFAULT_HEADER_LOGO
                      : (settings.logoUrl || '').trim();
                  return (
                    <SafeImage
                      src={cleanLogo}
                      fallbackSrc={cleanLogo}
                      alt="gurudevstudio.official"
                      className="w-full h-full object-contain rounded-lg"
                      fallbackLabel="GD"
                      eager
                    />
                  );
                })()}
              </div>
              <div className="min-w-0">
                <span className="block font-display font-extrabold text-[13px] sm:text-[15px] tracking-tight text-white whitespace-nowrap">
                  gurudevstudio.official
                </span>
                <span className="hidden sm:block text-[10px] font-semibold text-[#ACC0ED] truncate">
                  {settings.bannerSubtitle || 'Creative Design & Video Studio'}
                </span>
              </div>
            </button>
          </div>

          {/* Desktop Inline Navigation Links */}
          <nav
            aria-label="Desktop Navigation"
            className="hidden md:flex items-center gap-1 px-1.5 py-1 rounded-2xl bg-[#4975B9]/20 border border-[#4975B9]/40"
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
                      ? 'bg-[#4975B9] text-white shadow-[0_2px_10px_rgba(73,117,185,0.45)]'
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
              onClick={() => onNavigate('home')}
              aria-current={activeView === 'home' ? 'page' : undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#4975B9] hover:bg-[#3A63A4] text-white shadow-[0_3px_12px_rgba(73,117,185,0.5)] border border-[#ACC0ED]/40 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{t.navCreateOrder}</span>
            </button>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Notification Bell Icon with Unread Badge */}
            <button
              type="button"
              data-testid="header-notification-bell"
              onClick={onOpenNotifications}
              aria-label={
                unreadNotificationCount > 0
                  ? `Notifications (${unreadNotificationCount} unread)`
                  : 'Studio Notifications'
              }
              className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-white bg-[#4975B9]/35 hover:bg-[#4975B9] border border-[#4975B9]/60 hover:border-[#ACC0ED] inline-flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ACC0ED]"
            >
              <Bell className="w-[18px] h-[18px] sm:w-5 sm:h-5 text-white gd-svg-blink-glow" aria-hidden="true" />
              {unreadNotificationCount > 0 && (
                <span
                  data-testid="header-notification-badge"
                  className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 bg-[#41D181] text-[#000000] font-extrabold text-[10px] rounded-full flex items-center justify-center border-2 border-[#121B30] shadow-xs"
                >
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>

            <a
              href={directWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="header-whatsapp-support-btn"
              aria-label={t.supportCta}
              className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl bg-[#41D181] hover:bg-[#34C273] active:scale-95 text-[11px] sm:text-xs font-extrabold text-[#000000] inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shadow-[0_4px_14px_rgba(65,209,129,0.35)] transition-all duration-150"
            >
              <MessageCircle className="w-4 h-4 gd-svg-blink-glow" aria-hidden="true" />
              <span className="hidden xs:inline sm:inline">{t.supportCta}</span>
            </a>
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

      {/* Left Sliding Light Drawer Menu */}
      <aside
        id="site-slide-menu"
        data-testid="left-slide-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Website Menu"
        aria-hidden={!drawerOpen}
        className={`fixed top-0 left-0 bottom-0 z-50 w-80 max-w-[86vw] bg-white border-r border-[#4975B9]/35 shadow-[12px_0_40px_rgba(18,27,48,0.28)] flex flex-col transition-[transform,visibility] duration-200 ease-out ${
          drawerOpen
            ? 'translate-x-0 visible pointer-events-auto'
            : '-translate-x-full invisible pointer-events-none'
        }`}
      >
        {/* Drawer Header: Menu Heading + Close (X) Button */}
        <div className="px-4 py-4 border-b border-[#4975B9]/40 flex items-center justify-between gap-3 bg-[#121B30] text-white">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-6 rounded-full bg-[#41D181]" aria-hidden="true" />
            <h2 className="font-display font-extrabold text-lg text-white">
              {t.drawerTitle}
            </h2>
          </div>

          <button
            type="button"
            data-testid="drawer-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu"
            className="w-10 h-10 rounded-full bg-[#4975B9] hover:bg-[#3A63A4] active:scale-95 text-white inline-flex items-center justify-center shadow-[0_4px_14px_rgba(73,117,185,0.3)] cursor-pointer transition-all"
          >
            <X className="w-6 h-6" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Top Profile Card */}
        <div className="px-4 pt-4 pb-2">
          <button
            type="button"
            data-testid="drawer-profile-card"
            onClick={() => {
              closeDrawerUncontrolledOnly();
              onNavigate('profile');
            }}
            className="w-full p-3.5 rounded-2xl bg-[#ACC0ED]/30 border border-[#4975B9]/35 hover:border-[#4975B9] flex items-center justify-between gap-3 text-left transition-all cursor-pointer group shadow-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-white border-2 border-[#4975B9]/60 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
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
                  <p className="font-display font-extrabold text-sm text-[#000000] truncate">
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
        </div>

        {/* Drawer Menu Options */}
        <nav
          aria-label="Slide-in Navigation Menu"
          className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5"
        >
          {visibleDrawerItems.map((item) => {
            if (item.id === 'language') {
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#4975B9]/30 bg-white overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    data-testid="drawer-item-language"
                    onClick={() => setLanguageMenuOpen((prev) => !prev)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between text-left text-sm font-semibold text-[#000000] hover:bg-[#ACC0ED]/25 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[#ACC0ED]/40 border border-[#4975B9]/30 text-[#4975B9] inline-flex items-center justify-center shrink-0 gd-icon-blink-glow">
                        <Globe className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <span>{t.drawerChangeLanguage}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#ACC0ED]/45 border border-[#4975B9]/30 text-[#000000] text-[11px] font-bold">
                      {language}
                    </span>
                  </button>

                  {languageMenuOpen && (
                    <div
                      data-testid="drawer-language-options"
                      className="px-3 pb-3 pt-1 flex items-center gap-1.5 bg-[#ACC0ED]/20 border-t border-[#4975B9]/25"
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
                                : 'bg-white border border-[#4975B9]/35 text-[#000000] hover:border-[#4975B9]'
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

            if (item.id === 'logout') {
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid="drawer-item-logout"
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-left text-sm font-bold text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 transition-colors cursor-pointer mt-2"
                >
                  <span className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 inline-flex items-center justify-center shrink-0">
                    <LogOut className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span>{t.drawerLogOut}</span>
                </button>
              );
            }

            const icon =
              item.id === 'home' ? (
                <Home className="w-5 h-5" aria-hidden="true" />
              ) : item.id === 'admin' ? (
                <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              ) : item.id === 'support' ? (
                <HelpCircle className="w-5 h-5" aria-hidden="true" />
              ) : (
                <FileText className="w-5 h-5" aria-hidden="true" />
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
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-left text-sm transition-all active:scale-[0.98] cursor-pointer shadow-xs ${
                  isSelected
                    ? 'bg-[#4975B9] text-white font-bold shadow-[0_4px_14px_rgba(73,117,185,0.3)]'
                    : 'bg-white border border-[#4975B9]/30 text-[#000000] font-semibold hover:bg-[#ACC0ED]/25 hover:border-[#4975B9]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 gd-icon-blink-glow ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-[#ACC0ED]/40 border border-[#4975B9]/30 text-[#4975B9]'
                    }`}
                  >
                    {icon}
                  </span>
                  <span className="truncate">{t[item.labelKey]}</span>
                </span>
                <ChevronRight
                  className={`w-5 h-5 shrink-0 ${isSelected ? 'text-white' : 'text-[#4975B9]'}`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </nav>

        {/* Drawer Bottom Actions */}
        <div className="px-4 py-3.5 border-t border-[#4975B9]/30 bg-[#ACC0ED]/25 space-y-2">
          <a
            href={directWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#41D181] hover:bg-[#34C273] active:scale-[0.98] text-[#000000] font-extrabold text-xs flex items-center justify-center gap-2 transition-all shadow-[0_4px_14px_rgba(65,209,129,0.3)]"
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

      {/* Fixed Mobile Bottom Navigation Bar: My Orders | + Create Order | Menu */}
      <nav
        aria-label="Bottom Navigation"
        data-testid="bottom-navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#121B30]/95 backdrop-blur-xl border-t border-[#4975B9]/50 shadow-[0_-6px_26px_rgba(18,27,48,0.42)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="max-w-lg mx-auto h-[68px] px-3 grid grid-cols-3 items-center gap-2">
          {/* 1. My Orders */}
          <button
            type="button"
            data-testid="nav-my-orders"
            onClick={() => onNavigate('my-orders')}
            aria-current={activeView === 'my-orders' || activeView === 'confirm' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center min-h-[50px] h-[54px] rounded-2xl transition-all duration-200 active:scale-95 cursor-pointer select-none ${
              activeView === 'my-orders' || activeView === 'confirm'
                ? 'bg-[#4975B9]/30 text-white border border-[#ACC0ED]/40'
                : 'text-[#ACC0ED] hover:text-white hover:bg-white/10'
            }`}
          >
            <History className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            <span
              className={`text-[11px] leading-none mt-1 whitespace-nowrap truncate max-w-full px-1 ${
                activeView === 'my-orders' || activeView === 'confirm'
                  ? 'font-extrabold text-white'
                  : 'font-semibold'
              }`}
            >
              {t.navHistory}
            </span>
          </button>

          {/* 2. + Create Order (Center Highlighted Blue CTA Button) */}
          <button
            type="button"
            data-testid="nav-create-order"
            onClick={() => onNavigate('home')}
            aria-current={activeView === 'home' ? 'page' : undefined}
            className="flex flex-col items-center justify-center -mt-3 h-[56px] rounded-2xl bg-[#4975B9] hover:bg-[#3A63A4] text-white border border-[#ACC0ED]/50 shadow-[0_8px_22px_rgba(73,117,185,0.58)] transition-all duration-200 active:scale-95 cursor-pointer select-none px-2"
          >
            <span className="inline-flex items-center gap-1 font-display font-extrabold text-xs whitespace-nowrap">
              <Plus className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
              <span>{t.navCreateOrder}</span>
            </span>
          </button>

          {/* 3. Menu (Opens Slide Drawer) */}
          <button
            type="button"
            data-testid="nav-menu"
            onClick={() => setDrawerOpen(true)}
            aria-expanded={drawerOpen}
            aria-controls="site-slide-menu"
            className={`flex flex-col items-center justify-center min-h-[50px] h-[54px] rounded-2xl transition-all duration-200 active:scale-95 cursor-pointer select-none ${
              drawerOpen
                ? 'bg-[#4975B9]/30 text-white border border-[#ACC0ED]/40'
                : 'text-[#ACC0ED] hover:text-white hover:bg-white/10'
            }`}
          >
            <Menu className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            <span className="text-[11px] leading-none mt-1 font-semibold whitespace-nowrap truncate max-w-full px-1">
              {t.navMenu}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
