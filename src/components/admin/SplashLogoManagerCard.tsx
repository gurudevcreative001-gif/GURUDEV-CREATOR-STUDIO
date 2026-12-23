import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { saveSplashLogoUrl } from '../../services/firebaseService';
import type { PhotoLockMap, SiteSettings } from '../../types/design';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  uploadAdminWebsitePhoto,
  validateImageFileForUpload,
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
import { SafeImage } from '../SafeImage';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminLogoCropModal } from './AdminLogoCropModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface SplashLogoManagerCardProps {
  settings: SiteSettings;
  onSplashLogoUpdated: (nextSplashLogoUrl: string) => void;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
  onMessage?: (msg: string) => void;
  onError?: (err: string) => void;
}

export const SplashLogoManagerCard: React.FC<SplashLogoManagerCardProps> = ({
  settings,
  onSplashLogoUpdated,
  onLockedPhotosUpdated,
  onMessage,
  onError,
}) => {
  const locked = isPhotoLocked(settings.lockedPhotos, SPLASH_LOGO_LOCK_KEY);
  const committedUrl = (settings.splashLogoUrl || '').trim();
  const [draftUrl, setDraftUrl] = useState(committedUrl);
  const [uploadPct, setUploadPct] = useState(0);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState(false);
  const [localMsg, setLocalMsg] = useState<string | null>(null);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{
    file: File;
    previewUrl: string;
    uploading: boolean;
    percent: number;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    setDraftUrl(committedUrl);
  }, [committedUrl]);

  const effectiveDraftPreview = resolveSplashLogoUrl({
    splashLogoUrl: draftUrl,
    logoUrl: settings.logoUrl,
    lockedPhotos: locked ? settings.lockedPhotos : undefined,
  });

  const effectiveLockTargetUrl =
    (draftUrl || committedUrl || resolveSplashLogoUrl(settings)).trim();

  const isDirty = draftUrl.trim() !== committedUrl;
  const isCustomActive = Boolean(committedUrl);

  const reportSuccess = (text: string) => {
    setLocalErr(null);
    setLocalMsg(text);
    onMessage?.(text);
  };

  const reportError = (text: string) => {
    setLocalMsg(null);
    setLocalErr(text);
    onError?.(text);
  };

  const closeCropModal = () => {
    if (pendingCrop?.uploading) return;
    if (pendingCrop?.previewUrl?.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(pendingCrop.previewUrl);
      } catch {
        // Ignore cleanup
      }
    }
    setPendingCrop(null);
  };

  const handleUploadFile = (files: FileList | null) => {
    if (locked) {
      reportError(formatPhotoLockedWarning('Splash Screen Logo'));
      return;
    }
    const file = files?.[0];
    if (!file) return;

    const validationErr = validateImageFileForUpload(file);
    if (validationErr) {
      reportError(validationErr);
      return;
    }

    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore fallback
    }

    setLocalErr(null);
    setLocalMsg(null);
    setPendingCrop({
      file,
      previewUrl,
      uploading: false,
      percent: 0,
      error: null,
    });
  };

  const handleConfirmCroppedSplashLogo = async (croppedFile: File) => {
    if (!pendingCrop || pendingCrop.uploading) return;
    setPendingCrop((prev) => (prev ? { ...prev, uploading: true, percent: 6, error: null } : null));
    setUploadPct(6);
    try {
      const uploaded = await uploadAdminWebsitePhoto({
        file: croppedFile,
        folder: 'brand',
        onProgress: (pct) => {
          setUploadPct(pct);
          setPendingCrop((prev) => (prev ? { ...prev, percent: pct } : null));
        },
      });
      setDraftUrl(uploaded.url);
      if (pendingCrop.previewUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(pendingCrop.previewUrl);
      }
      setPendingCrop(null);
      reportSuccess(
        'Cropped logo uploaded! Preview it below, then click "Save Changes" or "Apply Logo".'
      );
    } catch (err) {
      const msg = formatFirestoreUiError(err, 'Failed to upload Splash Screen Logo.');
      setPendingCrop((prev) => (prev ? { ...prev, uploading: false, percent: 0, error: msg } : null));
      reportError(msg);
    } finally {
      setUploadPct(0);
    }
  };

  const persistSplashLogo = async (targetUrl: string, actionLabel: 'save' | 'apply' | 'restore') => {
    if (locked) {
      reportError(formatPhotoLockedWarning('Splash Screen Logo'));
      return;
    }
    if (actionLabel === 'apply') {
      setApplying(true);
    } else {
      setSaving(true);
    }
    setLocalErr(null);
    setLocalMsg(null);
    try {
      const cleanUrl = await saveSplashLogoUrl(targetUrl);
      writeCachedSplashLogoUrl(cleanUrl);
      onSplashLogoUpdated(cleanUrl);
      setDraftUrl(cleanUrl);
      if (actionLabel === 'restore') {
        reportSuccess('Default studio Splash Screen Logo restored and synced live.');
      } else if (actionLabel === 'apply') {
        reportSuccess('Splash Screen Logo applied live to the app & PWA.');
      } else {
        reportSuccess('Splash Screen Logo changes saved to Firebase.');
      }
    } catch (err) {
      reportError(formatFirestoreUiError(err, 'Failed to save Splash Screen Logo.'));
    } finally {
      setSaving(false);
      setApplying(false);
    }
  };

  return (
    <div
      data-testid="splash-logo-manager-card"
      className={`rounded-2xl border p-4 space-y-3.5 transition-colors ${
        locked ? LOCKED_CARD_CLASS : 'bg-[#ACC0ED]/20 border-[#ACC0ED]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-display font-bold text-sm text-[#4975B9]">
              Splash Screen Logo
            </h4>
            <PhotoLockBadge locked={locked} />
            {isCustomActive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span>Custom Applied</span>
              </span>
            )}
          </div>
          <p className="text-xs text-[#000000]/70 leading-relaxed">
            Choose the centered logo shown on the dark navy launch screen when customers open the app or PWA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PhotoLockToggleButton
            lockKey={SPLASH_LOGO_LOCK_KEY}
            url={effectiveLockTargetUrl}
            locked={locked}
            label="Splash Screen Logo"
            compact
            onError={(text) => reportError(text)}
            onChanged={(nextLocks, isNowLocked) => {
              const normalized = normalizeLockedPhotosMap(nextLocks);
              onLockedPhotosUpdated?.(normalized);
              if (isNowLocked && effectiveLockTargetUrl) {
                writeCachedSplashLogoUrl(effectiveLockTargetUrl);
              }
              reportSuccess(
                isNowLocked
                  ? 'Splash Screen Logo locked permanently. No auto-update or overwrite can replace it until unlocked.'
                  : 'Splash Screen Logo unlocked. You can now upload or restore a logo.'
              );
            }}
          />

          <button
            type="button"
            data-testid="splash-logo-preview-btn"
            onClick={() => setPreviewOpen(true)}
            className="h-8 px-3 rounded-xl bg-white hover:bg-[#EFF6FF] border border-[#4975B9]/40 text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {locked && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-amber-900">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
          <span>
            Locked by Admin: Upload, URL edits, automatic updates, and Restore Default are blocked until you click Unlock.
          </span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-center gap-4">
        {/* Live Mini Dark Navy Splash Thumbnail */}
        <button
          type="button"
          onClick={() => setPreviewOpen(true)}
          title="Tap to preview full mobile Splash Screen"
          className="w-20 h-20 rounded-2xl bg-gradient-to-b from-[#121B30] via-[#1B2B4B] to-[#233B6D] border-2 border-[#ACC0ED]/80 p-2 flex items-center justify-center shrink-0 shadow-md cursor-pointer hover:scale-[1.03] transition-transform"
        >
          <div className="w-full h-full rounded-xl bg-white p-1 flex items-center justify-center overflow-hidden">
            <SafeImage
              src={effectiveDraftPreview}
              fallbackSrc={DEFAULT_SPLASH_LOGO_URL}
              alt="Splash Screen Logo Preview"
              className="w-full h-full object-contain"
              fallbackLabel="Splash"
            />
          </div>
        </button>

        <div className="flex-1 w-full space-y-2.5 min-w-0">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              disabled={locked || saving || applying}
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="Splash logo URL or upload from gallery..."
              aria-label="Splash Screen Logo URL"
              data-testid="splash-logo-url-input"
              className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] disabled:opacity-60 disabled:bg-amber-50/50"
            />

            <label
              title={locked ? 'Unlock Splash Screen Logo before uploading' : undefined}
              data-testid="splash-logo-upload-label"
              className={`gd-glow-btn-blue px-4 h-10 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                locked || saving || applying || uploadPct > 0
                  ? 'opacity-45 pointer-events-none'
                  : ''
              }`}
            >
              {uploadPct > 0 ? (
                <>
                  <Upload className="w-4 h-4 text-[#4975B9] animate-pulse" aria-hidden="true" />
                  <span>Uploading {uploadPct}%</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  <span>Upload Logo</span>
                </>
              )}
              <input
                type="file"
                disabled={locked || saving || applying || uploadPct > 0}
                accept="image/*"
                data-testid="splash-logo-file-input"
                onChange={(e) => {
                  void handleUploadFile(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          </div>

          {uploadPct > 0 && (
            <div className="w-full h-1.5 rounded-full bg-white overflow-hidden border border-[#ACC0ED]">
              <div
                className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                style={{ width: `${Math.max(5, uploadPct)}%` }}
              />
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={locked || saving || applying || uploadPct > 0 || !isDirty}
              data-testid="splash-logo-save-btn"
              onClick={() => void persistSplashLogo(draftUrl, 'save')}
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#EFF6FF] border border-[#4975B9]/45 text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>

            <button
              type="button"
              disabled={locked || saving || applying || uploadPct > 0}
              data-testid="splash-logo-apply-btn"
              onClick={() => void persistSplashLogo(draftUrl, 'apply')}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-[#121B30] to-[#2563EB] hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{applying ? 'Applying...' : 'Apply Logo'}</span>
            </button>

            <button
              type="button"
              disabled={locked || saving || applying || uploadPct > 0 || (!isCustomActive && !draftUrl)}
              title={
                locked
                  ? 'Unlock Splash Screen Logo before restoring default'
                  : 'Restore default Gurudev Studio splash logo'
              }
              data-testid="splash-logo-restore-btn"
              onClick={() => {
                if (locked) {
                  reportError(formatPhotoLockedWarning('Splash Screen Logo'));
                  return;
                }
                setRestoreConfirmOpen(true);
              }}
              className="h-9 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restore Default Logo</span>
            </button>
          </div>
        </div>
      </div>

      {localMsg && (
        <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
          {localMsg}
        </p>
      )}
      {localErr && (
        <p className="text-xs font-semibold text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {localErr}
        </p>
      )}

      {/* Full Mobile Splash Screen Preview Modal */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Splash Screen Logo Preview"
          data-testid="splash-logo-preview-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
          className="fixed inset-0 z-[90] bg-[#0B1222]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-[#ACC0ED]">
            <div className="px-4 py-3 bg-[#121B30] text-white flex items-center justify-between gap-2">
              <span className="font-display font-bold text-sm">
                App Splash Screen Preview
              </span>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Exact Replica of Mobile Splash Screen */}
            <div className="aspect-[9/14] max-h-[65vh] w-full flex flex-col items-center justify-between px-6 py-10 bg-gradient-to-b from-[#121B30] via-[#1B2B4B] to-[#233B6D] text-white select-none">
              <div className="h-2" aria-hidden="true" />

              <div className="flex flex-col items-center text-center gap-4 max-w-[240px]">
                <div className="w-24 h-24 rounded-[26px] bg-white border-2 border-[#ACC0ED]/80 p-2 shadow-[0_14px_38px_rgba(73,117,185,0.45)] flex items-center justify-center overflow-hidden">
                  <SafeImage
                    src={effectiveDraftPreview}
                    fallbackSrc={DEFAULT_SPLASH_LOGO_URL}
                    alt={settings.brandName || 'Gurudev Studio'}
                    fallbackLabel="GD"
                    className="w-full h-full object-contain rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <p className="font-display font-extrabold text-xl tracking-tight text-white">
                    {settings.brandName || 'GURUDEV STUDIO'}
                  </p>
                  <p className="text-[11px] font-semibold text-[#ACC0ED]">
                    {settings.bannerSubtitle || 'Creative Graphic Design & Video Editing'}
                  </p>
                </div>
                <BouncingDots size="sm" variant="white" />
              </div>

              <p className="text-[10px] font-bold tracking-wider uppercase text-[#ACC0ED]/80">
                gurudevstudio.official
              </p>
            </div>

            <div className="px-4 py-3 bg-[#F4F7FD] border-t border-[#ACC0ED]/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="h-9 px-4 rounded-xl bg-[#121B30] text-white text-xs font-bold cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logo Crop & Zoom Modal */}
      <AdminLogoCropModal
        open={Boolean(pendingCrop)}
        title="Crop Splash Screen Logo"
        subtitle="Crop, zoom, rotate, and inspect the live preview before saving."
        file={pendingCrop?.file || null}
        previewUrl={pendingCrop?.previewUrl}
        defaultMode="square"
        defaultCirclePreview
        uploading={Boolean(pendingCrop?.uploading)}
        progressPercent={pendingCrop?.percent || 0}
        error={pendingCrop?.error || null}
        confirmLabel="Confirm Crop"
        onCancel={closeCropModal}
        onConfirm={handleConfirmCroppedSplashLogo}
      />

      {/* Restore Default Logo Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={restoreConfirmOpen}
        title="Restore Default Splash Screen Logo?"
        itemName="Custom Splash Screen Logo"
        itemTypeLabel="Splash Screen"
        imageUrl={committedUrl || effectiveDraftPreview}
        description="This will remove the custom Splash Screen Logo and switch the app launch screen back to the default Gurudev Studio logo across the website and PWA."
        confirmLabel="Restore Default"
        deleting={saving}
        onCancel={() => setRestoreConfirmOpen(false)}
        onConfirm={() => {
          setRestoreConfirmOpen(false);
          void persistSplashLogo('', 'restore');
        }}
      />
    </div>
  );
};
