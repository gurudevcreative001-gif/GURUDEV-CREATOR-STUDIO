import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileType2,
  Globe,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Star,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { saveCustomFontSettings } from '../../services/firebaseService';
import type {
  CustomFontAsset,
  CustomFontSettings,
  FontElementRole,
  FontPageKey,
  FontScriptType,
  SiteSettings,
} from '../../types/design';
import {
  clearFontAssignments,
  createEmptyCustomFontSettings,
  deleteCustomFont,
  findEnabledFontById,
  FONT_ELEMENT_ROLE_OPTIONS,
  FONT_PAGE_OPTIONS,
  FONT_SCRIPT_OPTIONS,
  getSafeFontFamilyId,
  normalizeCustomFontSettings,
  resolveCustomFontStackForTarget,
  toggleCustomFontEnabled,
  upsertCustomFont,
  validateCustomFontFile,
} from '../../utils/customFontUtils';
import {
  deriveDisplayNameFromFileName,
  detectFontFormatFromName,
  formatFileSizeLabel,
  getFontCssFormat,
} from '../../utils/fontEmojiUtils';
import { deleteAdminWebsitePhoto, uploadAdminCustomFont } from '../../utils/mediaUpload';
import { BouncingDots } from '../Loaders';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';

interface AdminFontManagementPanelProps {
  settings: SiteSettings;
}

const DEFAULT_SAMPLE_GU = 'ગુરુદેવ ક્રિએટર સ્ટુડિયો — પ્રીમિયમ ડિઝાઇન અને વિડિઓ એડિટિંગ ₹499';
const DEFAULT_SAMPLE_EN = 'Gurudev Creator Studio — Premium Design & Video Editing ₹499';

function createCustomFontId(): string {
  return `cf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const AdminFontManagementPanel: React.FC<AdminFontManagementPanelProps> = ({
  settings,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fontConfig, setFontConfig] = useState<CustomFontSettings>(() =>
    normalizeCustomFontSettings(settings.fontSettings || createEmptyCustomFontSettings())
  );
  const [assignmentsDirty, setAssignmentsDirty] = useState(false);

  // Upload / Replace Draft State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [replacingFontId, setReplacingFontId] = useState<string | null>(null);
  const [fontNameInput, setFontNameInput] = useState('');
  const [scriptInput, setScriptInput] = useState<FontScriptType>('both');
  const [previewSampleGu, setPreviewSampleGu] = useState(DEFAULT_SAMPLE_GU);
  const [previewSampleEn, setPreviewSampleEn] = useState(DEFAULT_SAMPLE_EN);
  const [draftPreviewFamily, setDraftPreviewFamily] = useState<string | null>(null);
  const [draftPreviewError, setDraftPreviewError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Feedback / Action State
  const [savingAssignments, setSavingAssignments] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [previewModalFont, setPreviewModalFont] = useState<CustomFontAsset | null>(null);
  const [deleteTargetFont, setDeleteTargetFont] = useState<CustomFontAsset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyFontId, setBusyFontId] = useState<string | null>(null);
  const [combinedPreviewPage, setCombinedPreviewPage] = useState<FontPageKey>('home');

  // Sync live Firestore changes when admin does not have unsaved assignment edits
  useEffect(() => {
    if (assignmentsDirty) return;
    setFontConfig(
      normalizeCustomFontSettings(settings.fontSettings || createEmptyCustomFontSettings())
    );
  }, [settings.fontSettings, assignmentsDirty]);

  // Load local font file into browser FontFace API for instant pre-upload preview
  useEffect(() => {
    if (!selectedFile) {
      setDraftPreviewFamily(null);
      setDraftPreviewError(null);
      return undefined;
    }

    const format = detectFontFormatFromName(selectedFile.name);
    if (!format) {
      setDraftPreviewFamily(null);
      setDraftPreviewError('Unsupported font format.');
      return undefined;
    }

    let cancelled = false;
    const objectUrl = URL.createObjectURL(selectedFile);
    const familyToken = `GD_DRAFT_PREVIEW_${Date.now().toString(36)}`;
    let loadedFace: FontFace | null = null;

    if (typeof FontFace !== 'undefined' && typeof document !== 'undefined') {
      const face = new FontFace(
        familyToken,
        `url('${objectUrl}') format('${getFontCssFormat(format)}')`,
        { display: 'swap' }
      );
      face
        .load()
        .then((resolved) => {
          if (cancelled) return;
          loadedFace = resolved;
          document.fonts.add(resolved);
          setDraftPreviewFamily(familyToken);
          setDraftPreviewError(null);
        })
        .catch(() => {
          if (cancelled) return;
          setDraftPreviewFamily(null);
          setDraftPreviewError(
            'Preview could not render this font file in the browser. Verify the file is a valid TTF, OTF, WOFF, or WOFF2 font.'
          );
        });
    } else {
      setDraftPreviewError(null);
    }

    return () => {
      cancelled = true;
      if (loadedFace && typeof document !== 'undefined') {
        try {
          document.fonts.delete(loadedFace);
        } catch {
          // ignore
        }
      }
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  const enabledFonts = useMemo(
    () => fontConfig.fonts.filter((f) => f.enabled),
    [fontConfig.fonts]
  );

  const replacingFont = useMemo(
    () => (replacingFontId ? fontConfig.fonts.find((f) => f.id === replacingFontId) || null : null),
    [fontConfig.fonts, replacingFontId]
  );

  const resetDraft = () => {
    setSelectedFile(null);
    setReplacingFontId(null);
    setFontNameInput('');
    setScriptInput('both');
    setDraftPreviewError(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    const err = validateCustomFontFile(file);
    if (err) {
      setStatusMessage({ type: 'error', text: err });
      e.target.value = '';
      return;
    }
    setStatusMessage(null);
    setSelectedFile(file);
    if (!replacingFontId && !fontNameInput.trim()) {
      setFontNameInput(deriveDisplayNameFromFileName(file.name, 'Custom Font'));
    }
  };

  const handleStartReplaceFont = (font: CustomFontAsset) => {
    setReplacingFontId(font.id);
    setFontNameInput(font.name);
    setScriptInput(font.script);
    setSelectedFile(null);
    setStatusMessage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleUploadAndSaveFont = async () => {
    if (!selectedFile) {
      setStatusMessage({ type: 'error', text: 'Please select a .ttf, .otf, .woff, or .woff2 font file.' });
      return;
    }
    const cleanName = fontNameInput.trim().slice(0, 80);
    if (!cleanName) {
      setStatusMessage({ type: 'error', text: 'Please enter a font name before uploading.' });
      return;
    }
    const format = detectFontFormatFromName(selectedFile.name);
    if (!format) {
      setStatusMessage({ type: 'error', text: 'Only .ttf, .otf, .woff, and .woff2 files are supported.' });
      return;
    }

    setUploading(true);
    setUploadProgress(5);
    setStatusMessage(null);
    try {
      const uploadRes = await uploadAdminCustomFont({
        file: selectedFile,
        onProgress: (pct) => setUploadProgress(pct),
      });

      const nowIso = new Date().toISOString();
      const existing = replacingFontId
        ? fontConfig.fonts.find((f) => f.id === replacingFontId)
        : null;
      const oldUrl = existing?.fileUrl || '';

      const asset: CustomFontAsset = {
        id: existing ? existing.id : createCustomFontId(),
        name: cleanName,
        script: scriptInput,
        format,
        fileUrl: uploadRes.url,
        fileName: selectedFile.name.slice(0, 140),
        fileSize: selectedFile.size,
        enabled: existing ? existing.enabled : true,
        isDefault: existing ? existing.isDefault : false,
        createdAt: existing ? existing.createdAt : nowIso,
        updatedAt: nowIso,
      };

      const nextConfig = upsertCustomFont(fontConfig, asset);
      const saved = await saveCustomFontSettings(nextConfig);
      setFontConfig(saved);
      setAssignmentsDirty(false);

      if (oldUrl && oldUrl !== uploadRes.url) {
        void deleteAdminWebsitePhoto(oldUrl);
      }

      setStatusMessage({
        type: 'success',
        text: existing
          ? `"${cleanName}" font file replaced and synced permanently.`
          : `"${cleanName}" uploaded permanently. Preview or apply it below.`,
      });
      resetDraft();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to upload custom font.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleToggleEnabled = async (font: CustomFontAsset) => {
    setBusyFontId(font.id);
    setStatusMessage(null);
    try {
      const next = toggleCustomFontEnabled(fontConfig, font.id, !font.enabled);
      const saved = await saveCustomFontSettings(next);
      setFontConfig(saved);
      setAssignmentsDirty(false);
      setStatusMessage({
        type: 'success',
        text: !font.enabled
          ? `"${font.name}" enabled.`
          : `"${font.name}" disabled and removed from active website assignments.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update font status.',
      });
    } finally {
      setBusyFontId(null);
    }
  };

  const handleQuickSetDefault = async (
    font: CustomFontAsset,
    target: 'website' | 'gujarati' | 'english'
  ) => {
    if (!font.enabled) {
      setStatusMessage({
        type: 'error',
        text: 'Enable this font first before setting it as a default font.',
      });
      return;
    }
    setBusyFontId(font.id);
    setStatusMessage(null);
    try {
      const next: CustomFontSettings = normalizeCustomFontSettings({
        ...fontConfig,
        defaultFontId: target === 'website' ? font.id : fontConfig.defaultFontId,
        defaultGujaratiFontId: target === 'gujarati' ? font.id : fontConfig.defaultGujaratiFontId,
        defaultEnglishFontId: target === 'english' ? font.id : fontConfig.defaultEnglishFontId,
      });
      const saved = await saveCustomFontSettings(next);
      setFontConfig(saved);
      setAssignmentsDirty(false);
      setStatusMessage({
        type: 'success',
        text:
          target === 'website'
            ? `"${font.name}" applied as Default Website Font.`
            : target === 'gujarati'
              ? `"${font.name}" applied as Default Gujarati Font.`
              : `"${font.name}" applied as Default English Font.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to set default font.',
      });
    } finally {
      setBusyFontId(null);
    }
  };

  const handleConfirmDeleteFont = async () => {
    if (!deleteTargetFont) return;
    setDeleting(true);
    setStatusMessage(null);
    try {
      const target = deleteTargetFont;
      const next = deleteCustomFont(fontConfig, target.id);
      const saved = await saveCustomFontSettings(next);
      setFontConfig(saved);
      setAssignmentsDirty(false);
      setDeleteTargetFont(null);
      if (target.fileUrl) {
        void deleteAdminWebsitePhoto(target.fileUrl);
      }
      if (replacingFontId === target.id) {
        resetDraft();
      }
      setStatusMessage({
        type: 'success',
        text: `"${target.name}" deleted permanently.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete font.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const updateAssignmentField = (updater: (prev: CustomFontSettings) => CustomFontSettings) => {
    setFontConfig((prev) => normalizeCustomFontSettings(updater(prev)));
    setAssignmentsDirty(true);
    setStatusMessage(null);
  };

  const handleSaveAssignments = async () => {
    setSavingAssignments(true);
    setStatusMessage(null);
    try {
      const saved = await saveCustomFontSettings(fontConfig);
      setFontConfig(saved);
      setAssignmentsDirty(false);
      setStatusMessage({
        type: 'success',
        text: 'Font assignments saved & applied live across Desktop and Mobile.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save font assignments.',
      });
    } finally {
      setSavingAssignments(false);
    }
  };

  const handleResetToSystemDefault = async () => {
    setSavingAssignments(true);
    setStatusMessage(null);
    try {
      const next = clearFontAssignments(fontConfig);
      const saved = await saveCustomFontSettings(next);
      setFontConfig(saved);
      setAssignmentsDirty(false);
      setStatusMessage({
        type: 'success',
        text: 'Live website fonts reset to System Default. Uploaded fonts remain in your library.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset fonts.',
      });
    } finally {
      setSavingAssignments(false);
    }
  };

  const combinedHeadingStack = resolveCustomFontStackForTarget(fontConfig, {
    pageKey: combinedPreviewPage,
    role: 'heading',
  });
  const combinedServiceStack = resolveCustomFontStackForTarget(fontConfig, {
    pageKey: combinedPreviewPage,
    role: 'serviceName',
  });
  const combinedDescStack = resolveCustomFontStackForTarget(fontConfig, {
    pageKey: combinedPreviewPage,
    role: 'description',
  });
  const combinedPriceStack = resolveCustomFontStackForTarget(fontConfig, {
    pageKey: combinedPreviewPage,
    role: 'price',
  });
  const combinedButtonStack = resolveCustomFontStackForTarget(fontConfig, {
    pageKey: combinedPreviewPage,
    role: 'button',
  });

  const activeDefaultSummary = [
    fontConfig.defaultFontId
      ? `Website: ${findEnabledFontById(fontConfig, fontConfig.defaultFontId)?.name || 'Custom'}`
      : null,
    fontConfig.defaultGujaratiFontId
      ? `ગુજરાતી: ${findEnabledFontById(fontConfig, fontConfig.defaultGujaratiFontId)?.name || 'Custom'}`
      : null,
    fontConfig.defaultEnglishFontId
      ? `English: ${findEnabledFontById(fontConfig, fontConfig.defaultEnglishFontId)?.name || 'Custom'}`
      : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6" data-testid="admin-font-management-panel">
      {/* Header Banner */}
      <div className="gd-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl gd-admin-gradient-badge flex items-center justify-center shrink-0">
            <Type className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#121B30]">
              Font Management (કસ્ટમ ફોન્ટ મેનેજમેન્ટ)
            </h2>
            <p className="text-xs sm:text-sm text-[#000000]/70 mt-0.5">
              Upload .ttf, .otf, .woff, or .woff2 fonts from gallery/files, preview Gujarati &amp; English text live, and assign them site-wide or per page and element.
            </p>
            {activeDefaultSummary.length > 0 && (
              <p className="text-[11px] font-bold text-[#4975B9] mt-1.5">
                Active Defaults: {activeDefaultSummary.join(' · ')}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-bold text-[#121B30] bg-[#EEF4FF] border border-[#ACC0ED] rounded-xl px-3 py-2">
          <FileType2 className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
          <span>{fontConfig.fonts.length} / 40 Fonts Saved</span>
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          role="status"
          data-testid="font-management-status"
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusMessage.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss status"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. UPLOAD & PRE-UPLOAD PREVIEW CARD */}
      <div className="gd-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-[#121B30] flex items-center gap-2">
              <Upload className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>
                {replacingFont ? `Change Font File: ${replacingFont.name}` : 'Upload New Font (ફોન્ટ અપલોડ કરો)'}
              </span>
            </h3>
            <p className="text-xs text-[#000000]/65 mt-0.5">
              Supported formats: .ttf, .otf, .woff, .woff2 (Max 10 MB). Stored permanently in cloud storage.
            </p>
          </div>
          {(selectedFile || replacingFont) && (
            <button
              type="button"
              onClick={resetDraft}
              disabled={uploading}
              className="text-xs font-bold text-rose-700 hover:underline cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2,application/font-woff,application/font-woff2"
          onChange={handleFilePicked}
          className="hidden"
          data-testid="font-file-input"
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#121B30]">
              Font File (Gallery / File Manager)
            </label>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              data-testid="font-pick-file-btn"
              className="w-full min-h-[46px] px-4 rounded-xl border-2 border-dashed border-[#4975B9]/60 bg-[#F4F8FF] hover:bg-[#E7F0FF] text-xs font-bold text-[#121B30] flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-[#4975B9] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {selectedFile ? selectedFile.name : 'Choose .ttf / .otf / .woff / .woff2'}
              </span>
            </button>
            {selectedFile && (
              <p className="text-[11px] text-[#000000]/65 font-medium">
                Format: {(detectFontFormatFromName(selectedFile.name) || '').toUpperCase()} · Size:{' '}
                {formatFileSizeLabel(selectedFile.size)}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="custom-font-name" className="block text-xs font-bold text-[#121B30]">
              Font Name (કસ્ટમ નામ)
            </label>
            <input
              id="custom-font-name"
              data-testid="font-name-input"
              type="text"
              maxLength={80}
              value={fontNameInput}
              onChange={(e) => setFontNameInput(e.target.value)}
              placeholder="e.g. Gurudev Gujarati Bold"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#ACC0ED] bg-white text-sm text-[#121B30] focus:outline-none focus:ring-2 focus:ring-[#4975B9]"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="custom-font-script" className="block text-xs font-bold text-[#121B30]">
              Language / Script (ભાષા)
            </label>
            <select
              id="custom-font-script"
              data-testid="font-script-select"
              value={scriptInput}
              onChange={(e) => setScriptInput(e.target.value as FontScriptType)}
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#ACC0ED] bg-white text-sm text-[#121B30] focus:outline-none focus:ring-2 focus:ring-[#4975B9]"
            >
              {FONT_SCRIPT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Instant Pre-Upload Preview Box */}
        {selectedFile && (
          <div className="rounded-2xl border border-[#4975B9]/40 bg-[#F4F8FF] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-[#121B30] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>Live Pre-Upload Preview (Website પર Apply કરતાં પહેલાં Preview)</span>
              </p>
              <span className="text-[11px] font-bold text-[#4975B9]">
                {fontNameInput.trim() || selectedFile.name}
              </span>
            </div>

            {draftPreviewError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                {draftPreviewError}
              </p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-xl bg-white border border-[#ACC0ED] p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
                  Gujarati Preview (ગુજરાતી)
                </p>
                <p
                  className="text-lg sm:text-xl font-bold text-[#121B30] leading-relaxed break-words"
                  style={
                    draftPreviewFamily
                      ? { fontFamily: `'${draftPreviewFamily}', 'Noto Sans Gujarati', sans-serif` }
                      : undefined
                  }
                >
                  {previewSampleGu}
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#ACC0ED] p-3.5 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
                  English Preview
                </p>
                <p
                  className="text-lg sm:text-xl font-bold text-[#121B30] leading-relaxed break-words"
                  style={
                    draftPreviewFamily
                      ? { fontFamily: `'${draftPreviewFamily}', 'DM Sans', sans-serif` }
                      : undefined
                  }
                >
                  {previewSampleEn}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <input
                type="text"
                value={previewSampleGu}
                onChange={(e) => setPreviewSampleGu(e.target.value)}
                placeholder="Type custom Gujarati preview text..."
                className="px-3 py-2 rounded-lg border border-[#ACC0ED] bg-white text-xs text-[#121B30]"
              />
              <input
                type="text"
                value={previewSampleEn}
                onChange={(e) => setPreviewSampleEn(e.target.value)}
                placeholder="Type custom English preview text..."
                className="px-3 py-2 rounded-lg border border-[#ACC0ED] bg-white text-xs text-[#121B30]"
              />
            </div>
          </div>
        )}

        {/* Upload Progress Bar & Action */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {uploading ? (
            <div className="flex-1 space-y-1">
              <div className="w-full h-2.5 rounded-full bg-[#DCE7FF] overflow-hidden">
                <div
                  className="h-full bg-[#4975B9] transition-all duration-200"
                  style={{ width: `${Math.max(6, uploadProgress)}%` }}
                />
              </div>
              <p className="text-[11px] font-bold text-[#4975B9]">
                Uploading font... {uploadProgress}%
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-[#000000]/60">
              Preview works locally before upload. Click save to store permanently in Firebase Storage.
            </p>
          )}
          <button
            type="button"
            data-testid="font-upload-save-btn"
            disabled={!selectedFile || !fontNameInput.trim() || uploading}
            onClick={() => void handleUploadAndSaveFont()}
            className="gd-glow-btn-royal min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            {uploading ? (
              <BouncingDots size="xs" variant="white" label="Saving..." />
            ) : (
              <>
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{replacingFont ? 'Replace & Save Font' : 'Upload Font'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. UPLOADED FONTS LIBRARY */}
      <div className="gd-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-[#121B30]">
              Uploaded Fonts Library ({fontConfig.fonts.length})
            </h3>
            <p className="text-xs text-[#000000]/65">
              Enable/disable, preview, replace, delete, or set any uploaded font as default.
            </p>
          </div>
        </div>

        {fontConfig.fonts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#ACC0ED] bg-[#F4F8FF] p-8 text-center space-y-2">
            <Type className="w-8 h-8 text-[#4975B9] mx-auto opacity-80" aria-hidden="true" />
            <p className="text-sm font-bold text-[#121B30]">No custom fonts uploaded yet</p>
            <p className="text-xs text-[#000000]/65">
              Choose a .ttf, .otf, .woff, or .woff2 font above to preview and add it to your studio library.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {fontConfig.fonts.map((font) => {
              const previewFamily = getSafeFontFamilyId(font, 'full');
              const isSiteDefault = fontConfig.defaultFontId === font.id;
              const isGuDefault = fontConfig.defaultGujaratiFontId === font.id;
              const isEnDefault = fontConfig.defaultEnglishFontId === font.id;
              const isBusy = busyFontId === font.id;

              return (
                <div
                  key={font.id}
                  data-testid={`font-card-${font.id}`}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                    font.enabled
                      ? 'bg-white border-[#ACC0ED]'
                      : 'bg-slate-50 border-slate-200 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="font-display font-extrabold text-sm sm:text-base text-[#121B30] truncate">
                          {font.name}
                        </h4>
                        <span className="px-2 py-0.5 rounded-md bg-[#EEF4FF] border border-[#ACC0ED] text-[10px] font-extrabold text-[#4975B9] uppercase">
                          {font.format}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 capitalize">
                          {font.script === 'both' ? 'GU + EN' : font.script}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#000000]/60 mt-0.5 truncate">
                        {font.fileName} · {formatFileSizeLabel(font.fileSize)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleEnabled(font)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 ${
                        font.enabled
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-slate-200 border-slate-300 text-slate-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{font.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>
                  </div>

                  {/* Active Default Tags */}
                  {(isSiteDefault || isGuDefault || isEnDefault) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isSiteDefault && (
                        <span className="px-2 py-0.5 rounded-md bg-[#121B30] text-white text-[10px] font-bold inline-flex items-center gap-1">
                          <Star className="w-3 h-3" aria-hidden="true" /> Website Default
                        </span>
                      )}
                      {isGuDefault && (
                        <span className="px-2 py-0.5 rounded-md bg-[#4975B9] text-white text-[10px] font-bold">
                          ગુજરાતી Default
                        </span>
                      )}
                      {isEnDefault && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">
                          English Default
                        </span>
                      )}
                    </div>
                  )}

                  {/* Sample Previews */}
                  <div className="rounded-xl bg-[#F4F8FF] border border-[#DCE7FF] p-3 space-y-1.5">
                    <p
                      className="text-sm font-bold text-[#121B30] truncate"
                      style={{ fontFamily: `'${previewFamily}', 'Noto Sans Gujarati', sans-serif` }}
                    >
                      {DEFAULT_SAMPLE_GU}
                    </p>
                    <p
                      className="text-xs font-semibold text-[#1E293B] truncate"
                      style={{ fontFamily: `'${previewFamily}', 'DM Sans', sans-serif` }}
                    >
                      {DEFAULT_SAMPLE_EN}
                    </p>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewModalFont(font)}
                      className="gd-glow-btn-blue px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Preview
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !font.enabled}
                      onClick={() => void handleQuickSetDefault(font, 'website')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#121B30] hover:bg-[#1E2E52] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                    >
                      <Star className="w-3.5 h-3.5" aria-hidden="true" /> Default
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !font.enabled}
                      onClick={() => void handleQuickSetDefault(font, 'gujarati')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#EEF4FF] border border-[#4975B9]/40 text-[#121B30] hover:bg-[#DCE7FF] text-[11px] font-bold cursor-pointer disabled:opacity-45"
                    >
                      GU Default
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !font.enabled}
                      onClick={() => void handleQuickSetDefault(font, 'english')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#EEF4FF] border border-[#4975B9]/40 text-[#121B30] hover:bg-[#DCE7FF] text-[11px] font-bold cursor-pointer disabled:opacity-45"
                    >
                      EN Default
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartReplaceFont(font)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#ACC0ED] bg-white hover:bg-[#F4F8FF] text-[11px] font-bold text-[#121B30] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Change
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTargetFont(font)}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. FONT APPLY SYSTEM (Default / Script / Role / Page) */}
      <div className="gd-card rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-[#121B30] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>Font Apply System (ફોન્ટ લાગુ કરો)</span>
            </h3>
            <p className="text-xs text-[#000000]/65 mt-0.5">
              Choose default fonts for the entire website, separate Gujarati &amp; English fonts, per-element roles, and per-page overrides.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingAssignments}
              onClick={() => void handleResetToSystemDefault()}
              className="px-3.5 py-2 rounded-xl border border-[#ACC0ED] bg-white hover:bg-[#F4F8FF] text-xs font-bold text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset to System Default</span>
            </button>
            <button
              type="button"
              data-testid="font-apply-save-btn"
              disabled={savingAssignments}
              onClick={() => void handleSaveAssignments()}
              className="gd-glow-btn-royal px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingAssignments ? (
                <BouncingDots size="xs" variant="white" label="Applying..." />
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>Apply &amp; Save to Website</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Website & Script Defaults */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="assign-default-website" className="block text-xs font-bold text-[#121B30]">
              Website Default Font (આખી વેબસાઈટ માટે)
            </label>
            <select
              id="assign-default-website"
              value={fontConfig.defaultFontId || ''}
              onChange={(e) =>
                updateAssignmentField((prev) => ({
                  ...prev,
                  defaultFontId: e.target.value || null,
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#ACC0ED] bg-white text-xs sm:text-sm text-[#121B30]"
            >
              <option value="">System Default (Keep Existing)</option>
              {enabledFonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.format.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="assign-default-gu" className="block text-xs font-bold text-[#121B30]">
              Gujarati Default Font (ગુજરાતી માટે)
            </label>
            <select
              id="assign-default-gu"
              value={fontConfig.defaultGujaratiFontId || ''}
              onChange={(e) =>
                updateAssignmentField((prev) => ({
                  ...prev,
                  defaultGujaratiFontId: e.target.value || null,
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#ACC0ED] bg-white text-xs sm:text-sm text-[#121B30]"
            >
              <option value="">Inherit Website / System Default</option>
              {enabledFonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.format.toUpperCase()})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="assign-default-en" className="block text-xs font-bold text-[#121B30]">
              English Default Font (English માટે)
            </label>
            <select
              id="assign-default-en"
              value={fontConfig.defaultEnglishFontId || ''}
              onChange={(e) =>
                updateAssignmentField((prev) => ({
                  ...prev,
                  defaultEnglishFontId: e.target.value || null,
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#ACC0ED] bg-white text-xs sm:text-sm text-[#121B30]"
            >
              <option value="">Inherit Website / System Default</option>
              {enabledFonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.format.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Element Role Fonts */}
        <div className="space-y-3">
          <h4 className="font-display font-bold text-sm text-[#121B30]">
            Element-wise Fonts (Heading, Service Name, Description, Button, Price)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FONT_ELEMENT_ROLE_OPTIONS.map((role) => (
              <div key={role.key} className="space-y-1.5">
                <label
                  htmlFor={`assign-role-${role.key}`}
                  className="block text-xs font-bold text-[#121B30]"
                >
                  {role.gujaratiLabel}
                </label>
                <select
                  id={`assign-role-${role.key}`}
                  value={fontConfig.roleFonts[role.key] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateAssignmentField((prev) => {
                      const nextRoles: Partial<Record<FontElementRole, string>> = {
                        ...prev.roleFonts,
                      };
                      if (val) nextRoles[role.key] = val;
                      else delete nextRoles[role.key];
                      return { ...prev, roleFonts: nextRoles };
                    });
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#ACC0ED] bg-white text-xs text-[#121B30]"
                >
                  <option value="">Inherit Default</option>
                  {enabledFonts.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.format.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Page-wise Fonts */}
        <div className="space-y-3">
          <h4 className="font-display font-bold text-sm text-[#121B30]">
            Page-wise Fonts (અલગ અલગ Pages માટે અલગ Font)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FONT_PAGE_OPTIONS.map((page) => (
              <div key={page.key} className="space-y-1.5">
                <label
                  htmlFor={`assign-page-${page.key}`}
                  className="block text-xs font-bold text-[#121B30]"
                >
                  {page.label} <span className="text-[#000000]/55 font-medium">({page.gujaratiLabel})</span>
                </label>
                <select
                  id={`assign-page-${page.key}`}
                  value={fontConfig.pageFonts[page.key] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateAssignmentField((prev) => {
                      const nextPages: Partial<Record<FontPageKey, string>> = {
                        ...prev.pageFonts,
                      };
                      if (val) nextPages[page.key] = val;
                      else delete nextPages[page.key];
                      return { ...prev, pageFonts: nextPages };
                    });
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#ACC0ED] bg-white text-xs text-[#121B30]"
                >
                  <option value="">Inherit Default</option>
                  {enabledFonts.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.format.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* Live Combined Website Preview */}
        <div className="rounded-2xl border border-[#4975B9]/40 bg-gradient-to-b from-[#EEF4FF] to-[#D6E4FF] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#121B30] flex items-center gap-1.5">
              <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
              <span>Combined Live Preview (Apply કરતાં પહેલાં જુઓ)</span>
            </p>
            <select
              value={combinedPreviewPage}
              onChange={(e) => setCombinedPreviewPage(e.target.value as FontPageKey)}
              className="px-3 py-1.5 rounded-lg border border-[#ACC0ED] bg-white text-xs font-bold text-[#121B30]"
            >
              {FONT_PAGE_OPTIONS.map((page) => (
                <option key={page.key} value={page.key}>
                  Preview Page: {page.label}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl bg-white border border-[#ACC0ED] p-4 sm:p-5 space-y-3 shadow-sm">
            <h5
              className="text-xl sm:text-2xl font-extrabold text-[#121B30]"
              style={combinedHeadingStack ? { fontFamily: combinedHeadingStack } : undefined}
            >
              Premium Creative Services · પ્રીમિયમ ક્રિએટિવ સર્વિસિસ
            </h5>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE7FF] bg-[#F8FAFF] p-3.5">
              <div className="min-w-0 flex-1 space-y-1">
                <p
                  className="text-base font-bold text-[#0A0F1D]"
                  style={combinedServiceStack ? { fontFamily: combinedServiceStack } : undefined}
                >
                  Instagram Reel Video Editing · ઇન્સ્ટાગ્રામ રીલ એડિટિંગ
                </p>
                <p
                  className="text-xs sm:text-sm text-slate-600"
                  style={combinedDescStack ? { fontFamily: combinedDescStack } : undefined}
                >
                  Fast delivery with clean branding. ઝડપી અને આકર્ષક ડિઝાઇન સર્વિસ.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span
                  className="text-lg font-extrabold text-[#4C63FF]"
                  style={combinedPriceStack ? { fontFamily: combinedPriceStack } : undefined}
                >
                  ₹499
                </span>
                <button
                  type="button"
                  className="px-4 py-2 rounded-full bg-[#2563EB] text-white text-xs font-extrabold cursor-default"
                  style={combinedButtonStack ? { fontFamily: combinedButtonStack } : undefined}
                >
                  Order Now · ઓર્ડર કરો
                </button>
              </div>
            </div>
          </div>

          {assignmentsDirty && (
            <p className="text-[11px] font-bold text-amber-800">
              Unsaved font assignment changes. Click &ldquo;Apply &amp; Save to Website&rdquo; to publish live.
            </p>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewModalFont && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewModalFont(null);
          }}
        >
          <div className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-4 border border-[#ACC0ED] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-extrabold text-lg text-[#121B30]">
                  {previewModalFont.name}
                </h3>
                <p className="text-xs text-[#000000]/65">
                  {previewModalFont.format.toUpperCase()} · {previewModalFont.script.toUpperCase()} ·{' '}
                  {formatFileSizeLabel(previewModalFont.fileSize)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalFont(null)}
                aria-label="Close font preview"
                className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#121B30] hover:bg-[#121B30] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="space-y-4 rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED] p-4"
              style={{
                fontFamily: `'${getSafeFontFamilyId(previewModalFont, 'full')}', 'Noto Sans Gujarati', 'DM Sans', sans-serif`,
              }}
            >
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#4975B9] font-sans">
                  Gujarati (Heading / Body / Numbers)
                </p>
                <p className="text-2xl font-extrabold text-[#121B30] mt-1">
                  ગુરુદેવ ક્રિએટર સ્ટુડિયો
                </p>
                <p className="text-sm text-slate-700 mt-1">
                  અ આ ઇ ઈ ઉ ઊ એ ઐ ઓ ઔ · ક ખ ગ ઘ ચ છ જ ઝ · ૦ ૧ ૨ ૩ ૪ ૫ ૬ ૭ ૮ ૯
                </p>
              </div>
              <div className="border-t border-[#DCE7FF] pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#4975B9] font-sans">
                  English (Heading / Body / Currency)
                </p>
                <p className="text-2xl font-extrabold text-[#121B30] mt-1">
                  Gurudev Creator Studio
                </p>
                <p className="text-sm text-slate-700 mt-1">
                  ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz · 0123456789 · ₹499
                </p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewModalFont(null)}
                className="gd-glow-btn-royal px-5 py-2 rounded-xl text-xs font-bold cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={Boolean(deleteTargetFont)}
        title="Delete Custom Font?"
        itemName={deleteTargetFont?.name || ''}
        itemTypeLabel="Custom Font"
        description="This permanently removes the font file from storage and clears it from any default, role, or page font assignments."
        deleting={deleting}
        onCancel={() => setDeleteTargetFont(null)}
        onConfirm={handleConfirmDeleteFont}
      />
    </div>
  );
};
