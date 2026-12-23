import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  Layout,
  Loader2,
  Monitor,
  Palette,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  Wallet,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { saveAiDesignTheme } from '../../services/firebaseService';
import type {
  AiDesignButtonStyle,
  AiDesignFontFamily,
  AiDesignLayoutMode,
  AiDesignShadowPreset,
  AiDesignTheme,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import {
  ALLOWED_AI_BUTTON_STYLES,
  ALLOWED_AI_FONT_FAMILIES,
  ALLOWED_AI_LAYOUT_MODES,
  ALLOWED_AI_SHADOW_PRESETS,
  DEFAULT_DESIGN_THEME,
  getFontCssStack,
  getShadowCssValue,
  getThemeColorSwatches,
  hexToRgba,
  normalizeAiDesignTheme,
  normalizeHexColor,
} from '../../utils/aiDesignTheme';
import { resolveAssetUrlWithFallback } from '../../utils/assetUrl';
import { calculateServicePricing } from '../../utils/pricing';
import { formatPriceExactINR } from '../../utils/servicePackages';
import { SafeImage } from '../SafeImage';

interface AdminAiDesignPanelProps {
  settings: SiteSettings;
  services: ServiceItem[];
}

type EditorTab = 'colors' | 'typography' | 'layout';
type PreviewViewport = 'mobile' | 'desktop';
type ConfirmModalAction = 'apply' | 'restore' | 'reset-default' | null;

const MAX_CANVAS_SIDE_PX = 1280;
const FALLBACK_HEADER_LOGO = '/assets/aistudio/gurudev_20261125_095441_0000_824c6cf7.png';

async function compressImageFileToDataUrl(file: File): Promise<string> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please choose a PNG, JPG, or WebP screenshot image.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected image is too large (max 15 MB).');
  }

  return new Promise<string>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (width > MAX_CANVAS_SIDE_PX || height > MAX_CANVAS_SIDE_PX) {
          const ratio = Math.min(MAX_CANVAS_SIDE_PX / width, MAX_CANVAS_SIDE_PX / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process uploaded image in this browser.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        // Use WebP/JPEG compression so payload remains crisp and safely under 3 MB
        const outputMime = file.type === 'image/png' && file.size < 1.2 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(outputMime, 0.86);
        resolve(dataUrl);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to read image dimensions.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the uploaded image file.'));
    };
    img.src = objectUrl;
  });
}

interface ColorControlProps {
  label: string;
  value: string;
  onChange: (nextHex: string) => void;
}

const ColorControl: React.FC<ColorControlProps> = ({ label, value, onChange }) => {
  const safeHex = normalizeHexColor(value, '#4975B9');
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className="text-[11px] font-bold text-[#121B30]/80 truncate">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-[#ACC0ED] bg-white px-2.5 py-1.5">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(normalizeHexColor(e.target.value, safeHex))}
          aria-label={label}
          className="h-7 w-7 rounded-md border border-slate-200 cursor-pointer shrink-0 bg-transparent p-0"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onChange(safeHex)}
          maxLength={7}
          className="w-full min-w-0 text-xs font-mono-tabular font-semibold text-[#121B30] uppercase focus:outline-none"
        />
      </div>
    </label>
  );
};

export const AdminAiDesignPanel: React.FC<AdminAiDesignPanelProps> = ({ settings, services }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const liveTheme = useMemo(
    () =>
      settings.aiDesignTheme
        ? normalizeAiDesignTheme(settings.aiDesignTheme, DEFAULT_DESIGN_THEME)
        : DEFAULT_DESIGN_THEME,
    [settings.aiDesignTheme]
  );

  const previousTheme = useMemo(
    () =>
      settings.previousAiDesignTheme
        ? normalizeAiDesignTheme(settings.previousAiDesignTheme, DEFAULT_DESIGN_THEME)
        : null,
    [settings.previousAiDesignTheme]
  );

  const [draft, setDraft] = useState<AiDesignTheme>(() => ({ ...liveTheme }));
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);
  const [referenceImageUrl, setReferenceImageUrl] = useState<string>('');
  const [referenceFileName, setReferenceFileName] = useState<string>('');
  const [isDragOver, setIsDragOver] = useState(false);

  const [editorTab, setEditorTab] = useState<EditorTab>('colors');
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('mobile');
  const [showCompareRef, setShowCompareRef] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmModalAction>(null);

  const previewItems = useMemo(() => {
    const enabled = services.filter((s) => s.enabled && s.isActive !== false).slice(0, 4);
    if (enabled.length > 0) {
      return enabled.map((svc) => {
        const pricing = calculateServicePricing(svc, settings);
        return {
          id: svc.id,
          name: svc.name,
          price: pricing.finalOfferPrice,
          discountPct: pricing.discountPercentage > 0 ? Math.round(pricing.discountPercentage) : 0,
        };
      });
    }
    return [
      { id: 'sample-1', name: 'Instagram Reels Editing', price: 299, discountPct: 0 },
      { id: 'sample-2', name: 'Wedding Invitation Card', price: 399, discountPct: 15 },
      { id: 'sample-3', name: 'YouTube Thumbnail Design', price: 149, discountPct: 25 },
      { id: 'sample-4', name: 'Business Logo Design', price: 599, discountPct: 10 },
    ];
  }, [services, settings]);

  const logoSrc = resolveAssetUrlWithFallback(settings.logoUrl, FALLBACK_HEADER_LOGO);
  const brandName = (settings.brandName || 'GURUDEV CREATOR STUDIO').toUpperCase();
  const swatches = useMemo(() => getThemeColorSwatches(draft), [draft]);

  const updateDraftField = <K extends keyof AiDesignTheme>(key: K, value: AiDesignTheme[K]) => {
    setHasUnsavedDraft(true);
    setSuccessMsg(null);
    setDraft((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'buttonStyle') {
        next.buttonRadiusPx =
          value === 'pill' ? 999 : value === 'sharp' ? 4 : Math.max(8, Math.min(20, prev.buttonRadiusPx));
      }
      return next;
    });
  };

  const handleSelectedFile = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const compressedDataUrl = await compressImageFileToDataUrl(file);
      setReferenceImageUrl(compressedDataUrl);
      setReferenceFileName(file.name.slice(0, 100));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load reference image.');
    }
  };

  const handleAnalyzeWithAi = async () => {
    if (!referenceImageUrl) {
      setErrorMsg('Please upload a reference screenshot first.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Admin login expired. Please sign in again.');
      }
      const idToken = await currentUser.getIdToken(true);
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
      const res = await fetch(`${apiBase}/api/admin/ai-design/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          imageDataUrl: referenceImageUrl,
          fileName: referenceFileName,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        theme?: AiDesignTheme;
        error?: string;
      };

      if (!res.ok || !payload.theme) {
        throw new Error(payload.error || 'AI design analysis failed. Please retry.');
      }

      const safeDraft = normalizeAiDesignTheme({
        ...payload.theme,
        enabled: false,
      });
      setDraft(safeDraft);
      setHasUnsavedDraft(true);
      setSuccessMsg(
        `AI detected "${safeDraft.styleName}". Review and tweak below, then approve to publish to live site.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not analyze reference screenshot.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCancelDraft = () => {
    setDraft({ ...liveTheme });
    setHasUnsavedDraft(false);
    setErrorMsg(null);
    setSuccessMsg('Draft discarded. Live website design remains unchanged.');
  };

  const handleConfirmAction = async () => {
    const action = confirmAction;
    if (!action) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (action === 'apply') {
        const sanitizedLive = normalizeAiDesignTheme({
          ...draft,
          enabled: true,
          updatedAtIso: new Date().toISOString(),
        });
        await saveAiDesignTheme(sanitizedLive, liveTheme);
        setDraft(sanitizedLive);
        setHasUnsavedDraft(false);
        setSuccessMsg(
          `"${sanitizedLive.styleName}" is now live! Previous design has been backed up for instant restore.`
        );
      } else if (action === 'restore' && previousTheme) {
        await saveAiDesignTheme(previousTheme, liveTheme);
        setDraft(previousTheme);
        setHasUnsavedDraft(false);
        setSuccessMsg(`Restored previous design ("${previousTheme.styleName}") to the live website.`);
      } else if (action === 'reset-default') {
        const resetTheme: AiDesignTheme = {
          ...DEFAULT_DESIGN_THEME,
          enabled: false,
          updatedAtIso: new Date().toISOString(),
        };
        await saveAiDesignTheme(resetTheme, liveTheme);
        setDraft(resetTheme);
        setHasUnsavedDraft(false);
        setSuccessMsg('Website restored to the original Gurudev default design.');
      }
      setConfirmAction(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save theme to Firestore.');
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  };

  const safeDraftPreview = useMemo(() => normalizeAiDesignTheme(draft), [draft]);
  const previewShadow = getShadowCssValue(safeDraftPreview.cardShadow);
  const previewCardBorder = hexToRgba(safeDraftPreview.cardBorderColor, 0.35);

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto" data-testid="admin-ai-design-panel">
      {/* Header Banner */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg gd-admin-gradient-badge text-[11px] font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AI Design Generator</span>
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                liveTheme.enabled
                  ? 'bg-[#41D181]/20 border-[#2EBB6C] text-[#121B30]'
                  : 'bg-slate-100 border-slate-200 text-slate-700'
              }`}
            >
              Live: {liveTheme.enabled ? liveTheme.styleName : 'Original Default Theme'}
            </span>
            {hasUnsavedDraft && (
              <span className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-50 border border-amber-300 text-amber-900">
                Unsaved Draft
              </span>
            )}
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30]">
            Upload Reference Design &amp; Customize Live Website
          </h2>
          <p className="text-xs sm:text-sm text-[#000000]/70 max-w-3xl">
            AI analyzes layout, colors, gradients, fonts, cards, buttons &amp; spacing from your screenshot — while strictly preserving your Gurudev logo, services, prices, orders, and payments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {previousTheme && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmAction('restore')}
              className="gd-glow-btn-blue min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Undo2 className="w-4 h-4" aria-hidden="true" />
              <span>Restore Previous</span>
            </button>
          )}
          {liveTheme.enabled && (
            <button
              type="button"
              disabled={saving}
              onClick={() => setConfirmAction('reset-default')}
              className="min-h-[42px] px-3.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reset Default</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-300 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-800 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-950 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-900 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split Grid: Controls (left) | Live Preview (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Upload + AI Analyze + Manual Editor */}
        <div className="xl:col-span-6 space-y-5">
          {/* 1. Reference Screenshot Upload */}
          <div className="gd-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#121B30] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>1. Upload Reference Screenshot</span>
              </h3>
              {referenceImageUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setReferenceImageUrl('');
                    setReferenceFileName('');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-xs font-bold text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                void handleSelectedFile(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
                isDragOver
                  ? 'border-[#4975B9] bg-[#EEF4FF]'
                  : 'border-[#ACC0ED] bg-[#F8FAFF]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                data-testid="ai-design-file-input"
                onChange={(e) => void handleSelectedFile(e.target.files?.[0])}
              />

              {referenceImageUrl ? (
                <div className="flex flex-col sm:flex-row items-center gap-4 text-left">
                  <img
                    src={referenceImageUrl}
                    alt="Uploaded reference screenshot"
                    className="w-28 h-40 object-cover rounded-xl border border-[#ACC0ED] shadow-sm shrink-0 bg-white"
                  />
                  <div className="space-y-2 min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#121B30] truncate">
                      {referenceFileName || 'Reference image ready'}
                    </p>
                    <p className="text-[11px] text-[#000000]/65 leading-relaxed">
                      Click <strong>Analyze &amp; Generate Design</strong> to detect layout, gradient background, cards, typography, buttons, and spacing.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="gd-glow-btn-blue px-3 py-2 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        Change Photo
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 py-2">
                  <div className="mx-auto w-12 h-12 rounded-2xl gd-admin-gradient-badge flex items-center justify-center">
                    <Upload className="w-6 h-6 text-white" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#121B30]">
                      Select screenshot from Gallery or Drag &amp; Drop
                    </p>
                    <p className="text-[11px] text-[#000000]/60">
                      Supports PNG, JPG, WebP (auto-optimized for fast AI analysis)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="gd-glow-btn-blue min-h-[42px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>Choose Image from Gallery</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!referenceImageUrl || analyzing}
              data-testid="ai-design-analyze-btn"
              onClick={() => void handleAnalyzeWithAi()}
              className="gd-glow-btn-royal w-full min-h-[48px] rounded-xl font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Analyzing Design with AI...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" aria-hidden="true" />
                  <span>Analyze &amp; Generate Design</span>
                </>
              )}
            </button>

            {/* Detected Summary & Swatches */}
            <div className="rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED]/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#121B30] truncate">
                  {safeDraftPreview.styleName}
                </p>
                <span className="px-2 py-0.5 rounded-md bg-white border border-[#ACC0ED] text-[10px] font-bold uppercase text-[#4975B9]">
                  {safeDraftPreview.layoutMode}
                </span>
              </div>
              <p className="text-[11px] text-[#000000]/70 leading-relaxed">
                {safeDraftPreview.moodSummary}
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                {swatches.map((sw) => (
                  <div key={sw.label} className="text-center space-y-1">
                    <div
                      className="h-7 rounded-lg border border-black/10 shadow-xs"
                      style={{ backgroundColor: sw.color }}
                    />
                    <span className="text-[10px] font-semibold text-[#121B30]/75 block truncate">
                      {sw.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Edit Design Controls */}
          <div className="gd-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#121B30]">
                2. Edit Design (Colors, Fonts &amp; Spacing)
              </h3>
              <div className="inline-flex rounded-xl bg-[#EEF4FF] p-1 border border-[#ACC0ED]">
                {(
                  [
                    { id: 'colors', label: 'Colors', icon: <Palette className="w-3.5 h-3.5" /> },
                    { id: 'typography', label: 'Fonts', icon: <Type className="w-3.5 h-3.5" /> },
                    { id: 'layout', label: 'Layout', icon: <Layout className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEditorTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      editorTab === tab.id
                        ? 'bg-[#4975B9] text-white shadow-xs'
                        : 'text-[#121B30] hover:bg-white/70'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {editorTab === 'colors' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <ColorControl
                  label="Header Start"
                  value={draft.headerBgStart}
                  onChange={(v) => updateDraftField('headerBgStart', v)}
                />
                <ColorControl
                  label="Header End"
                  value={draft.headerBgEnd}
                  onChange={(v) => updateDraftField('headerBgEnd', v)}
                />
                <ColorControl
                  label="Header Text"
                  value={draft.headerTextColor}
                  onChange={(v) => updateDraftField('headerTextColor', v)}
                />
                <ColorControl
                  label="BG Gradient Top"
                  value={draft.canvasBgStart}
                  onChange={(v) => updateDraftField('canvasBgStart', v)}
                />
                <ColorControl
                  label="BG Gradient Mid"
                  value={draft.canvasBgMid}
                  onChange={(v) => updateDraftField('canvasBgMid', v)}
                />
                <ColorControl
                  label="BG Gradient Bottom"
                  value={draft.canvasBgEnd}
                  onChange={(v) => updateDraftField('canvasBgEnd', v)}
                />
                <ColorControl
                  label="Card Background"
                  value={draft.cardBgColor}
                  onChange={(v) => updateDraftField('cardBgColor', v)}
                />
                <ColorControl
                  label="Card Border Accent"
                  value={draft.cardBorderColor}
                  onChange={(v) => updateDraftField('cardBorderColor', v)}
                />
                <ColorControl
                  label="Heading Color"
                  value={draft.headingColor}
                  onChange={(v) => updateDraftField('headingColor', v)}
                />
                <ColorControl
                  label="Card Text Color"
                  value={draft.bodyTextColor}
                  onChange={(v) => updateDraftField('bodyTextColor', v)}
                />
                <ColorControl
                  label="Price Highlight"
                  value={draft.priceColor}
                  onChange={(v) => updateDraftField('priceColor', v)}
                />
                <ColorControl
                  label="Discount Badge BG"
                  value={draft.badgeBgColor}
                  onChange={(v) => updateDraftField('badgeBgColor', v)}
                />
                <ColorControl
                  label="Discount Badge Text"
                  value={draft.badgeTextColor}
                  onChange={(v) => updateDraftField('badgeTextColor', v)}
                />
                <ColorControl
                  label="Primary Button BG"
                  value={draft.buttonBgColor}
                  onChange={(v) => updateDraftField('buttonBgColor', v)}
                />
                <ColorControl
                  label="Primary Button Text"
                  value={draft.buttonTextColor}
                  onChange={(v) => updateDraftField('buttonTextColor', v)}
                />
              </div>
            )}

            {editorTab === 'typography' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-[11px] font-bold text-[#121B30]/80">Theme Name</span>
                    <input
                      type="text"
                      value={draft.styleName}
                      maxLength={80}
                      onChange={(e) => updateDraftField('styleName', e.target.value)}
                      className="rounded-xl border border-[#ACC0ED] bg-white px-3 py-2 text-xs font-semibold text-[#121B30] focus:border-[#4975B9] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold text-[#121B30]/80">Heading Font</span>
                    <select
                      value={draft.displayFont}
                      onChange={(e) =>
                        updateDraftField('displayFont', e.target.value as AiDesignFontFamily)
                      }
                      className="rounded-xl border border-[#ACC0ED] bg-white px-3 py-2 text-xs font-semibold text-[#121B30] focus:border-[#4975B9] focus:outline-none"
                    >
                      {ALLOWED_AI_FONT_FAMILIES.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-bold text-[#121B30]/80">Body &amp; Card Font</span>
                    <select
                      value={draft.bodyFont}
                      onChange={(e) =>
                        updateDraftField('bodyFont', e.target.value as AiDesignFontFamily)
                      }
                      className="rounded-xl border border-[#ACC0ED] bg-white px-3 py-2 text-xs font-semibold text-[#121B30] focus:border-[#4975B9] focus:outline-none"
                    >
                      {ALLOWED_AI_FONT_FAMILIES.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Heading Size</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.headingSizePx}px</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={40}
                      value={draft.headingSizePx}
                      onChange={(e) => updateDraftField('headingSizePx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Card Title Size</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.cardTitleSizePx}px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={24}
                      value={draft.cardTitleSizePx}
                      onChange={(e) => updateDraftField('cardTitleSizePx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Price Size</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.priceSizePx}px</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={28}
                      value={draft.priceSizePx}
                      onChange={(e) => updateDraftField('priceSizePx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>
                </div>

                <p className="text-[11px] text-[#121B30]/65 flex items-center gap-1.5 bg-[#EEF4FF] rounded-xl px-3 py-2 border border-[#ACC0ED]/60">
                  <ShieldCheck className="w-4 h-4 text-[#4975B9] shrink-0" aria-hidden="true" />
                  <span>
                    Brand Name, Logo, Service Names, Descriptions, and Real Prices are always kept untouched.
                  </span>
                </p>
              </div>
            )}

            {editorTab === 'layout' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[#121B30]/80 block">Layout Mode</span>
                    <div className="flex gap-1.5">
                      {ALLOWED_AI_LAYOUT_MODES.map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => updateDraftField('layoutMode', mode as AiDesignLayoutMode)}
                          className={`flex-1 py-2 rounded-xl text-[11px] font-bold capitalize border cursor-pointer ${
                            draft.layoutMode === mode
                              ? 'bg-[#4975B9] border-[#4975B9] text-white'
                              : 'bg-white border-[#ACC0ED] text-[#121B30]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[#121B30]/80 block">Button Shape</span>
                    <div className="flex gap-1.5">
                      {ALLOWED_AI_BUTTON_STYLES.map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() =>
                            updateDraftField('buttonStyle', style as AiDesignButtonStyle)
                          }
                          className={`flex-1 py-2 rounded-xl text-[11px] font-bold capitalize border cursor-pointer ${
                            draft.buttonStyle === style
                              ? 'bg-[#4975B9] border-[#4975B9] text-white'
                              : 'bg-white border-[#ACC0ED] text-[#121B30]'
                          }`}
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="space-y-1.5">
                    <span className="text-[11px] font-bold text-[#121B30]/80 block">Card Shadow</span>
                    <select
                      value={draft.cardShadow}
                      onChange={(e) =>
                        updateDraftField('cardShadow', e.target.value as AiDesignShadowPreset)
                      }
                      className="w-full rounded-xl border border-[#ACC0ED] bg-white px-3 py-2 text-xs font-semibold text-[#121B30] capitalize focus:border-[#4975B9] focus:outline-none"
                    >
                      {ALLOWED_AI_SHADOW_PRESETS.map((sh) => (
                        <option key={sh} value={sh}>
                          {sh}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Card Corner Radius</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.cardRadiusPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={draft.cardRadiusPx}
                      onChange={(e) => updateDraftField('cardRadiusPx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Card Inner Padding</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.cardPaddingPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={32}
                      value={draft.cardPaddingPx}
                      onChange={(e) => updateDraftField('cardPaddingPx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>

                  <label className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                      <span>Spacing Between Cards</span>
                      <span className="font-mono-tabular text-[#4975B9]">{draft.cardGapPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={28}
                      value={draft.cardGapPx}
                      onChange={(e) => updateDraftField('cardGapPx', Number(e.target.value))}
                      className="w-full accent-[#4975B9]"
                    />
                  </label>

                  {draft.buttonStyle !== 'pill' && (
                    <label className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold text-[#121B30]/80">
                        <span>Button Corner Radius</span>
                        <span className="font-mono-tabular text-[#4975B9]">{draft.buttonRadiusPx}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={28}
                        value={draft.buttonRadiusPx}
                        onChange={(e) => updateDraftField('buttonRadiusPx', Number(e.target.value))}
                        className="w-full accent-[#4975B9]"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. Admin Approval Action Bar */}
          <div className="gd-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              type="button"
              disabled={!hasUnsavedDraft || saving}
              onClick={handleCancelDraft}
              className="min-h-[44px] px-4 rounded-xl bg-white border border-[#ACC0ED] text-[#121B30] hover:bg-slate-50 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Cancel Draft</span>
            </button>

            <button
              type="button"
              disabled={saving}
              data-testid="ai-design-apply-btn"
              onClick={() => setConfirmAction('apply')}
              className="gd-glow-btn-royal min-h-[46px] px-5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>Approve &amp; Apply to Live Website</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Responsive Preview */}
        <div className="xl:col-span-6 xl:sticky xl:top-24 space-y-3">
          <div className="gd-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-[#121B30] flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                <span>Live Preview (Before Publishing)</span>
              </h3>

              <div className="flex items-center gap-2">
                {referenceImageUrl && (
                  <button
                    type="button"
                    onClick={() => setShowCompareRef((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      showCompareRef
                        ? 'bg-[#4975B9] border-[#4975B9] text-white'
                        : 'bg-white border-[#ACC0ED] text-[#121B30]'
                    }`}
                  >
                    Compare Ref
                  </button>
                )}
                <div className="inline-flex rounded-xl bg-[#EEF4FF] p-1 border border-[#ACC0ED]">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('mobile')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      previewViewport === 'mobile'
                        ? 'bg-[#121B30] text-white'
                        : 'text-[#121B30]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mobile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport('desktop')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                      previewViewport === 'desktop'
                        ? 'bg-[#121B30] text-white'
                        : 'text-[#121B30]'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Desktop</span>
                  </button>
                </div>
              </div>
            </div>

            <div
              className={`grid gap-4 items-start ${
                showCompareRef && referenceImageUrl ? 'sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {showCompareRef && referenceImageUrl && (
                <div className="rounded-2xl border border-[#ACC0ED] bg-slate-50 p-2.5 space-y-2">
                  <p className="text-[11px] font-bold text-center text-[#121B30]">
                    Reference Screenshot
                  </p>
                  <img
                    src={referenceImageUrl}
                    alt="Reference comparison"
                    className="w-full max-h-[500px] object-contain rounded-xl bg-white"
                  />
                </div>
              )}

              {/* Generated Live Theme Preview Frame */}
              <div className="flex justify-center">
                <div
                  data-testid="ai-design-live-preview"
                  className={`w-full overflow-hidden rounded-[26px] border-2 border-[#121B30]/15 shadow-xl transition-all ${
                    previewViewport === 'mobile' ? 'max-w-[360px]' : 'max-w-full'
                  }`}
                  style={{
                    fontFamily: getFontCssStack(safeDraftPreview.bodyFont),
                    background: `linear-gradient(180deg, ${safeDraftPreview.canvasBgStart} 0%, ${safeDraftPreview.canvasBgMid} 48%, ${safeDraftPreview.canvasBgEnd} 100%)`,
                  }}
                >
                  {/* Simulated Header */}
                  <div
                    className="flex items-center justify-between gap-2 px-3 py-2.5"
                    style={{
                      background: `linear-gradient(90deg, ${safeDraftPreview.headerBgStart} 0%, ${safeDraftPreview.headerBgEnd} 100%)`,
                      color: safeDraftPreview.headerTextColor,
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-white/15 inline-flex items-center justify-center shrink-0">
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="w-7 h-7 rounded-full overflow-hidden bg-white/20 shrink-0">
                        <SafeImage
                          src={logoSrc}
                          alt="Studio logo"
                          fallbackLabel="GD"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="text-[11px] font-extrabold tracking-tight truncate">
                        {brandName}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/25 text-[10px] font-bold font-mono-tabular shrink-0">
                      <Wallet className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                      <span>₹0.00</span>
                    </span>
                  </div>

                  {/* Preview Canvas Body */}
                  <div className="p-4 sm:p-5 space-y-4">
                    <h4
                      className="text-center font-extrabold tracking-tight leading-tight"
                      style={{
                        color: safeDraftPreview.headingColor,
                        fontFamily: getFontCssStack(safeDraftPreview.displayFont),
                        fontSize: `${safeDraftPreview.headingSizePx}px`,
                      }}
                    >
                      Select Service
                    </h4>

                    <div
                      className={
                        safeDraftPreview.layoutMode === 'grid'
                          ? 'grid grid-cols-2'
                          : 'flex flex-col'
                      }
                      style={{ gap: `${safeDraftPreview.cardGapPx}px` }}
                    >
                      {previewItems.map((item, idx) => {
                        const isSelected = idx === 1;
                        return (
                          <div
                            key={item.id}
                            className={`flex ${
                              safeDraftPreview.layoutMode === 'grid'
                                ? 'flex-col items-start justify-between gap-2'
                                : 'items-center justify-between gap-2'
                            } transition-all`}
                            style={{
                              backgroundColor: safeDraftPreview.cardBgColor,
                              borderRadius: `${safeDraftPreview.cardRadiusPx}px`,
                              padding: `${
                                safeDraftPreview.layoutMode === 'compact'
                                  ? Math.max(8, safeDraftPreview.cardPaddingPx - 5)
                                  : safeDraftPreview.cardPaddingPx
                              }px`,
                              border: `${isSelected ? 2 : 1.5}px solid ${
                                isSelected ? safeDraftPreview.priceColor : previewCardBorder
                              }`,
                              boxShadow: previewShadow,
                            }}
                          >
                            <span
                              className="font-bold leading-snug min-w-0"
                              style={{
                                color: safeDraftPreview.bodyTextColor,
                                fontSize: `${safeDraftPreview.cardTitleSizePx}px`,
                              }}
                            >
                              {item.name}
                            </span>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {item.discountPct > 0 && (
                                <span
                                  className="px-2 py-0.5 rounded-full font-extrabold text-[10px] leading-none"
                                  style={{
                                    backgroundColor: safeDraftPreview.badgeBgColor,
                                    color: safeDraftPreview.badgeTextColor,
                                  }}
                                >
                                  -{item.discountPct}%
                                </span>
                              )}
                              <span
                                className="font-extrabold font-mono-tabular whitespace-nowrap"
                                style={{
                                  color: safeDraftPreview.priceColor,
                                  fontSize: `${safeDraftPreview.priceSizePx}px`,
                                }}
                              >
                                {formatPriceExactINR(item.price)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Preview Primary Button */}
                    <div className="pt-1 flex justify-end">
                      <span
                        className="px-5 py-2.5 text-xs font-extrabold shadow-md inline-flex items-center gap-1.5"
                        style={{
                          backgroundColor: safeDraftPreview.buttonBgColor,
                          color: safeDraftPreview.buttonTextColor,
                          borderRadius: `${safeDraftPreview.buttonRadiusPx}px`,
                        }}
                      >
                        <span>Continue</span>
                        <span>→</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Admin Approval Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-[#121B30]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-design-confirm-title"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-[#ACC0ED]">
            <h3
              id="ai-design-confirm-title"
              className="font-display font-extrabold text-lg text-[#121B30]"
            >
              {confirmAction === 'apply'
                ? 'Apply New Design to Live Website?'
                : confirmAction === 'restore'
                  ? 'Restore Previous Website Design?'
                  : 'Reset to Default Website Design?'}
            </h3>
            <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
              {confirmAction === 'apply'
                ? `This will publish "${safeDraftPreview.styleName}" to all visitors immediately. Your current design will be backed up automatically so you can restore it anytime. All services, prices, orders, and payments remain untouched.`
                : confirmAction === 'restore'
                  ? `This will revert the live website back to "${previousTheme?.styleName || 'Previous Design'}".`
                  : 'This disables custom AI theme overrides and restores the original Gurudev light blue theme. Your current theme will remain backed up for restore.'}
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmAction(null)}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#121B30] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                data-testid="ai-design-confirm-publish-btn"
                onClick={() => void handleConfirmAction()}
                className={`min-h-[42px] px-5 rounded-xl text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                  confirmAction === 'reset-default'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                    : 'gd-glow-btn-royal'
                }`}
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>
                  {confirmAction === 'apply'
                    ? 'Yes, Apply Live'
                    : confirmAction === 'restore'
                      ? 'Yes, Restore'
                      : 'Yes, Reset Default'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
