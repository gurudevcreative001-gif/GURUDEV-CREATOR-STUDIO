import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Play,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { updateSiteSettings } from '../../services/firebaseService';
import type {
  PhotoLockMap,
  SiteSettings,
  SplashScreenConfig,
  SplashScreenLogoSize,
} from '../../types/design';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  appendCacheBustVersion,
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
  validateCategoryLogoFile,
} from '../../utils/mediaUpload';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
} from '../../utils/photoLockUtils';
import {
  DEFAULT_SPLASH_LOGO_URL,
  SPLASH_LOGO_LOCK_KEY,
  resolveSplashLogoUrl,
  writeCachedSplashLogoUrl,
} from '../../utils/splashLogoUtils';
import { BouncingDots } from '../Loaders';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface AdminSplashScreenPanelProps {
  settings: SiteSettings;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

const BG_COLOR_PRESETS = [
  { label: 'Dark Navy', color: '#0B0F19' },
  { label: 'Deep Midnight', color: '#0D1526' },
  { label: 'Pure Black', color: '#000000' },
  { label: 'Royal Indigo', color: '#1E1B4B' },
  { label: 'Rich Slate', color: '#111827' },
  { label: 'Deep Sapphire', color: '#0F172A' },
];

const DURATION_PRESETS = [
  { label: '1.0s (Fast)', value: 1.0 },
  { label: '1.5s (Standard)', value: 1.5 },
  { label: '2.0s (Smooth)', value: 2.0 },
  { label: '2.5s (Relaxed)', value: 2.5 },
  { label: '3.0s (Showcase)', value: 3.0 },
];

const LOGO_SIZES: Array<{ id: SplashScreenLogoSize; label: string; px: number; desc: string }> = [
  { id: 'sm', label: 'Small', px: 165, desc: 'Compact logo (165px)' },
  { id: 'md', label: 'Medium', px: 215, desc: 'Balanced logo (215px)' },
  { id: 'lg', label: 'Large (Recommended)', px: 255, desc: 'Prominent & clear (255px)' },
  { id: 'xl', label: 'Extra Large', px: 320, desc: 'Hero display (320px)' },
];

export const AdminSplashScreenPanel: React.FC<AdminSplashScreenPanelProps> = ({
  settings,
  onLockedPhotosUpdated,
}) => {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialConfig = useMemo<SplashScreenConfig>(() => {
    const raw = settings.splashScreenSettings;
    return {
      enabled: raw?.enabled !== false,
      logoUrl: raw?.logoUrl || settings.splashLogoUrl || '',
      durationSeconds: raw?.durationSeconds ?? 1.5,
      backgroundColor: raw?.backgroundColor || '#0B0F19',
      logoSize: raw?.logoSize || 'lg',
      glowEffect: raw?.glowEffect !== false,
      showBrandName: raw?.showBrandName ?? true,
      tagline: raw?.tagline || settings.bannerSubtitle || 'YOUR CREATIVE DESIGN & VIDEO PARTNER',
    };
  }, [settings.splashScreenSettings, settings.splashLogoUrl, settings.bannerSubtitle]);

  const [formConfig, setFormConfig] = useState<SplashScreenConfig>(initialConfig);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [saving, setSaving] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [previewAnimationKey, setPreviewAnimationKey] = useState(0);

  const locked = isPhotoLocked(settings.lockedPhotos, SPLASH_LOGO_LOCK_KEY);

  const isDirty = useMemo(() => {
    return (
      formConfig.enabled !== initialConfig.enabled ||
      formConfig.logoUrl !== initialConfig.logoUrl ||
      formConfig.durationSeconds !== initialConfig.durationSeconds ||
      formConfig.backgroundColor !== initialConfig.backgroundColor ||
      formConfig.logoSize !== initialConfig.logoSize ||
      formConfig.glowEffect !== initialConfig.glowEffect ||
      formConfig.showBrandName !== initialConfig.showBrandName ||
      (formConfig.tagline || '') !== (initialConfig.tagline || '') ||
      selectedFile !== null
    );
  }, [formConfig, initialConfig, selectedFile]);

  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  // Hydrate cleanly when live Firestore settings arrive while user hasn't started editing
  useEffect(() => {
    if (!isDirtyRef.current && !saving && !uploading) {
      setFormConfig(initialConfig);
    }
  }, [initialConfig, saving, uploading]);

  // Revoke preview blob URL on unmount
  useEffect(() => {
    return () => {
      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(localPreviewUrl);
        } catch {
          // Ignore revoke cleanup errors
        }
      }
    };
  }, [localPreviewUrl]);

  // Handle file selection from phone gallery or file picker (PNG, JPG, WEBP)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);

    if (locked) {
      setErrorMsg(formatPhotoLockedWarning('Splash Screen Logo'));
      e.target.value = '';
      return;
    }

    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateCategoryLogoFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl);
    }

    const preview = URL.createObjectURL(file);
    setSelectedFile(file);
    setLocalPreviewUrl(preview);
    setPreviewAnimationKey((prev) => prev + 1);
    setStatusMsg(`Selected "${file.name}". Click "Save Changes" to upload and apply live!`);
  };

  // Replay live mockup animation
  const handleReplayAnimation = () => {
    setPreviewAnimationKey((prev) => prev + 1);
  };

  // Save changes to Firestore
  const handleSaveChanges = async () => {
    if (saving || uploading) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (locked && (selectedFile || formConfig.logoUrl !== initialConfig.logoUrl)) {
      setErrorMsg(formatPhotoLockedWarning('Splash Screen Logo'));
      return;
    }

    setSaving(true);
    const previousCustomLogoUrl = initialConfig.logoUrl || settings.splashLogoUrl || '';
    let finalLogoUrl = formConfig.logoUrl;

    try {
      // 1. Upload new file if selected
      if (selectedFile) {
        setUploading(true);
        setUploadPercent(10);

        const uploadRes = await uploadAdminWebsitePhoto({
          file: selectedFile,
          folder: 'brand',
          maxWidth: 1400,
          onProgress: (pct) => setUploadPercent(pct),
        });

        if (!uploadRes.url) {
          throw new Error('Photo upload failed. No URL returned from storage.');
        }

        finalLogoUrl = appendCacheBustVersion(uploadRes.url);
      }

      // 2. Prepare updated settings
      const updatedConfig: SplashScreenConfig = {
        ...formConfig,
        logoUrl: finalLogoUrl,
      };

      const updatedSettings: SiteSettings = {
        ...settings,
        splashLogoUrl: finalLogoUrl,
        splashScreenSettings: updatedConfig,
      };

      await updateSiteSettings(updatedSettings);

      // 3. Cache locally for instant PWA startup
      writeCachedSplashLogoUrl(finalLogoUrl || '');

      // Safely purge replaced custom splash logo from storage if no longer used
      if (
        previousCustomLogoUrl &&
        previousCustomLogoUrl !== finalLogoUrl &&
        shouldDeleteStorageMediaUrl(previousCustomLogoUrl, updatedSettings, [])
      ) {
        void deleteAdminWebsitePhoto(previousCustomLogoUrl);
      }

      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localPreviewUrl);
      }
      setLocalPreviewUrl(null);
      setSelectedFile(null);
      setFormConfig(updatedConfig);
      setPreviewAnimationKey((prev) => prev + 1);
      setStatusMsg('Splash Screen Settings saved successfully! Synced live to Website & Installed PWA.');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to save splash screen settings.'));
    } finally {
      setSaving(false);
      setUploading(false);
      setUploadPercent(0);
    }
  };

  // Remove custom logo and restore default studio logo
  const handleRemoveLogo = async () => {
    if (locked) {
      setErrorMsg(formatPhotoLockedWarning('Splash Screen Logo'));
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const previousCustomLogoUrl = initialConfig.logoUrl || settings.splashLogoUrl || '';

    try {
      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localPreviewUrl);
      }
      setLocalPreviewUrl(null);
      setSelectedFile(null);

      const updatedConfig: SplashScreenConfig = {
        ...formConfig,
        logoUrl: '',
      };

      const updatedSettings: SiteSettings = {
        ...settings,
        splashLogoUrl: '',
        splashScreenSettings: updatedConfig,
      };

      await updateSiteSettings(updatedSettings);
      writeCachedSplashLogoUrl('');

      if (
        previousCustomLogoUrl &&
        shouldDeleteStorageMediaUrl(previousCustomLogoUrl, updatedSettings, [])
      ) {
        void deleteAdminWebsitePhoto(previousCustomLogoUrl);
      }

      setFormConfig(updatedConfig);
      setDeleteConfirmOpen(false);
      setPreviewAnimationKey((prev) => prev + 1);
      setStatusMsg('Custom splash logo removed. Default studio logo restored.');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to restore default splash logo.'));
    } finally {
      setSaving(false);
    }
  };

  // Resolve preview image URL
  const activeLogoUrl = useMemo(() => {
    if (localPreviewUrl) return localPreviewUrl;
    if (formConfig.logoUrl) return resolveAssetUrl(formConfig.logoUrl) || resolveAssetUrl(DEFAULT_SPLASH_LOGO_URL);
    return resolveAssetUrl(resolveSplashLogoUrl({ ...settings, splashScreenSettings: formConfig })) || resolveAssetUrl(DEFAULT_SPLASH_LOGO_URL);
  }, [localPreviewUrl, formConfig, settings]);

  const activeSizeConfig = useMemo(() => {
    const size = formConfig.logoSize;
    if (typeof size === 'number') {
      return { px: size, maxW: `${size}px` };
    }
    const found = LOGO_SIZES.find((s) => s.id === size);
    return found ? { px: found.px, maxW: `${found.px}px` } : { px: 255, maxW: '255px' };
  }, [formConfig.logoSize]);

  return (
    <div className="space-y-6 pb-12" data-testid="admin-splash-screen-panel">
      {/* Header Banner */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-[#4975B9]/30 shadow-[0_4px_20px_rgba(18,27,48,0.06)]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ACC0ED]/30 border border-[#4975B9]/30 text-[#121B30] text-[11px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
            <span>Website Opening Logo System</span>
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30]">
            Splash Screen Settings
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Customize the premium opening screen that customers see when opening your website or
            installed PWA. Upload a transparent logo, set durations, adjust background colors, and
            preview live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <PhotoLockToggleButton
            lockKey={SPLASH_LOGO_LOCK_KEY}
            url={activeLogoUrl}
            locked={locked}
            label="Splash Screen Logo"
            disabled={saving || uploading}
            onChanged={(next, isNowLocked) => {
              onLockedPhotosUpdated?.(normalizeLockedPhotosMap(next));
              setStatusMsg(
                isNowLocked
                  ? 'Splash Screen Logo locked permanently. Unlock it before replacing or restoring.'
                  : 'Splash Screen Logo unlocked. You can now change or restore the logo.'
              );
            }}
            onError={(e) => setErrorMsg(e)}
          />

          <button
            type="button"
            data-testid="splash-screen-save-btn"
            onClick={() => void handleSaveChanges()}
            disabled={saving || uploading || (!isDirty && !selectedFile)}
            className="gd-glow-btn-royal px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
          >
            {saving ? (
              <>
                <BouncingDots size="sm" variant="white" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Notifications */}
      {statusMsg && (
        <div
          role="status"
          className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2.5">
            <X className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Grid: Controls on Left, Live Interactive Phone Mockup on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Controls & Settings (7 cols on lg) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Card 1: Logo Upload & Management */}
          <div
            className={`gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#4975B9]/20 space-y-5 shadow-xs ${
              locked ? LOCKED_CARD_CLASS : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#ACC0ED]/30 text-[#4975B9] flex items-center justify-center font-bold text-sm">
                  1
                </span>
                <div>
                  <h2 className="font-display font-bold text-base text-[#121B30]">
                    Splash Logo Management
                  </h2>
                  <p className="text-xs text-slate-500">
                    Upload a high-quality logo from phone gallery or computer (PNG, JPG, WEBP).
                  </p>
                </div>
              </div>
              <PhotoLockBadge locked={locked} />
            </div>

            {/* Current Logo Thumbnail + Upload Controls */}
            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div
                className="relative w-28 h-28 rounded-2xl p-3 flex items-center justify-center shadow-inner overflow-hidden shrink-0 border border-slate-700"
                style={{ backgroundColor: formConfig.backgroundColor }}
              >
                {formConfig.glowEffect && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background: 'radial-gradient(circle, rgba(76,99,255,0.28) 0%, transparent 70%)',
                    }}
                  />
                )}
                <img
                  src={activeLogoUrl}
                  alt="Splash screen logo"
                  referrerPolicy="no-referrer"
                  className="relative z-10 max-w-full max-h-full w-auto h-auto object-contain bg-transparent"
                />
              </div>

              <div className="flex-1 w-full space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#121B30]">
                    {selectedFile
                      ? `Selected: ${selectedFile.name}`
                      : formConfig.logoUrl
                        ? 'Custom Logo Active'
                        : 'Default Studio Logo Active'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Transparent PNG supported with zero background box or border.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={fileInputRef}
                    id={fileInputId}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileChange}
                    disabled={locked || saving || uploading}
                    className="hidden"
                    data-testid="splash-file-input"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={locked || saving || uploading}
                    data-testid="splash-upload-btn"
                    className="px-4 py-2 rounded-xl bg-[#4975B9] text-white text-xs font-bold inline-flex items-center gap-2 hover:bg-[#3B629E] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{formConfig.logoUrl || selectedFile ? 'Change Logo' : 'Upload Logo'}</span>
                  </button>

                  {(formConfig.logoUrl || selectedFile) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedFile && !initialConfig.logoUrl) {
                          if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
                            URL.revokeObjectURL(localPreviewUrl);
                          }
                          setLocalPreviewUrl(null);
                          setSelectedFile(null);
                          setStatusMsg('Selection cleared.');
                          return;
                        }
                        setDeleteConfirmOpen(true);
                      }}
                      disabled={locked || saving || uploading}
                      data-testid="splash-restore-btn"
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove Logo</span>
                    </button>
                  )}
                </div>

                {uploading && (
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#4975B9]">
                      <span>Uploading photo...</span>
                      <span>{uploadPercent}%</span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-[#4975B9] h-full transition-all duration-300 rounded-full"
                        style={{ width: `${uploadPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Splash Enable & Duration */}
          <div className="gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#4975B9]/20 space-y-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#ACC0ED]/30 text-[#4975B9] flex items-center justify-center font-bold text-sm">
                  2
                </span>
                <div>
                  <h2 className="font-display font-bold text-base text-[#121B30]">
                    Display Behavior &amp; Duration
                  </h2>
                  <p className="text-xs text-slate-500">
                    Control splash screen activation, duration, and glow animations.
                  </p>
                </div>
              </div>
            </div>

            {/* Enable / Disable Toggle */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <p className="text-sm font-bold text-[#121B30]">Enable Splash Screen</p>
                <p className="text-xs text-slate-500">
                  When enabled, shows the opening logo smoothly whenever customers visit.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formConfig.enabled}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4975B9]"></div>
              </label>
            </div>

            {/* Duration Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Display Duration
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setFormConfig((prev) => ({ ...prev, durationSeconds: preset.value }))}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-all text-left flex items-center justify-between cursor-pointer ${
                      formConfig.durationSeconds === preset.value
                        ? 'border-[#4975B9] bg-[#ACC0ED]/20 text-[#121B30] shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span>{preset.label}</span>
                    {formConfig.durationSeconds === preset.value && (
                      <Check className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Glow Effect Toggle */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <p className="text-sm font-bold text-[#121B30]">Subtle Glow Animation</p>
                <p className="text-xs text-slate-500">
                  Adds a soft ambient halo light behind the logo for a premium studio feel.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formConfig.glowEffect}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, glowEffect: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4975B9]"></div>
              </label>
            </div>
          </div>

          {/* Card 3: Size & Background Styling */}
          <div className="gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#4975B9]/20 space-y-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#ACC0ED]/30 text-[#4975B9] flex items-center justify-center font-bold text-sm">
                  3
                </span>
                <div>
                  <h2 className="font-display font-bold text-base text-[#121B30]">
                    Logo Size &amp; Background Color
                  </h2>
                  <p className="text-xs text-slate-500">
                    Adjust the physical logo dimensions and choose your opening backdrop color.
                  </p>
                </div>
              </div>
            </div>

            {/* Logo Size Control */}
            <div className="space-y-2">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Logo Display Size
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {LOGO_SIZES.map((sizeOpt) => (
                  <button
                    key={sizeOpt.id}
                    type="button"
                    onClick={() => setFormConfig((prev) => ({ ...prev, logoSize: sizeOpt.id }))}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      formConfig.logoSize === sizeOpt.id
                        ? 'border-[#4975B9] bg-[#ACC0ED]/20 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#121B30] flex items-center justify-between">
                      <span>{sizeOpt.label}</span>
                      {formConfig.logoSize === sizeOpt.id && (
                        <Check className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{sizeOpt.px}px</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Background Color Selection */}
            <div className="space-y-3">
              <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700">
                Background Color Selection
              </label>
              <div className="flex flex-wrap gap-2.5">
                {BG_COLOR_PRESETS.map((preset) => {
                  const isSelected = formConfig.backgroundColor.toLowerCase() === preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => setFormConfig((prev) => ({ ...prev, backgroundColor: preset.color }))}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-all ${
                        isSelected
                          ? 'border-[#4975B9] bg-white ring-2 ring-[#4975B9]/40 shadow-xs'
                          : 'border-slate-200 bg-slate-50 hover:bg-white text-slate-700'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-white/40 shadow-xs shrink-0"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}

                {/* Custom Color Input */}
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white">
                  <input
                    type="color"
                    value={formConfig.backgroundColor}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, backgroundColor: e.target.value }))}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                    title="Choose custom color"
                  />
                  <input
                    type="text"
                    value={formConfig.backgroundColor}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, backgroundColor: e.target.value }))}
                    placeholder="#0B0F19"
                    className="w-20 text-xs font-mono font-bold text-slate-800 uppercase focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Show Brand Name / Tagline Toggle */}
            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <p className="text-sm font-bold text-[#121B30]">Show Studio Name &amp; Subtitle</p>
                <p className="text-xs text-slate-500">
                  Displays &ldquo;{settings.brandName || 'GURUDEV STUDIO'}&rdquo; underneath the logo during opening.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formConfig.showBrandName}
                  onChange={(e) => setFormConfig((prev) => ({ ...prev, showBrandName: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#4975B9]"></div>
              </label>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Interactive Phone Mockup (5 cols on lg) */}
        <div className="lg:col-span-5 lg:sticky lg:top-20">
          <div className="gd-card rounded-3xl p-5 bg-white border border-[#4975B9]/20 shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <h3 className="font-display font-bold text-sm text-[#121B30]">
                  Live Mobile Opening Preview
                </h3>
              </div>

              <button
                type="button"
                onClick={handleReplayAnimation}
                className="px-2.5 py-1 rounded-lg bg-[#ACC0ED]/30 hover:bg-[#ACC0ED]/50 text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Replay opening animation"
              >
                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Replay Animation</span>
              </button>
            </div>

            {/* Phone Screen Mockup Frame */}
            <div className="mx-auto w-full max-w-[320px] aspect-[9/19] rounded-[36px] p-3 bg-slate-900 shadow-2xl border-4 border-slate-800 relative overflow-hidden flex flex-col">
              {/* Phone Speaker Notch */}
              <div className="absolute top-4 left-1/2 -translate-x-1/2 w-20 h-4 bg-black rounded-full z-30" />

              {/* Inner Screen Display */}
              <div
                key={previewAnimationKey}
                className="w-full h-full rounded-[26px] overflow-hidden flex flex-col items-center justify-between p-6 text-white relative transition-colors duration-300"
                style={{
                  backgroundColor: formConfig.backgroundColor,
                  backgroundImage: `radial-gradient(circle at center, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0.45) 100%)`,
                }}
              >
                <div className="h-6" aria-hidden="true" />

                {/* Central Logo Container — borderless & transparent PNG ready */}
                <div className="flex flex-col items-center justify-center text-center gap-4 w-full gd-splash-logo-enter">
                  <div
                    className="relative flex items-center justify-center transition-all duration-300 bg-transparent"
                    style={{
                      width: `${Math.min(220, Math.round(activeSizeConfig.px * 0.72))}px`,
                      height: `${Math.min(220, Math.round(activeSizeConfig.px * 0.72))}px`,
                    }}
                  >
                    {formConfig.glowEffect && (
                      <div
                        className="absolute inset-0 -m-6 rounded-full pointer-events-none gd-splash-glow-pulse"
                        style={{
                          background: 'radial-gradient(circle, rgba(76, 99, 255, 0.35) 0%, rgba(76, 99, 255, 0) 70%)',
                        }}
                      />
                    )}

                    <img
                      src={activeLogoUrl}
                      alt="Logo preview"
                      referrerPolicy="no-referrer"
                      className="relative z-10 max-w-full max-h-full w-auto h-auto object-contain bg-transparent border-0"
                      style={{
                        filter: 'drop-shadow(0 8px 24px rgba(0, 0, 0, 0.45))',
                      }}
                    />
                  </div>

                  {formConfig.showBrandName && (
                    <div className="space-y-1 gd-splash-text-enter">
                      <p className="font-display font-extrabold text-base tracking-tight text-white leading-tight">
                        {settings.brandName || 'GURUDEV STUDIO'}
                      </p>
                      <p className="text-[10px] font-semibold text-[#ACC0ED] leading-tight line-clamp-2">
                        {formConfig.tagline || settings.bannerSubtitle || 'YOUR CREATIVE DESIGN PARTNER'}
                      </p>
                    </div>
                  )}

                  <div className="pt-2">
                    <BouncingDots size="sm" variant="white" />
                  </div>
                </div>

                {/* Footer URL */}
                <div className="text-center">
                  <p className="text-[9px] font-bold tracking-widest uppercase text-white/50">
                    gurudevstudio.official
                  </p>
                </div>
              </div>
            </div>

            <div className="text-center text-[11px] text-slate-500">
              Duration: <strong>{formConfig.durationSeconds}s</strong> · Size: <strong>{activeSizeConfig.px}px</strong> · Status: <strong>{formConfig.enabled ? 'Active' : 'Disabled'}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Delete / Restore Default Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={deleteConfirmOpen}
        title="Restore Default Splash Logo?"
        itemName="Custom Splash Screen Logo"
        itemTypeLabel="Splash Screen"
        imageUrl={activeLogoUrl}
        description="This will remove your custom splash logo and restore the default Gurudev Studio logo across the website and installed PWA."
        confirmLabel="Restore Default"
        deleting={saving}
        onConfirm={handleRemoveLogo}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
};
