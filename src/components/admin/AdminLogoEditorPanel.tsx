import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ImagePlus,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useLoading } from '../../context/LoadingContext';
import { updateSiteSettings } from '../../services/firebaseService';
import type {
  LogoEditorSettings,
  LogoPositionPreset,
  PhotoLockMap,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import { resolveAssetUrl } from '../../utils/assetUrl';
import {
  DEFAULT_LOGO_EDITOR_SETTINGS,
  VALID_LOGO_POSITION_PRESETS,
  normalizeLogoEditorSettings,
} from '../../utils/logoEditorUtils';
import {
  deleteAdminWebsitePhoto,
  formatStorageUploadError,
  uploadAdminWebsitePhoto,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  logoEditorDefaultLockKey,
  normalizeLockedPhotosMap,
  slotLockKey,
} from '../../utils/photoLockUtils';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import { AdminSavePreviewModal } from './AdminSavePreviewModal';
import { LogoImageEditorModal } from '../LogoImageEditorModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
  UNLOCKED_CARD_CLASS,
} from './PhotoLockControls';

interface AdminLogoEditorPanelProps {
  settings: SiteSettings;
  services?: ServiceItem[];
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

const POSITION_LABELS: Record<LogoPositionPreset, string> = {
  center: 'Center',
  'top-left': 'Top Left',
  'top-right': 'Top Right',
  'bottom-left': 'Bottom Left',
  'bottom-right': 'Bottom Right',
};

export const AdminLogoEditorPanel: React.FC<AdminLogoEditorPanelProps> = ({
  settings,
  services = [],
  onLockedPhotosUpdated,
}) => {
  const { startLoading, stopLoading } = useLoading();
  const [config, setConfig] = useState<LogoEditorSettings>(() =>
    normalizeLogoEditorSettings(settings.logoEditorSettings)
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [failedLogoFile, setFailedLogoFile] = useState<File | null>(null);

  // Preview Before Saving state for Default Logo upload
  const [pendingLogoFile, setPendingLogoFile] = useState<{
    file: File;
    previewUrl: string;
    error: string | null;
  } | null>(null);

  // Delete Confirmation Modal state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingLogo, setDeletingLogo] = useState(false);
  const [interactiveEditorOpen, setInteractiveEditorOpen] = useState(false);
  const [alsoUpdateSiteBrandLogo, setAlsoUpdateSiteBrandLogo] = useState(true);

  useEffect(() => {
    setConfig(normalizeLogoEditorSettings(settings.logoEditorSettings));
  }, [settings.logoEditorSettings]);

  const handleSave = async (
    nextConfig: LogoEditorSettings = config,
    message = 'All Changes Saved Successfully — Logo & Image Editor settings saved.',
    siteLogoUrlOverride?: string
  ): Promise<boolean> => {
    const token = startLoading('Saving Logo Editor settings...');
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const normalized = normalizeLogoEditorSettings(nextConfig);
      await updateSiteSettings({
        ...settings,
        ...(siteLogoUrlOverride !== undefined ? { logoUrl: siteLogoUrlOverride } : {}),
        logoEditorSettings: normalized,
      });
      setConfig(normalized);
      setStatusMsg(message);
      return true;
    } catch (err) {
      setErrorMsg(
        formatFirestoreUiError(err, 'Failed to save Logo & Image Editor settings.')
      );
      return false;
    } finally {
      setSaving(false);
      stopLoading(token);
    }
  };

  const [localLockedPhotos, setLocalLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings.lockedPhotos)
  );

  useEffect(() => {
    setLocalLockedPhotos(normalizeLockedPhotosMap(settings.lockedPhotos));
  }, [settings.lockedPhotos]);

  const editorLockKey = logoEditorDefaultLockKey();
  const isDefaultLogoLocked = isPhotoLocked(localLockedPhotos, editorLockKey);
  const isBrandLogoLocked = isPhotoLocked(localLockedPhotos, slotLockKey('brandLogo'));

  const handleSelectDefaultLogoFile = (file: File) => {
    if (isDefaultLogoLocked) {
      setErrorMsg(formatPhotoLockedWarning('Default Editor Logo'));
      return;
    }
    const validationErr = validateImageFileForUpload(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    let previewUrl = '';
    try {
      previewUrl = URL.createObjectURL(file);
    } catch {
      // Ignore object URL fallback
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingLogoFile({ file, previewUrl, error: null });
  };

  const handleCancelPendingLogo = () => {
    if (uploading) return;
    if (pendingLogoFile?.previewUrl) {
      URL.revokeObjectURL(pendingLogoFile.previewUrl);
    }
    setPendingLogoFile(null);
  };

  const handleConfirmUploadDefaultLogo = async (targetFile?: File) => {
    const file = targetFile || pendingLogoFile?.file;
    if (!file) return;

    const previousUrl = String(config.defaultLogoUrl || '').trim();
    setUploading(true);
    setUploadPercent(4);
    setErrorMsg(null);
    setStatusMsg(null);
    setFailedLogoFile(null);
    if (pendingLogoFile) {
      setPendingLogoFile((prev) => (prev ? { ...prev, error: null } : prev));
    }

    try {
      const res = await uploadAdminWebsitePhoto({
        file,
        folder: 'brand',
        onProgress: (pct) => setUploadPercent(pct),
      });
      const updated = {
        ...config,
        defaultLogoUrl: res.url,
      };
      const nextSettings: SiteSettings = {
        ...settings,
        ...(alsoUpdateSiteBrandLogo ? { logoUrl: res.url } : {}),
        logoEditorSettings: updated,
      };
      setConfig(updated);
      const saved = await handleSave(
        updated,
        alsoUpdateSiteBrandLogo
          ? 'All Changes Saved Successfully — Logo updated across Header, Footer & Studio Editor.'
          : 'All Changes Saved Successfully — Default studio logo saved permanently.',
        alsoUpdateSiteBrandLogo ? res.url : undefined
      );
      if (saved && previousUrl && previousUrl !== res.url) {
        if (shouldDeleteStorageMediaUrl(previousUrl, nextSettings, services)) {
          void deleteAdminWebsitePhoto(previousUrl);
        }
      }
      if (pendingLogoFile?.previewUrl) {
        URL.revokeObjectURL(pendingLogoFile.previewUrl);
      }
      setPendingLogoFile(null);
    } catch (err) {
      const msg = formatStorageUploadError(err);
      setFailedLogoFile(file);
      setErrorMsg(msg);
      if (pendingLogoFile) {
        setPendingLogoFile((prev) => (prev ? { ...prev, error: msg } : prev));
      }
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmDeleteDefaultLogo = async () => {
    if (isDefaultLogoLocked) {
      setErrorMsg(formatPhotoLockedWarning('Default Editor Logo'));
      setDeleteConfirmOpen(false);
      return;
    }
    const previousUrl = String(config.defaultLogoUrl || '').trim();
    setDeletingLogo(true);
    try {
      const updated = { ...config, defaultLogoUrl: '' };
      const nextSettings: SiteSettings = {
        ...settings,
        logoEditorSettings: updated,
      };
      const saved = await handleSave(updated, 'Default studio logo removed permanently.');
      if (saved && previousUrl && shouldDeleteStorageMediaUrl(previousUrl, nextSettings, services)) {
        await deleteAdminWebsitePhoto(previousUrl);
      }
      setDeleteConfirmOpen(false);
    } catch (err) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to delete default studio logo.'));
    } finally {
      setDeletingLogo(false);
    }
  };

  const resolvedDefaultLogo = resolveAssetUrl(config.defaultLogoUrl);

  return (
    <section
      data-testid="admin-logo-editor-panel"
      className="space-y-5"
      aria-labelledby="admin-logo-editor-heading"
    >
      {/* Header Card */}
      <div className="bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-6 shadow-[0_4px_20px_rgba(18,27,48,0.08)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#4975B9]">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Studio Tool Manager</span>
          </div>
          <h2
            id="admin-logo-editor-heading"
            className="font-display font-extrabold text-xl sm:text-2xl text-[#000000]"
          >
            Logo &amp; Image Editor Manager
          </h2>
          <p className="text-xs sm:text-sm text-[#000000]/75">
            Enable or disable the customer Logo &amp; Image Editor across all categories, manage the default logo, default size, position, and export preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || uploading}
          data-testid="admin-logo-editor-save-btn"
          className="gd-glow-btn-royal min-h-[46px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
        >
          {saving ? (
            <BouncingDots size="sm" variant="white" label="Saving..." />
          ) : (
            <>
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>Save Preferences</span>
            </>
          )}
        </button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl bg-[#41D181]/20 border border-[#41D181] px-4 py-3 text-xs sm:text-sm font-bold text-[#121B30] flex items-center gap-2"
        >
          <CheckCircle2 className="w-5 h-5 text-[#121B30] shrink-0" aria-hidden="true" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{errorMsg}</span>
          {failedLogoFile && (
            <button
              type="button"
              onClick={() => void handleConfirmUploadDefaultLogo(failedLogoFile)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Upload</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Core Toggles, Size & Position */}
        <div className="lg:col-span-7 bg-white border border-[#ACC0ED] rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_4px_16px_rgba(18,27,48,0.06)]">
          {/* Enable / Disable Toggle */}
          <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-extrabold text-[#000000]">
                Enable Logo &amp; Image Editor
              </p>
              <p className="text-xs text-[#000000]/70">
                Shows the editor button on Home, All Service Categories, Service Details, and Order Form.
              </p>
            </div>
            <label className="inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={config.enabled}
                data-testid="admin-logo-editor-enable-toggle"
                onChange={(e) => setConfig((c) => ({ ...c, enabled: e.target.checked }))}
                className="sr-only peer"
              />
              <span className="w-12 h-7 bg-slate-300 rounded-full peer peer-checked:bg-[#41D181] relative transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-6 after:h-6 after:bg-white after:rounded-full after:shadow after:transition-transform peer-checked:after:translate-x-5" />
            </label>
          </div>

          {/* Default Logo Size Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="admin-default-logo-size"
                className="text-xs sm:text-sm font-extrabold text-[#000000] inline-flex items-center gap-1.5"
              >
                <Sliders className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>Default Logo Size</span>
              </label>
              <span className="px-2.5 py-0.5 rounded-lg bg-[#ACC0ED]/40 text-xs font-mono-tabular font-extrabold text-[#121B30]">
                {config.defaultSizePercent}% of canvas width
              </span>
            </div>
            <input
              id="admin-default-logo-size"
              type="range"
              min={5}
              max={80}
              value={config.defaultSizePercent}
              onChange={(e) =>
                setConfig((c) => ({ ...c, defaultSizePercent: Number(e.target.value) }))
              }
              className="w-full accent-[#4975B9] cursor-pointer"
            />
          </div>

          {/* Default Logo Position */}
          <div className="space-y-2">
            <p className="text-xs sm:text-sm font-extrabold text-[#000000]">
              Default Logo Position
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {VALID_LOGO_POSITION_PRESETS.map((pos) => {
                const selected = config.defaultPosition === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    data-testid={`admin-logo-pos-${pos}`}
                    onClick={() => setConfig((c) => ({ ...c, defaultPosition: pos }))}
                    className={`min-h-[42px] px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#4975B9] text-white border-[#4975B9] shadow-xs'
                        : 'bg-white text-[#121B30] border-[#ACC0ED] hover:bg-[#ACC0ED]/25'
                    }`}
                  >
                    {POSITION_LABELS[pos]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editing Preferences */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="rounded-xl border border-[#ACC0ED] p-3 flex items-center justify-between gap-2 cursor-pointer bg-[#ACC0ED]/10">
              <span className="text-xs font-bold text-[#000000]">
                Transparent PNG Default
              </span>
              <input
                type="checkbox"
                checked={config.defaultTransparentBg}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, defaultTransparentBg: e.target.checked }))
                }
                className="w-4 h-4 accent-[#4975B9]"
              />
            </label>

            <label className="rounded-xl border border-[#ACC0ED] p-3 flex items-center justify-between gap-2 cursor-pointer bg-[#ACC0ED]/10">
              <span className="text-xs font-bold text-[#000000]">
                Allow Multiple Logos
              </span>
              <input
                type="checkbox"
                checked={config.allowMultipleLogos}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, allowMultipleLogos: e.target.checked }))
                }
                className="w-4 h-4 accent-[#4975B9]"
              />
            </label>
          </div>

          {/* Export Quality & Reset Defaults */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ACC0ED]/70">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#000000]">Export Quality:</span>
              {(['ultra', 'high'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, exportQuality: q }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    config.exportQuality === q
                      ? 'bg-[#121B30] text-white border-[#121B30]'
                      : 'bg-white text-slate-700 border-[#ACC0ED]'
                  }`}
                >
                  {q === 'ultra' ? 'Ultra (Lossless)' : 'High (Compact)'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setConfig({ ...DEFAULT_LOGO_EDITOR_SETTINGS })}
              className="text-xs font-bold text-[#4975B9] hover:underline cursor-pointer"
            >
              Reset Defaults
            </button>
          </div>
        </div>

        {/* Right: Default Logo Upload + Live Placement Preview */}
        <div
          className={`lg:col-span-5 rounded-2xl p-4 sm:p-6 space-y-4 transition-colors ${
            isDefaultLogoLocked
              ? LOCKED_CARD_CLASS
              : `${UNLOCKED_CARD_CLASS} border shadow-[0_4px_16px_rgba(18,27,48,0.06)]`
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display font-bold text-base text-[#000000]">
                  Default Editor Logo
                </h3>
                <PhotoLockBadge locked={isDefaultLogoLocked} compact />
              </div>
              <p className="text-xs text-[#000000]/70 mt-0.5">
                Optional studio watermark or starter logo shown when editor opens.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <PhotoLockToggleButton
                lockKey={editorLockKey}
                url={config.defaultLogoUrl}
                locked={isDefaultLogoLocked}
                label="Default Editor Logo"
                compact
                onChanged={(nextLocks, nowLocked) => {
                  const normalized = normalizeLockedPhotosMap(nextLocks);
                  setLocalLockedPhotos(normalized);
                  onLockedPhotosUpdated?.(normalized);
                  setErrorMsg(null);
                  setStatusMsg(
                    nowLocked
                      ? 'Default Editor Logo locked permanently!'
                      : 'Default Editor Logo unlocked.'
                  );
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
              {resolvedDefaultLogo && (
                <button
                  type="button"
                  onClick={() => {
                    if (isDefaultLogoLocked) {
                      setErrorMsg(formatPhotoLockedWarning('Default Editor Logo'));
                      return;
                    }
                    setDeleteConfirmOpen(true);
                  }}
                  disabled={saving || uploading || isDefaultLogoLocked}
                  data-testid="admin-logo-editor-delete-logo-btn"
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>

          {/* Preview Box showing position + size */}
          <div className="relative aspect-square max-h-60 w-full mx-auto rounded-2xl border-2 border-dashed border-[#4975B9]/45 bg-[#EEF3FC] overflow-hidden flex items-center justify-center">
            {resolvedDefaultLogo ? (
              <div
                style={{
                  width: `${config.defaultSizePercent}%`,
                  ...(config.defaultPosition === 'center'
                    ? { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
                    : config.defaultPosition === 'top-left'
                      ? { top: '8%', left: '8%' }
                      : config.defaultPosition === 'top-right'
                        ? { top: '8%', right: '8%' }
                        : config.defaultPosition === 'bottom-left'
                          ? { bottom: '8%', left: '8%' }
                          : { bottom: '8%', right: '8%' }),
                }}
                className="absolute transition-all duration-200"
              >
                <SafeImage
                  src={resolvedDefaultLogo}
                  alt="Default Editor Logo"
                  className="w-full h-auto object-contain drop-shadow-sm"
                />
              </div>
            ) : (
              <div className="text-center p-4 space-y-1">
                <p className="text-xs font-bold text-[#121B30]">No Default Logo Set</p>
                <p className="text-[11px] text-slate-600">
                  Customers can upload their own PNG, transparent PNG, or JPG logos.
                </p>
              </div>
            )}
          </div>

          {/* Upload Button & Progress */}
          <label
            className={`gd-glow-btn-blue w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 ${
              isDefaultLogoLocked || uploading ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer'
            }`}
          >
            <ImagePlus className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
            <span>
              {uploading
                ? `Uploading... ${uploadPercent}%`
                : isDefaultLogoLocked
                  ? 'Unlock Logo to Replace'
                  : resolvedDefaultLogo
                    ? 'Change Default Logo'
                    : 'Upload Default Logo'}
            </span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              disabled={uploading || isDefaultLogoLocked}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleSelectDefaultLogoFile(file);
              }}
            />
          </label>

          {uploading && (
            <div className="w-full h-2 rounded-full bg-[#ACC0ED]/40 overflow-hidden">
              <div
                className="h-full bg-[#4975B9] transition-all duration-150"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          )}

          <label className="rounded-xl border border-[#ACC0ED] p-3 flex items-center justify-between gap-2 cursor-pointer bg-[#ACC0ED]/10">
            <span className="text-xs font-bold text-[#000000]">
              Also apply uploaded/edited logo across Header &amp; Footer Brand Logo
              {isBrandLogoLocked && (
                <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">
                  Site Brand Logo is currently locked — unlock it in Website Photos to overwrite it.
                </span>
              )}
            </span>
            <input
              type="checkbox"
              checked={alsoUpdateSiteBrandLogo && !isBrandLogoLocked}
              disabled={isBrandLogoLocked}
              onChange={(e) => setAlsoUpdateSiteBrandLogo(e.target.checked)}
              className="w-4 h-4 accent-[#4975B9] disabled:opacity-50"
            />
          </label>

          {resolvedDefaultLogo && resolvedDefaultLogo !== resolveAssetUrl(settings.logoUrl) && (
            <button
              type="button"
              disabled={saving || uploading || isBrandLogoLocked}
              onClick={() => {
                if (isBrandLogoLocked) {
                  setErrorMsg(formatPhotoLockedWarning('Brand Logo'));
                  return;
                }
                void handleSave(
                  config,
                  'Website Brand Logo updated across Header, Footer & Admin!',
                  config.defaultLogoUrl
                );
              }}
              data-testid="admin-apply-logo-sitewide-btn"
              className="gd-glow-btn-blue w-full min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4 text-[#2EBB6C]" aria-hidden="true" />
              <span>{isBrandLogoLocked ? 'Brand Logo Locked' : 'Apply Current Logo Across Website'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setInteractiveEditorOpen(true)}
            data-testid="admin-launch-logo-editor-modal-btn"
            className="gd-glow-btn-royal w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <Sparkles className="w-4 h-4 text-[#41D181]" aria-hidden="true" />
            <span>Launch Full Logo &amp; Image Studio Editor</span>
          </button>
        </div>
      </div>

      <LogoImageEditorModal
        isOpen={interactiveEditorOpen}
        settings={settings}
        applyButtonLabel="Save & Set as Default Studio Logo"
        onClose={() => setInteractiveEditorOpen(false)}
        onApplyImage={(file) => {
          setInteractiveEditorOpen(false);
          handleSelectDefaultLogoFile(file);
        }}
      />


      {/* Preview Before Saving Modal */}
      <AdminSavePreviewModal
        open={Boolean(pendingLogoFile)}
        title="Default Editor Logo"
        subtitle="Preview your default logo before saving permanently to studio storage."
        file={pendingLogoFile?.file}
        previewUrl={pendingLogoFile?.previewUrl}
        isContain
        uploading={uploading}
        progressPercent={uploadPercent}
        error={pendingLogoFile?.error}
        onCancel={handleCancelPendingLogo}
        onConfirm={() => void handleConfirmUploadDefaultLogo()}
      />

      {/* Confirm Delete Default Logo Modal */}
      <AdminDeleteConfirmModal
        open={deleteConfirmOpen}
        title="Delete Default Editor Logo?"
        itemName="Default Studio Editor Logo"
        itemTypeLabel="Editor Logo"
        imageUrl={resolvedDefaultLogo}
        description="This permanently removes the default logo from Firebase Storage and database settings without affecting any customer or service photos."
        deleting={deletingLogo}
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={() => void handleConfirmDeleteDefaultLogo()}
      />
    </section>
  );
};
