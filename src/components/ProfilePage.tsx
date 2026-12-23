import React, { useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  BadgeCheck,
  Check,
  Globe,
  History,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { auth, googleProvider } from '../lib/firebase';
import type { AppView, SiteSettings } from '../types/design';
import { UI_LANGUAGES } from '../types/design';
import { markPendingOAuthReturnView } from '../utils/androidNavigation';
import { resolveAssetUrl } from '../utils/assetUrl';
import { shouldShowAdminDrawerItem } from '../utils/menuConfig';
import {
  clearCustomerLocalSession,
  loadCustomerLocalProfile,
  resolveOfficialOwnerProfile,
  saveCustomerLocalProfile,
} from '../utils/profileUtils';

interface ProfilePageProps {
  settings: SiteSettings;
  onNavigate: (view: AppView) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  settings,
  onNavigate,
}) => {
  const { language, setLanguage, t } = useLanguage();

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [customerProfile, setCustomerProfile] = useState(() => loadCustomerLocalProfile());
  const [nameInput, setNameInput] = useState(customerProfile.name);
  const [mobileInput, setMobileInput] = useState(customerProfile.mobile);
  const [savedNotice, setSavedNotice] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [customerPhotoFailed, setCustomerPhotoFailed] = useState(false);
  const [ownerPhotoFailed, setOwnerPhotoFailed] = useState(false);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In redirect could not be completed.'
      );
    });
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  const ownerInfo = resolveOfficialOwnerProfile(settings.ownerProfilePhotoUrl);
  const resolvedOwnerPhotoUrl = resolveAssetUrl(ownerInfo.photoUrl);
  const resolvedCustomerPhotoUrl = resolveAssetUrl(firebaseUser?.photoURL);
  const isOwnerSignedIn = shouldShowAdminDrawerItem(
    firebaseUser?.email,
    firebaseUser?.emailVerified,
    firebaseUser?.uid ?? null
  );

  useEffect(() => {
    setCustomerPhotoFailed(false);
  }, [resolvedCustomerPhotoUrl]);

  useEffect(() => {
    setOwnerPhotoFailed(false);
  }, [resolvedOwnerPhotoUrl]);

  const handleSaveCustomerDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const saved = saveCustomerLocalProfile({
      name: nameInput,
      mobile: mobileInput,
    });
    setCustomerProfile(saved);
    setNameInput(saved.name);
    setMobileInput(saved.mobile);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2600);
  };

  const handleCustomerGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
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
          markPendingOAuthReturnView('profile');
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Google Sign-In could not be completed.'
          );
          return;
        }
      }
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.'
      );
    }
  };

  const handleSignOut = async () => {
    clearCustomerLocalSession();
    setCustomerProfile({ name: '', mobile: '' });
    setNameInput('');
    setMobileInput('');
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  return (
    <section
      data-testid="profile-page"
      aria-labelledby="profile-heading"
      className="max-w-4xl mx-auto px-4 sm:px-6 space-y-5 sm:space-y-6"
    >
      {/* Header Summary Card */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 space-y-2 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[#4975B9] text-xs font-bold">
          <User className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
          <span>{t.navProfile}</span>
        </span>
        <h1
          id="profile-heading"
          className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]"
        >
          {t.profileHeading}
        </h1>
        <p className="text-xs sm:text-sm text-[#000000]/75">{t.profileSubheading}</p>
      </div>

      {/* Customer Account Section (Strictly Separated from Owner Card) */}
      <div
        data-testid="customer-profile-card"
        className="gd-card rounded-3xl p-5 sm:p-6 space-y-5 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#ACC0ED]">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-[#ACC0ED]/35 border border-[#ACC0ED] overflow-hidden flex items-center justify-center shrink-0 gd-icon-blink-glow">
              {firebaseUser && !isOwnerSignedIn && resolvedCustomerPhotoUrl && !customerPhotoFailed ? (
                <img
                  src={resolvedCustomerPhotoUrl}
                  alt={firebaseUser.displayName || 'Customer'}
                  referrerPolicy="no-referrer"
                  onError={() => setCustomerPhotoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-8 h-8 text-[#4975B9]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
                {t.customerSectionTitle}
              </p>
              <h2 className="font-display font-extrabold text-lg text-[#000000] truncate">
                {firebaseUser && !isOwnerSignedIn
                  ? firebaseUser.displayName || firebaseUser.email
                  : customerProfile.name || t.drawerGuestName}
              </h2>
              <p className="text-xs text-[#000000]/65 truncate">
                {firebaseUser && !isOwnerSignedIn
                  ? firebaseUser.email
                  : customerProfile.mobile
                    ? `WhatsApp: +91 ${customerProfile.mobile}`
                    : t.drawerGuestSub}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => void handleCustomerGoogleSignIn()}
                className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                {t.signInGoogleLabel}
              </button>
            )}
            {(firebaseUser || customerProfile.name || customerProfile.mobile) && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#4975B9] border border-[#ACC0ED] hover:border-[#4975B9] text-[#4975B9] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-xs"
              >
                <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>{t.drawerLogOut}</span>
              </button>
            )}
          </div>
        </div>

        {authError && (
          <p className="text-xs text-[#000000] bg-[#ACC0ED]/35 border border-[#ACC0ED] rounded-xl px-3 py-2">
            {authError}
          </p>
        )}

        <form onSubmit={handleSaveCustomerDetails} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#000000]">Your Name</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Enter your name"
              className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#000000]">
              WhatsApp Mobile Number (10 digits)
            </label>
            <div className="relative">
              <Phone
                className="w-5 h-5 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="tel"
                inputMode="numeric"
                value={mobileInput}
                onChange={(e) => setMobileInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit WhatsApp number"
                className="w-full h-11 pl-11 pr-3.5 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 font-mono-tabular focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all"
              />
            </div>
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="gd-btn-green px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                {savedNotice ? (
                  <>
                    <Check className="w-5 h-5" aria-hidden="true" />
                    <span>Profile Saved</span>
                  </>
                ) : (
                  <span>Save Customer Info</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onNavigate('my-orders')}
                className="gd-glow-btn-blue px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <History className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
                <span>{t.myOrdersLabel}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Language Preference Strip */}
        <div className="pt-4 border-t border-[#ACC0ED] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#000000]">
            <Globe className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
            <span>{t.drawerChangeLanguage}</span>
          </div>
          <div className="flex items-center gap-2">
            {UI_LANGUAGES.map((langOption) => {
              const active = language === langOption;
              return (
                <button
                  key={langOption}
                  type="button"
                  onClick={() => setLanguage(langOption)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                    active
                      ? 'bg-[#4975B9] text-white shadow-[0_4px_14px_rgba(73,117,185,0.28)]'
                      : 'bg-white border border-[#ACC0ED] text-[#000000] hover:border-[#4975B9] hover:bg-[#ACC0ED]/25 shadow-xs'
                  }`}
                >
                  {langOption}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Official Website Owner Profile Card — Strictly Shubh Patel (shubhpatel909455@gmail.com) */}
      <div
        data-testid="official-owner-profile-card"
        className="gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#4975B9]/40 shadow-[0_4px_20px_rgba(18,27,48,0.1)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#ACC0ED]/35 border-2 border-[#4975B9] shadow-sm overflow-hidden flex items-center justify-center shrink-0">
              {resolvedOwnerPhotoUrl && !ownerPhotoFailed ? (
                <img
                  src={resolvedOwnerPhotoUrl}
                  alt={ownerInfo.name}
                  referrerPolicy="no-referrer"
                  onError={() => setOwnerPhotoFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-display font-extrabold text-xl text-[#4975B9]">SP</span>
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#000000]/65">
                  {t.ownerSectionTitle}
                </span>
                <span
                  data-testid="owner-verified-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#41D181] text-[#000000] text-[11px] font-extrabold"
                >
                  <BadgeCheck className="w-[18px] h-[18px] gd-svg-blink-glow" aria-hidden="true" />
                  <span>{t.ownerVerifiedLabel}</span>
                </span>
              </div>

              <h2
                data-testid="owner-name"
                className="font-display font-extrabold text-xl text-[#000000] truncate"
              >
                {ownerInfo.name}
              </h2>

              <p className="text-xs font-bold text-[#4975B9]">{t.ownerRoleLabel}</p>

              <p
                data-testid="owner-email"
                className="text-xs text-[#000000]/75 inline-flex items-center gap-1.5 font-mono-tabular break-all"
              >
                <Mail className="w-[18px] h-[18px] text-[#4975B9] shrink-0" aria-hidden="true" />
                <span>{ownerInfo.email}</span>
              </p>
            </div>
          </div>

          {isOwnerSignedIn && firebaseUser?.emailVerified && (
            <button
              type="button"
              data-testid="profile-open-admin-btn"
              onClick={() => onNavigate('admin')}
              className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Open Admin Panel</span>
            </button>
          )}
        </div>
      </div>

      {/* Gmail Workspace Card */}
      <div
        data-testid="profile-gmail-card"
        className="gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#ACC0ED] shadow-[0_4px_20px_rgba(18,27,48,0.08)]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#ACC0ED]/35 border border-[#4975B9]/30 text-[#4975B9] flex items-center justify-center shrink-0">
              <Mail className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-[#121B30]">
                Gmail Workspace
              </h2>
              <p className="text-xs sm:text-sm text-[#000000]/70 leading-relaxed">
                Connect your Google account to read, search, organize, and send studio emails with explicit confirmation.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="profile-open-gmail-btn"
            onClick={() => onNavigate('gmail')}
            className="gd-glow-btn-royal px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
            <span>Open Gmail</span>
          </button>
        </div>
      </div>
    </section>
  );
};
