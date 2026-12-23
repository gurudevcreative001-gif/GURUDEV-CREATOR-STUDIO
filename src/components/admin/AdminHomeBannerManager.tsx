import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Eye,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { updateSiteSettings } from '../../services/firebaseService';
import type { PhotoLockMap, SiteSettings } from '../../types/design';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  slotLockKey,
} from '../../utils/photoLockUtils';
import { SafeImage } from '../SafeImage';
import { BouncingDots } from '../Loaders';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
  UNLOCKED_CARD_CLASS,
} from './PhotoLockControls';

interface AdminHomeBannerManagerProps {
  settings: SiteSettings;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

export const AdminHomeBannerManager: React.FC<AdminHomeBannerManagerProps> = ({
  settings,
  onLockedPhotosUpdated,
}) => {
  const { withLoading } = useLoading();
  const [bannerUrl, setBannerUrl] = useState(settings.bannerImageUrl || '');
  const [bannerEnabled, setBannerEnabled] = useState(settings.homeBannerEnabled !== false);
  const [bannerFit, setBannerFit] = useState<'cover' | 'contain'>(settings.homeBannerFit || 'cover');
  const [bannerPosition, setBannerPosition] = useState<'center' | 'top' | 'bottom'>(
    settings.homeBannerPosition || 'center'
  );
  const [bannerHeading, setBannerHeading] = useState(
    settings.homeBannerHeading || settings.bannerTitle || 'Gurudev Studio Creative Banner'
  );
  const [bannerSubheading, setBannerSubheading] = useState(
    settings.homeBannerSubheading || settings.bannerSubtitle || 'Explore our professional design & video editing services.'
  );
  const [bannerLinkUrl, setBannerLinkUrl] = useState(settings.homeBannerLinkUrl || '#services');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState(settings.bannerImageUrl || '');
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [localLockedPhotos, setLocalLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings.lockedPhotos)
  );

  useEffect(() => {
    setLocalLockedPhotos(normalizeLockedPhotosMap(settings.lockedPhotos));
    if (settings.bannerImageUrl) {
      setBannerUrl(settings.bannerImageUrl);
      setUrlInput(settings.bannerImageUrl);
    }
  }, [settings.bannerImageUrl, settings.lockedPhotos]);

  const bannerLockKey = slotLockKey('homeBanner');
  const isBannerLocked = isPhotoLocked(localLockedPhotos, bannerLockKey);

  const handleFileUpload = async (files: FileList | null) => {
    if (isBannerLocked) {
      setErrorMsg(formatPhotoLockedWarning('Home Banner'));
      return;
    }
    const file = files?.[0];
    if (!file) return;
    const err = validateImageFileForUpload(file);
    if (err) {
      setErrorMsg(err);
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await uploadAdminWebsitePhoto({
        file,
        folder: 'banner',
        onProgress: (pct) => setUploadProgress(pct),
      });
      setBannerUrl(res.url);
      setUrlInput(res.url);
      setStatusMsg('Banner photo uploaded successfully. Click Save Changes to publish live.');
    } catch (error) {
      setErrorMsg(formatFirestoreUiError(error, 'Failed to upload banner photo.'));
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDeleteBanner = async () => {
    if (isBannerLocked) {
      setErrorMsg(formatPhotoLockedWarning('Home Banner'));
      return;
    }
    const oldUrl = bannerUrl;
    setBannerUrl('');
    setUrlInput('');
    setStatusMsg('Banner photo removed. Click Save Changes to apply live.');
    if (oldUrl) {
      try {
        await deleteAdminWebsitePhoto(oldUrl);
      } catch {
        // Ignore deletion error if already purged
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      await withLoading(async () => {
        const nextSettings: SiteSettings = {
          ...settings,
          bannerImageUrl: bannerUrl.trim(),
          homeBannerEnabled: bannerEnabled,
          homeBannerFit: bannerFit,
          homeBannerPosition: bannerPosition,
          homeBannerHeading: bannerHeading.trim(),
          homeBannerSubheading: bannerSubheading.trim(),
          homeBannerLinkUrl: bannerLinkUrl.trim(),
          bannerTitle: bannerHeading.trim() || settings.bannerTitle,
          bannerSubtitle: bannerSubheading.trim() || settings.bannerSubtitle,
        };
        await updateSiteSettings(nextSettings);
        setStatusMsg('Home Banner settings saved to Firebase Database and synced live instantly!');
      }, 'Saving Home Banner settings...');
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to save Home Banner settings.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header Info */}
      <div className="gd-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#4975B9] text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Home Banner Image Manager</span>
        </div>
        <h3 className="font-display font-bold text-xl text-[#000000]">
          Customize Home Page Banner &amp; Visual Showcase
        </h3>
        <p className="text-xs sm:text-sm text-[#000000]/75">
          Upload 16:9 banner images, adjust image fit (cover or contain), positioning, headings, and enable or disable the banner live. Changes save instantly to Firebase Database.
        </p>
        {statusMsg && (
          <p className="text-xs font-semibold text-[#000000] bg-[#41D181]/20 border border-[#41D181] rounded-xl px-3 py-2 inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#000000] shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </p>
        )}
        {errorMsg && (
          <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {errorMsg}
          </p>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Banner Status & Controls */}
        <div className="gd-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-sm font-extrabold text-[#000000] flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bannerEnabled}
                disabled={isBannerLocked}
                onChange={(e) => setBannerEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-[#4975B9] focus:ring-[#4975B9] disabled:opacity-50"
              />
              <span>Enable Home Page Banner Section</span>
            </label>
            <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${bannerEnabled ? 'bg-[#41D181]/30 text-[#000000]' : 'bg-slate-200 text-slate-600'}`}>
              {bannerEnabled ? 'Banner Active' : 'Banner Disabled'}
            </span>
          </div>
        </div>

        {/* Banner Preview & Upload Section */}
        <div
          className={`rounded-2xl p-5 space-y-4 transition-colors ${
            isBannerLocked ? LOCKED_CARD_CLASS : `gd-card ${UNLOCKED_CARD_CLASS}`
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display font-bold text-base text-[#000000] flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>Banner Image (16:9 Aspect Ratio)</span>
              </h4>
              <PhotoLockBadge locked={isBannerLocked} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PhotoLockToggleButton
                lockKey={bannerLockKey}
                url={bannerUrl}
                locked={isBannerLocked}
                label="Home Banner"
                onChanged={(nextLocks, nowLocked) => {
                  const normalized = normalizeLockedPhotosMap(nextLocks);
                  setLocalLockedPhotos(normalized);
                  onLockedPhotosUpdated?.(normalized);
                  setErrorMsg(null);
                  setStatusMsg(
                    nowLocked
                      ? 'Home Banner locked permanently! Unlock it first before replacing or deleting.'
                      : 'Home Banner unlocked. You can now replace or delete it.'
                  );
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
              {bannerUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => setPreviewModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#ACC0ED]/25 text-[#4975B9] hover:bg-[#4975B9] hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBannerLocked}
                    onClick={handleDeleteBanner}
                    title={isBannerLocked ? 'Unlock first to delete' : 'Delete banner photo'}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Banner Box Preview */}
          <div className="relative aspect-[16/9] w-full max-w-4xl mx-auto rounded-2xl overflow-hidden bg-slate-900 border border-[#ACC0ED] shadow-xl flex items-center justify-center">
            <SafeImage
              src={bannerUrl}
              alt="Home Banner Preview"
              className={`w-full h-full transition-all duration-300 ${
                bannerFit === 'contain' ? 'object-contain bg-slate-950 p-2' : 'object-cover'
              } ${
                bannerPosition === 'top'
                  ? 'object-top'
                  : bannerPosition === 'bottom'
                    ? 'object-bottom'
                    : 'object-center'
              }`}
              fallbackLabel="No Home Banner Image Uploaded"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#121B30]/85 via-black/20 to-transparent pointer-events-none" />
            <div className="absolute bottom-4 left-4 right-4 text-white space-y-1 pointer-events-none">
              <h2 className="font-display font-extrabold text-base sm:text-xl drop-shadow">
                {bannerHeading || 'Banner Heading'}
              </h2>
              <p className="text-xs sm:text-sm text-[#ACC0ED] line-clamp-2">
                {bannerSubheading || 'Banner Subheading'}
              </p>
            </div>
          </div>

          {uploading && (
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between text-xs font-semibold text-[#000000]">
                <BouncingDots size="xs" variant="brand" label={`Uploading banner ${uploadProgress}%`} />
                <span className="font-mono-tabular font-extrabold text-[#4975B9]">{uploadProgress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#ACC0ED]/35 overflow-hidden border border-[#ACC0ED]">
                <div className="h-full bg-[#4975B9] transition-all duration-150" style={{ width: `${Math.max(5, uploadProgress)}%` }} />
              </div>
            </div>
          )}

          {/* Upload & URL Input controls */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <label
              className={`gd-glow-btn-royal h-11 px-5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 ${
                isBannerLocked || uploading ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>{bannerUrl ? 'Replace Banner Image' : 'Upload Banner Image'}</span>
              <input
                type="file"
                disabled={uploading || isBannerLocked}
                accept="image/*"
                onChange={(e) => void handleFileUpload(e.target.files)}
                className="sr-only"
              />
            </label>

            <div className="flex flex-1 gap-2 min-w-0">
              <input
                type="text"
                disabled={isBannerLocked}
                value={urlInput}
                onChange={(e) => {
                  if (isBannerLocked) return;
                  setUrlInput(e.target.value);
                  setBannerUrl(e.target.value);
                }}
                placeholder="Or paste banner image URL..."
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:bg-white disabled:opacity-55 disabled:cursor-not-allowed"
              />
            </div>
          </div>
          {isBannerLocked && (
            <p className="text-[11px] font-bold text-amber-800">
              This banner photo is locked. Click &ldquo;Unlock&rdquo; above before replacing, editing URL, disabling, or deleting it.
            </p>
          )}
        </div>

        {/* Banner Layout & Text Settings */}
        <div className="gd-card rounded-2xl p-5 space-y-4">
          <h4 className="font-display font-bold text-base text-[#000000]">
            Banner Layout, Fit &amp; Text Settings
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#000000] mb-1.5">
                Image Fit Style
              </label>
              <select
                value={bannerFit}
                onChange={(e) => setBannerFit(e.target.value as 'cover' | 'contain')}
                className="w-full h-11 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
              >
                <option value="cover">Cover (Fill 16:9 Frame)</option>
                <option value="contain">Contain (Fit Whole Image Without Cropping)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#000000] mb-1.5">
                Image Position Adjustment
              </label>
              <select
                value={bannerPosition}
                onChange={(e) => setBannerPosition(e.target.value as 'center' | 'top' | 'bottom')}
                className="w-full h-11 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
              >
                <option value="center">Center Position</option>
                <option value="top">Top Position</option>
                <option value="bottom">Bottom Position</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <div>
              <label className="block text-xs font-bold text-[#000000] mb-1.5">
                Banner Heading Title
              </label>
              <input
                type="text"
                value={bannerHeading}
                onChange={(e) => setBannerHeading(e.target.value)}
                placeholder="e.g. GURUDEV STUDIO - Special Festival Offers"
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#000000] mb-1.5">
                Banner Subheading Description
              </label>
              <input
                type="text"
                value={bannerSubheading}
                onChange={(e) => setBannerSubheading(e.target.value)}
                placeholder="e.g. Professional Graphic Design & Video Editing Services"
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#000000] mb-1.5">
                Banner Click Link URL (Optional)
              </label>
              <input
                type="text"
                value={bannerLinkUrl}
                onChange={(e) => setBannerLinkUrl(e.target.value)}
                placeholder="e.g. #services or https://..."
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={saving || uploading}
            className="gd-glow-btn-royal px-8 py-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <BouncingDots size="xs" variant="white" label="Saving..." />
            ) : (
              <>
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>Save Banner Changes Live</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Fullscreen Preview Modal */}
      {previewModalOpen && bannerUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="relative max-w-3xl w-full bg-white rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-[#121B30]">
                Home Banner Full Preview
              </h3>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="relative aspect-[16/9] w-full bg-slate-900 rounded-2xl overflow-hidden shadow-inner">
              <SafeImage
                src={bannerUrl}
                alt="Banner Full Preview"
                className={`w-full h-full ${bannerFit === 'contain' ? 'object-contain' : 'object-cover'}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
