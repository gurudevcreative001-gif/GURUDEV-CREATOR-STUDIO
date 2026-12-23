import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  History,
  Home,
  Image as ImageIcon,
  Layers,
  Menu,
  MessageCircle,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  Sliders,
  Smartphone,
  Sparkles,
  SunMedium,
  Upload,
  User,
  X,
} from 'lucide-react';
import { IconCustomizationProvider } from '../../context/IconCustomizationContext';
import { saveIconBackgroundSettings, subscribeDemoGallery } from '../../services/firebaseService';
import type {
  DemoGalleryItem,
  HomeIconTargetId,
  IconBackgroundSettings,
  IconTargetScope,
  ServiceCategoryConfig,
  ServiceIconKey,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { normalizeCategoryConfigList } from '../../utils/categoryUtils';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  areIconBackgroundSettingsEqual,
  BG_BLUR_MAX_PX,
  BG_BLUR_MIN_PX,
  BG_BRIGHTNESS_MAX_PERCENT,
  BG_BRIGHTNESS_MIN_PERCENT,
  BG_OVERLAY_OPACITY_MAX_PERCENT,
  BG_OVERLAY_OPACITY_MIN_PERCENT,
  buildIconOverrideKey,
  clampBackgroundBlurPx,
  clampBackgroundBrightnessPercent,
  clampBackgroundOverlayOpacityPercent,
  clampIconSizePercent,
  cloneIconBackgroundSettings,
  createDefaultIconBackgroundSettings,
  DEFAULT_BACKGROUND_CUSTOMIZATION,
  DEFAULT_CUSTOM_ICON_CONFIG,
  HOME_PAGE_ICON_TARGETS,
  ICON_SIZE_MAX_PERCENT,
  ICON_SIZE_MIN_PERCENT,
  isIconOverrideMeaningful,
  normalizeIconBackgroundSettings,
  removeIconOverrideEntry,
  sanitizeHexColor,
  setIconOverrideEntry,
  SUB_CATEGORY_ICON_TARGETS,
} from '../../utils/iconBackgroundUtils';
import {
  formatStorageUploadError,
  uploadAdminWebsiteMedia,
  validateIconAssetFile,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import { CategoryLogo } from '../CategoryLogo';
import { GlobalBackgroundLayer } from '../GlobalBackgroundLayer';
import { HomeIconSlot } from '../HomeIconSlot';
import { BouncingDots } from '../Loaders';
import { inferServiceIconKey, ServiceIcon } from '../ServiceIcon';
import { WhatsAppIcon } from '../WhatsAppIcon';

interface AdminIconBackgroundPanelProps {
  settings: SiteSettings;
  services: ServiceItem[];
}

type MainWorkspaceTab = 'icons' | 'background';
type PreviewViewport = 'mobile' | 'desktop';

interface IconTargetRow {
  key: string;
  id: string;
  scope: IconTargetScope;
  label: string;
  subtitle: string;
  serviceRef?: ServiceItem;
  categoryRef?: ServiceCategoryConfig;
  subCategoryKey?: ServiceIconKey;
  homeId?: HomeIconTargetId;
}

const COLOR_SWATCHES = [
  '#2563EB',
  '#121B30',
  '#41D181',
  '#EF4444',
  '#F59E0B',
  '#7C3AED',
  '#0EA5E9',
  '#FFFFFF',
];

const BG_COLOR_SWATCHES = [
  '#EEF4FF',
  '#F8FAFC',
  '#DBEAFE',
  '#E0E7FF',
  '#ECFDF5',
  '#FEF3C7',
  '#1E293B',
  '#0F172A',
];

export const AdminIconBackgroundPanel: React.FC<AdminIconBackgroundPanelProps> = ({
  settings,
  services,
}) => {
  const savedConfig = useMemo(
    () => normalizeIconBackgroundSettings(settings.iconBackgroundSettings),
    [settings.iconBackgroundSettings]
  );

  const [draft, setDraft] = useState<IconBackgroundSettings>(() =>
    cloneIconBackgroundSettings(savedConfig)
  );
  const [workspaceTab, setWorkspaceTab] = useState<MainWorkspaceTab>('icons');
  const [iconScopeTab, setIconScopeTab] = useState<IconTargetScope>('service');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOverrideKey, setSelectedOverrideKey] = useState<string>('');
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('mobile');

  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [iconUploadPct, setIconUploadPct] = useState(0);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [bgUploadPct, setBgUploadPct] = useState(0);
  const [galleryPickerMode, setGalleryPickerMode] = useState<'none' | 'icon' | 'background'>(
    'none'
  );
  const [demoGalleryItems, setDemoGalleryItems] = useState<DemoGalleryItem[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const iconFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const hasUnsavedChanges = useMemo(
    () => !areIconBackgroundSettingsEqual(savedConfig, draft),
    [savedConfig, draft]
  );

  // Sync draft automatically ONLY when user does not have pending unsaved local edits
  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraft(cloneIconBackgroundSettings(savedConfig));
    }
  }, [savedConfig, hasUnsavedChanges]);

  useEffect(() => {
    const unsub = subscribeDemoGallery(
      (items) => setDemoGalleryItems(items),
      () => undefined
    );
    return () => unsub();
  }, []);

  const categories = useMemo(
    () => normalizeCategoryConfigList(settings.categories),
    [settings.categories]
  );

  const allTargetsByScope = useMemo<Record<IconTargetScope, IconTargetRow[]>>(() => {
    const svcRows: IconTargetRow[] = (services || []).map((svc) => ({
      key: buildIconOverrideKey('service', svc.id),
      id: svc.id,
      scope: 'service',
      label: svc.name,
      subtitle: svc.category || 'Service',
      serviceRef: svc,
    }));

    const catRows: IconTargetRow[] = categories.map((cat) => ({
      key: buildIconOverrideKey('category', cat.id),
      id: cat.id,
      scope: 'category',
      label: cat.name,
      subtitle: cat.description || 'Main Category',
      categoryRef: cat,
    }));

    const subRows: IconTargetRow[] = SUB_CATEGORY_ICON_TARGETS.map((sub) => ({
      key: buildIconOverrideKey('subcategory', sub.key),
      id: sub.key,
      scope: 'subcategory',
      label: sub.label,
      subtitle: sub.subtitle,
      subCategoryKey: sub.key,
    }));

    const homeRows: IconTargetRow[] = HOME_PAGE_ICON_TARGETS.map((item) => ({
      key: buildIconOverrideKey('home', item.id),
      id: item.id,
      scope: 'home',
      label: item.label,
      subtitle: item.description,
      homeId: item.id,
    }));

    return {
      service: svcRows,
      category: catRows,
      subcategory: subRows,
      home: homeRows,
    };
  }, [services, categories]);

  const currentScopeRows = useMemo(() => {
    const rows = allTargetsByScope[iconScopeTab] || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.label.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
    );
  }, [allTargetsByScope, iconScopeTab, searchQuery]);

  useEffect(() => {
    const rows = allTargetsByScope[iconScopeTab] || [];
    if (rows.length === 0) return;
    if (!selectedOverrideKey || !rows.some((r) => r.key === selectedOverrideKey)) {
      setSelectedOverrideKey(rows[0].key);
    }
  }, [allTargetsByScope, iconScopeTab, selectedOverrideKey]);

  const selectedTarget = useMemo(() => {
    const rows = allTargetsByScope[iconScopeTab] || [];
    return rows.find((r) => r.key === selectedOverrideKey) || rows[0] || null;
  }, [allTargetsByScope, iconScopeTab, selectedOverrideKey]);

  const selectedIconConfig = useMemo(() => {
    if (!selectedTarget) return { ...DEFAULT_CUSTOM_ICON_CONFIG };
    return draft.icons[selectedTarget.key] || { ...DEFAULT_CUSTOM_ICON_CONFIG };
  }, [draft.icons, selectedTarget]);

  const galleryPickerPhotos = useMemo(() => {
    const urls = new Map<string, { url: string; label: string }>();
    const push = (rawUrl: string | undefined, label: string) => {
      const clean = String(rawUrl || '').trim();
      if (!clean) return;
      if (!urls.has(clean)) {
        urls.set(clean, { url: clean, label });
      }
    };
    (settings.galleryImages || []).forEach((g) => push(g.imageUrl, g.title || 'Studio Gallery'));
    (settings.sliderImages || []).forEach((s) => push(s.imageUrl, s.title || 'Home Slider'));
    demoGalleryItems
      .filter((d) => d.mediaType === 'photo')
      .forEach((d) => push(d.mediaUrl, d.title || 'Demo Gallery'));
    push(settings.bannerImageUrl, 'Home Banner');
    return Array.from(urls.values());
  }, [settings.galleryImages, settings.sliderImages, settings.bannerImageUrl, demoGalleryItems]);

  const customizedIconsCount = Object.keys(draft.icons).length;

  const updateSelectedIcon = (patch: Partial<typeof DEFAULT_CUSTOM_ICON_CONFIG>) => {
    if (!selectedTarget) return;
    setFeedback(null);
    const current = draft.icons[selectedTarget.key] || { ...DEFAULT_CUSTOM_ICON_CONFIG };
    const next = {
      ...current,
      ...patch,
    };
    setDraft((prev) => setIconOverrideEntry(prev, selectedTarget.key, next));
  };

  const handleRestoreSelectedIcon = () => {
    if (!selectedTarget) return;
    setFeedback(null);
    setDraft((prev) => removeIconOverrideEntry(prev, selectedTarget.key));
  };

  const handleIconFileUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !selectedTarget) return;
    const err = validateIconAssetFile(file);
    if (err) {
      setFeedback({ type: 'error', text: err });
      return;
    }

    setUploadingIcon(true);
    setIconUploadPct(5);
    setFeedback(null);
    try {
      const res = await uploadAdminWebsiteMedia({
        file,
        folder: 'icons',
        kind: 'photo',
        onProgress: (pct) => setIconUploadPct(pct),
      });
      updateSelectedIcon({
        sourceType: 'custom',
        customUrl: res.url,
      });
      setFeedback({
        type: 'success',
        text: `Icon uploaded for "${selectedTarget.label}". Preview updated — click Save Changes to publish live.`,
      });
    } catch (uploadErr) {
      setFeedback({
        type: 'error',
        text: formatStorageUploadError(uploadErr),
      });
    } finally {
      setUploadingIcon(false);
      setIconUploadPct(0);
    }
  };

  const handleBgFileUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const err = validateImageFileForUpload(file);
    if (err) {
      setFeedback({ type: 'error', text: err });
      return;
    }

    setUploadingBg(true);
    setBgUploadPct(5);
    setFeedback(null);
    try {
      const res = await uploadAdminWebsiteMedia({
        file,
        folder: 'website-bg',
        kind: 'photo',
        maxWidth: 1920,
        onProgress: (pct) => setBgUploadPct(pct),
      });
      setDraft((prev) => ({
        ...prev,
        background: {
          ...prev.background,
          mode: 'image',
          imageUrl: res.url,
        },
      }));
      setFeedback({
        type: 'success',
        text: 'Background image uploaded! Adjust Blur, Brightness & Overlay, then click Save Changes.',
      });
    } catch (uploadErr) {
      setFeedback({
        type: 'error',
        text: formatStorageUploadError(uploadErr),
      });
    } finally {
      setUploadingBg(false);
      setBgUploadPct(0);
    }
  };

  const handleResetBackground = () => {
    setFeedback(null);
    setDraft((prev) => ({
      ...prev,
      background: { ...DEFAULT_BACKGROUND_CUSTOMIZATION },
    }));
  };

  const handleCancelChanges = () => {
    setDraft(cloneIconBackgroundSettings(savedConfig));
    setGalleryPickerMode('none');
    setFeedback({
      type: 'success',
      text: 'Unsaved draft changes were discarded and reverted to saved settings.',
    });
  };

  const handleResetAllDefaults = () => {
    setDraft(createDefaultIconBackgroundSettings());
    setFeedback({
      type: 'success',
      text: 'Draft reset to Gurudev defaults. Click Save Changes to apply to the live website.',
    });
  };

  const handleSaveChanges = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveIconBackgroundSettings(draft);
      setDraft(cloneIconBackgroundSettings(saved));
      setFeedback({
        type: 'success',
        text: 'Icon & Background customization saved and synced live to the customer website!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatFirestoreUiError(err),
      });
    } finally {
      setSaving(false);
    }
  };

  const renderStaticHomeGlyph = (id: HomeIconTargetId, className = 'w-5 h-5', style?: React.CSSProperties) => {
    switch (id) {
      case 'home-nav-home':
        return <Home className={className} style={style} aria-hidden="true" />;
      case 'home-nav-orders':
        return <History className={className} style={style} aria-hidden="true" />;
      case 'home-nav-profile':
        return <User className={className} style={style} aria-hidden="true" />;
      case 'home-nav-create-order':
        return <Plus className={className} style={style} aria-hidden="true" />;
      case 'home-nav-menu':
        return <Menu className={className} style={style} aria-hidden="true" />;
      case 'home-notifications-bell':
        return <Bell className={className} style={style} aria-hidden="true" />;
      case 'home-category-arrow':
        return <ArrowRight className={className} style={style} aria-hidden="true" />;
      case 'home-whatsapp-floating':
        return (
          <span className="inline-flex items-center justify-center" style={style}>
            <WhatsAppIcon className={className} />
          </span>
        );
    }
  };

  const renderTargetThumb = (row: IconTargetRow, size: 'sm' | 'md' = 'sm') => {
    if (row.scope === 'category' && row.categoryRef) {
      return <CategoryLogo category={row.categoryRef} size={size === 'sm' ? 'xs' : 'md'} disableAnimation />;
    }
    if (row.scope === 'service' && row.serviceRef) {
      return <ServiceIcon service={row.serviceRef} size={size === 'sm' ? 'sm' : 'md'} />;
    }
    if (row.scope === 'subcategory' && row.subCategoryKey) {
      return <ServiceIcon iconKey={row.subCategoryKey} size={size === 'sm' ? 'sm' : 'md'} />;
    }
    if (row.scope === 'home' && row.homeId) {
      return (
        <span className="w-10 h-10 rounded-xl bg-[#EEF4FF] border border-[#3B82F6]/30 text-[#2563EB] inline-flex items-center justify-center shrink-0">
          <HomeIconSlot
            slotId={row.homeId}
            basePx={size === 'sm' ? 18 : 22}
            renderDefault={({ className, style }) =>
              renderStaticHomeGlyph(row.homeId!, className, style)
            }
          />
        </span>
      );
    }
    return null;
  };

  const sampleCategory = categories[0] || {
    id: 'cat-instagram',
    name: 'Instagram Services',
    description: 'Reels & Growth Creatives',
    iconKey: 'instagram' as const,
    logoUrl: '',
    enabled: true,
    displayOrder: 1,
  };

  const sampleService: ServiceItem =
    services[0] || {
      id: 'reel-editing-sample',
      name: 'Instagram Reel Editing',
      category: sampleCategory.name,
      categoryId: sampleCategory.id,
      price: 299,
      description: 'Trending beat-sync Reel edit with motion captions',
      imageUrl: '',
      iconKey: 'reels',
      enabled: true,
      displayOrder: 1,
      turnaround: '24 hrs',
      deliverables: ['Full HD MP4'],
    };

  return (
    <div data-testid="admin-icon-background-panel" className="space-y-4 sm:space-y-5">
      {/* Top Action Header Bar */}
      <div className="gd-card rounded-2xl p-4 sm:p-5 bg-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#121B30]">
              Icon &amp; Background Customization
            </h2>
            {hasUnsavedChanges ? (
              <span
                data-testid="icon-bg-unsaved-badge"
                className="px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold"
              >
                Unsaved Preview · Save to Go Live
              </span>
            ) : (
              <span
                data-testid="icon-bg-synced-badge"
                className="px-2.5 py-0.5 rounded-full bg-[#41D181]/20 border border-[#2EBB6C]/40 text-[#121B30] text-[11px] font-extrabold inline-flex items-center gap-1"
              >
                <Check className="w-3 h-3 text-[#16A34A]" aria-hidden="true" />
                Live Synced ({customizedIconsCount} custom icons)
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600">
            Customize Services, Categories, Sub-Categories, and Home icons (PNG, JPG, WebP, SVG) plus website background blur, brightness &amp; overlay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="icon-bg-reset-all-btn"
            onClick={handleResetAllDefaults}
            disabled={saving}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset All</span>
          </button>

          <button
            type="button"
            data-testid="icon-bg-cancel-btn"
            onClick={handleCancelChanges}
            disabled={saving || !hasUnsavedChanges}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-white hover:bg-[#EEF4FF] text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cancel Changes</span>
          </button>

          <button
            type="button"
            data-testid="icon-bg-save-btn"
            onClick={() => void handleSaveChanges()}
            disabled={saving}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-60 active:scale-[0.98] transition-all"
          >
            {saving ? <BouncingDots /> : <Save className="w-4 h-4" aria-hidden="true" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid="icon-bg-feedback-banner"
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold border flex items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main 2-Column Workspace: Controls (Left) + Live Preview (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* LEFT COLUMN: Controls (7 cols) */}
        <div className="xl:col-span-7 space-y-4">
          {/* Primary Tab Switcher: Icons vs Background */}
          <div
            role="tablist"
            aria-label="Customization Sections"
            className="gd-card rounded-2xl p-1.5 bg-white grid grid-cols-2 gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'icons'}
              data-testid="tab-icon-management"
              onClick={() => {
                setWorkspaceTab('icons');
                setGalleryPickerMode('none');
              }}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                workspaceTab === 'icons'
                  ? 'bg-[#121B30] text-white shadow-sm'
                  : 'text-[#121B30] hover:bg-[#EEF4FF]'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>1. Icon Management</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'background'}
              data-testid="tab-background-customization"
              onClick={() => {
                setWorkspaceTab('background');
                setGalleryPickerMode('none');
              }}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                workspaceTab === 'background'
                  ? 'bg-[#121B30] text-white shadow-sm'
                  : 'text-[#121B30] hover:bg-[#EEF4FF]'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>2. Background Customization</span>
            </button>
          </div>

          {/* SECTION 1: ICON MANAGEMENT */}
          {workspaceTab === 'icons' && (
            <div className="space-y-4">
              {/* Sub-Scope Tabs */}
              <div className="gd-card rounded-2xl p-3 bg-white space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5" role="tablist" aria-label="Icon Target Scopes">
                  {(
                    [
                      { id: 'service', label: `Services (${allTargetsByScope.service.length})` },
                      { id: 'category', label: `Main Category (${allTargetsByScope.category.length})` },
                      { id: 'subcategory', label: `Sub-Category (${allTargetsByScope.subcategory.length})` },
                      { id: 'home', label: `Home Icons (${allTargetsByScope.home.length})` },
                    ] as const
                  ).map((tab) => {
                    const active = iconScopeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`icon-scope-tab-${tab.id}`}
                        onClick={() => {
                          setIconScopeTab(tab.id);
                          setSearchQuery('');
                          setGalleryPickerMode('none');
                        }}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                          active
                            ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs'
                            : 'bg-[#F8FAFF] border-[#4975B9]/25 text-[#121B30] hover:bg-[#EEF4FF]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${iconScopeTab} name...`}
                    aria-label="Search icon target"
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#4975B9]/30 bg-white text-xs sm:text-sm text-[#121B30] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                  />
                </div>

                {/* Target List */}
                <IconCustomizationProvider value={draft}>
                  <div
                    data-testid="icon-target-list"
                    className="max-h-[250px] overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white"
                  >
                    {currentScopeRows.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">
                        No matching items found.
                      </p>
                    ) : (
                      currentScopeRows.map((row) => {
                        const isSelected = selectedTarget?.key === row.key;
                        const override = draft.icons[row.key];
                        const isCustomized = isIconOverrideMeaningful(override);
                        return (
                          <button
                            key={row.key}
                            type="button"
                            data-testid={`icon-target-row-${row.id}`}
                            onClick={() => {
                              setSelectedOverrideKey(row.key);
                              setGalleryPickerMode('none');
                            }}
                            className={`w-full px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#EEF4FF] border-l-4 border-l-[#2563EB]'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              {renderTargetThumb(row, 'sm')}
                              <span className="min-w-0">
                                <span className="block text-xs sm:text-sm font-bold text-[#121B30] truncate">
                                  {row.label}
                                </span>
                                <span className="block text-[11px] text-slate-500 truncate">
                                  {row.subtitle}
                                </span>
                              </span>
                            </span>

                            <span className="flex items-center gap-1.5 shrink-0">
                              {isCustomized && (
                                <span className="px-2 py-0.5 rounded-md bg-[#2563EB] text-white text-[10px] font-extrabold">
                                  Custom
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </IconCustomizationProvider>
              </div>

              {/* Selected Icon Customization Editor Card */}
              {selectedTarget && (
                <div
                  data-testid="selected-icon-editor"
                  className="gd-card rounded-2xl p-4 sm:p-5 bg-white space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <IconCustomizationProvider value={draft}>
                      <div className="flex items-center gap-3 min-w-0">
                        {renderTargetThumb(selectedTarget, 'md')}
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2563EB]">
                            Editing {selectedTarget.scope}
                          </p>
                          <h3 className="font-display font-extrabold text-sm sm:text-base text-[#121B30] truncate">
                            {selectedTarget.label}
                          </h3>
                        </div>
                      </div>
                    </IconCustomizationProvider>

                    <button
                      type="button"
                      data-testid="restore-default-icon-btn"
                      onClick={handleRestoreSelectedIcon}
                      disabled={!isIconOverrideMeaningful(selectedIconConfig)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore Default Icon</span>
                    </button>
                  </div>

                  {/* Upload from Gallery (PNG, JPG, SVG, WebP) + Pick Studio Gallery */}
                  <div className="space-y-2.5">
                    <label className="block text-xs font-extrabold text-[#121B30]">
                      Custom Icon Upload (PNG, JPG, SVG, WebP)
                    </label>
                    <input
                      ref={iconFileInputRef}
                      type="file"
                      accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        void handleIconFileUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="upload-icon-file-btn"
                        disabled={uploadingIcon}
                        onClick={() => iconFileInputRef.current?.click()}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {uploadingIcon
                            ? `Uploading ${iconUploadPct}%...`
                            : 'Upload Icon from Mobile / Gallery'}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-testid="pick-icon-from-gallery-btn"
                        onClick={() =>
                          setGalleryPickerMode((m) => (m === 'icon' ? 'none' : 'icon'))
                        }
                        className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-[#F8FAFF] hover:bg-[#EEF4FF] text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                        <span>Choose from Studio Gallery ({galleryPickerPhotos.length})</span>
                      </button>
                    </div>

                    {selectedIconConfig.customUrl && (
                      <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <img
                          src={resolveAssetUrl(selectedIconConfig.customUrl)}
                          alt="Selected custom icon"
                          className="w-9 h-9 object-contain rounded-lg bg-white border border-slate-200 p-0.5 shrink-0"
                        />
                        <span className="text-[11px] font-medium text-slate-600 truncate flex-1">
                          {selectedIconConfig.customUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedIcon({ customUrl: '', sourceType: 'default' })
                          }
                          aria-label="Clear custom icon image"
                          className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {/* Studio Gallery Picker Grid for Icon */}
                    {galleryPickerMode === 'icon' && (
                      <div className="p-3 rounded-xl bg-[#F8FAFF] border border-[#4975B9]/30 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#121B30]">
                            Select Studio Gallery Photo as Icon
                          </span>
                          <button
                            type="button"
                            onClick={() => setGalleryPickerMode('none')}
                            className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                        {galleryPickerPhotos.length === 0 ? (
                          <p className="text-xs text-slate-500 py-2">
                            No photos in Studio Gallery yet. Use Upload Icon above.
                          </p>
                        ) : (
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto">
                            {galleryPickerPhotos.map((item) => (
                              <button
                                key={item.url}
                                type="button"
                                onClick={() => {
                                  updateSelectedIcon({
                                    sourceType: 'custom',
                                    customUrl: item.url,
                                  });
                                  setGalleryPickerMode('none');
                                }}
                                title={item.label}
                                className="aspect-square rounded-xl overflow-hidden border-2 border-slate-200 hover:border-[#2563EB] bg-white p-0.5 cursor-pointer"
                              >
                                <img
                                  src={resolveAssetUrl(item.url)}
                                  alt={item.label}
                                  className="w-full h-full object-contain rounded-lg"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Icon Size Control (50% to 200%) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="icon-size-slider"
                        className="text-xs font-extrabold text-[#121B30] flex items-center gap-1.5"
                      >
                        <Sliders className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>Icon Size: {selectedIconConfig.sizePercent}%</span>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedIcon({
                              sizePercent: clampIconSizePercent(
                                selectedIconConfig.sizePercent - 10
                              ),
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
                        >
                          -10%
                        </button>
                        <button
                          type="button"
                          onClick={() => updateSelectedIcon({ sizePercent: 100 })}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
                        >
                          100%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSelectedIcon({
                              sizePercent: clampIconSizePercent(
                                selectedIconConfig.sizePercent + 10
                              ),
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer"
                        >
                          +10%
                        </button>
                      </div>
                    </div>

                    <input
                      id="icon-size-slider"
                      data-testid="icon-size-slider"
                      type="range"
                      min={ICON_SIZE_MIN_PERCENT}
                      max={ICON_SIZE_MAX_PERCENT}
                      step={5}
                      value={selectedIconConfig.sizePercent}
                      onChange={(e) =>
                        updateSelectedIcon({
                          sizePercent: clampIconSizePercent(Number(e.target.value)),
                        })
                      }
                      className="w-full accent-[#2563EB] cursor-pointer"
                    />
                  </div>

                  {/* Icon Color Picker */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="icon-color-picker"
                        className="text-xs font-extrabold text-[#121B30] flex items-center gap-1.5"
                      >
                        <Palette className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                        <span>
                          Icon Color:{' '}
                          {selectedIconConfig.color ? selectedIconConfig.color : 'Default'}
                        </span>
                      </label>
                      {selectedIconConfig.color && (
                        <button
                          type="button"
                          onClick={() => updateSelectedIcon({ color: '' })}
                          className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          Clear Color
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="icon-color-picker"
                        data-testid="icon-color-picker"
                        type="color"
                        value={selectedIconConfig.color || '#2563EB'}
                        onChange={(e) =>
                          updateSelectedIcon({
                            color: sanitizeHexColor(e.target.value, '#2563EB'),
                          })
                        }
                        className="w-10 h-10 rounded-xl border border-slate-300 cursor-pointer bg-white p-0.5"
                      />
                      {COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Set icon color ${hex}`}
                          onClick={() => updateSelectedIcon({ color: hex })}
                          className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform hover:scale-110 ${
                            selectedIconConfig.color === hex
                              ? 'border-[#121B30] ring-2 ring-[#2563EB]/40'
                              : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 2: BACKGROUND CUSTOMIZATION */}
          {workspaceTab === 'background' && (
            <div
              data-testid="background-customization-controls"
              className="gd-card rounded-2xl p-4 sm:p-5 bg-white space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                    Website Background Controls
                  </h3>
                  <p className="text-xs text-slate-600">
                    Blur &amp; Brightness affect only the background layer — text, icons, and service cards stay sharp.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="background-reset-btn"
                  onClick={handleResetBackground}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Background Reset</span>
                </button>
              </div>

              {/* Background Mode */}
              <div className="space-y-2">
                <span className="block text-xs font-extrabold text-[#121B30]">
                  Background Mode
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'default', label: 'Default Blue' },
                      { id: 'color', label: 'Solid Color' },
                      { id: 'image', label: 'Custom Photo' },
                    ] as const
                  ).map((modeBtn) => {
                    const active = draft.background.mode === modeBtn.id;
                    return (
                      <button
                        key={modeBtn.id}
                        type="button"
                        data-testid={`bg-mode-${modeBtn.id}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            background: {
                              ...prev.background,
                              mode:
                                modeBtn.id === 'image' && !prev.background.imageUrl
                                  ? prev.background.mode
                                  : modeBtn.id,
                            },
                          }))
                        }
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-[#F8FAFF] border-[#4975B9]/25 text-[#121B30] hover:bg-[#EEF4FF]'
                        }`}
                      >
                        {modeBtn.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Background Image Upload + Gallery Picker */}
              <div className="space-y-2.5">
                <span className="block text-xs font-extrabold text-[#121B30]">
                  Background Photo (Upload or Choose from Gallery)
                </span>
                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleBgFileUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="upload-bg-image-btn"
                    disabled={uploadingBg}
                    onClick={() => bgFileInputRef.current?.click()}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {uploadingBg ? `Uploading ${bgUploadPct}%...` : 'Upload Background Image'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="pick-bg-from-gallery-btn"
                    onClick={() =>
                      setGalleryPickerMode((m) => (m === 'background' ? 'none' : 'background'))
                    }
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-[#F8FAFF] hover:bg-[#EEF4FF] text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                    <span>Pick Photo from Gallery ({galleryPickerPhotos.length})</span>
                  </button>
                </div>

                {draft.background.imageUrl && (
                  <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <img
                      src={resolveAssetUrl(draft.background.imageUrl)}
                      alt="Selected background"
                      className="w-16 h-10 object-cover rounded-lg border border-slate-200 shrink-0"
                    />
                    <span className="text-[11px] text-slate-600 truncate flex-1">
                      {draft.background.imageUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            mode: 'default',
                            imageUrl: '',
                          },
                        }))
                      }
                      aria-label="Remove background photo"
                      className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {galleryPickerMode === 'background' && (
                  <div className="p-3 rounded-xl bg-[#F8FAFF] border border-[#4975B9]/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#121B30]">
                        Choose Gallery Photo for Background
                      </span>
                      <button
                        type="button"
                        onClick={() => setGalleryPickerMode('none')}
                        className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {galleryPickerPhotos.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">
                        No photos in Gallery yet. Upload a background photo above.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto">
                        {galleryPickerPhotos.map((item) => (
                          <button
                            key={item.url}
                            type="button"
                            onClick={() => {
                              setDraft((prev) => ({
                                ...prev,
                                background: {
                                  ...prev.background,
                                  mode: 'image',
                                  imageUrl: item.url,
                                },
                              }));
                              setGalleryPickerMode('none');
                            }}
                            className="aspect-video rounded-xl overflow-hidden border-2 border-slate-200 hover:border-[#2563EB] bg-slate-100 cursor-pointer"
                          >
                            <img
                              src={resolveAssetUrl(item.url)}
                              alt={item.label}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Background Color */}
              <div className="space-y-2">
                <label
                  htmlFor="bg-color-picker"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Background Color ({draft.background.color})
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="bg-color-picker"
                    data-testid="bg-color-picker"
                    type="color"
                    value={draft.background.color || '#EEF4FF'}
                    onChange={(e) => {
                      const hex = sanitizeHexColor(e.target.value, '#EEF4FF');
                      setDraft((prev) => ({
                        ...prev,
                        background: {
                          ...prev.background,
                          color: hex,
                          mode: prev.background.mode === 'image' ? 'image' : 'color',
                        },
                      }));
                    }}
                    className="w-10 h-10 rounded-xl border border-slate-300 cursor-pointer bg-white p-0.5"
                  />
                  {BG_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set background color ${hex}`}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            color: hex,
                            mode: prev.background.mode === 'image' ? 'image' : 'color',
                          },
                        }))
                      }
                      className={`w-8 h-8 rounded-full border-2 cursor-pointer transition-transform hover:scale-110 ${
                        draft.background.color === hex
                          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/30'
                          : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Background Blur Slider (0 to 20px) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="bg-blur-slider"
                    className="text-xs font-extrabold text-[#121B30]"
                  >
                    Background Blur: {draft.background.blurPx}px (0 – 20px)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        background: { ...prev.background, blurPx: 0 },
                      }))
                    }
                    className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    0px
                  </button>
                </div>
                <input
                  id="bg-blur-slider"
                  data-testid="bg-blur-slider"
                  type="range"
                  min={BG_BLUR_MIN_PX}
                  max={BG_BLUR_MAX_PX}
                  step={0.5}
                  value={draft.background.blurPx}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      background: {
                        ...prev.background,
                        blurPx: clampBackgroundBlurPx(Number(e.target.value)),
                      },
                    }))
                  }
                  className="w-full accent-[#2563EB] cursor-pointer"
                />
              </div>

              {/* Background Brightness Control (25% to 175%) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="bg-brightness-slider"
                    className="text-xs font-extrabold text-[#121B30] flex items-center gap-1.5"
                  >
                    <SunMedium className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                    <span>Background Brightness: {draft.background.brightnessPercent}%</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        background: { ...prev.background, brightnessPercent: 100 },
                      }))
                    }
                    className="text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    100%
                  </button>
                </div>
                <input
                  id="bg-brightness-slider"
                  data-testid="bg-brightness-slider"
                  type="range"
                  min={BG_BRIGHTNESS_MIN_PERCENT}
                  max={BG_BRIGHTNESS_MAX_PERCENT}
                  step={5}
                  value={draft.background.brightnessPercent}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      background: {
                        ...prev.background,
                        brightnessPercent: clampBackgroundBrightnessPercent(
                          Number(e.target.value)
                        ),
                      },
                    }))
                  }
                  className="w-full accent-[#2563EB] cursor-pointer"
                />
              </div>

              {/* Background Overlay Color & Transparency (0% to 90%) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label
                    htmlFor="bg-overlay-color-picker"
                    className="block text-xs font-extrabold text-[#121B30]"
                  >
                    Overlay Color ({draft.background.overlayColor})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="bg-overlay-color-picker"
                      data-testid="bg-overlay-color-picker"
                      type="color"
                      value={draft.background.overlayColor || '#0F172A'}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          background: {
                            ...prev.background,
                            overlayColor: sanitizeHexColor(e.target.value, '#0F172A'),
                          },
                        }))
                      }
                      className="w-10 h-10 rounded-xl border border-slate-300 cursor-pointer bg-white p-0.5"
                    />
                    {['#0F172A', '#FFFFFF', '#1E3A8A', '#000000'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Set overlay color ${hex}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            background: { ...prev.background, overlayColor: hex },
                          }))
                        }
                        className="w-7 h-7 rounded-full border border-slate-300 cursor-pointer"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="bg-overlay-opacity-slider"
                      className="text-xs font-extrabold text-[#121B30]"
                    >
                      Overlay Transparency: {draft.background.overlayOpacityPercent}%
                    </label>
                  </div>
                  <input
                    id="bg-overlay-opacity-slider"
                    data-testid="bg-overlay-opacity-slider"
                    type="range"
                    min={BG_OVERLAY_OPACITY_MIN_PERCENT}
                    max={BG_OVERLAY_OPACITY_MAX_PERCENT}
                    step={5}
                    value={draft.background.overlayOpacityPercent}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        background: {
                          ...prev.background,
                          overlayOpacityPercent: clampBackgroundOverlayOpacityPercent(
                            Number(e.target.value)
                          ),
                        },
                      }))
                    }
                    className="w-full accent-[#2563EB] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: LIVE INTERACTIVE PREVIEW (5 cols) */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3">
          <div className="gd-card rounded-2xl p-3.5 sm:p-4 bg-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-extrabold text-sm text-[#121B30]">
                  Live Website Preview
                </h3>
                <p className="text-[11px] text-slate-500">
                  Real-time preview before saving
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  data-testid="preview-viewport-mobile"
                  onClick={() => setPreviewViewport('mobile')}
                  aria-label="Mobile preview"
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-[#121B30] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mobile</span>
                </button>
                <button
                  type="button"
                  data-testid="preview-viewport-desktop"
                  onClick={() => setPreviewViewport('desktop')}
                  aria-label="Desktop preview"
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-[#121B30] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Desktop</span>
                </button>
              </div>
            </div>

            {/* Isolated Preview Canvas */}
            <IconCustomizationProvider value={draft}>
              <div
                data-testid="live-preview-stage"
                className={`relative rounded-2xl border-2 border-[#4975B9]/30 overflow-hidden shadow-inner mx-auto transition-all ${
                  previewViewport === 'mobile' ? 'max-w-[340px]' : 'w-full'
                }`}
              >
                {/* Background Layer ONLY receives blur/brightness/overlay */}
                <GlobalBackgroundLayer contained background={draft.background} />

                {/* Foreground Content Layer: strictly z-10 and unblurred */}
                <div
                  data-testid="live-preview-foreground"
                  className="relative z-10 flex flex-col justify-between min-h-[390px]"
                >
                  {/* Preview Header */}
                  <div className="bg-[#121B30] text-white px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-white text-[#121B30] font-extrabold text-[10px] inline-flex items-center justify-center shrink-0">
                        GD
                      </span>
                      <span className="font-display font-extrabold text-xs truncate">
                        {settings.brandName || 'GURUDEV STUDIO'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-[#ACC0ED]">
                      <HomeIconSlot
                        slotId="home-nav-home"
                        basePx={15}
                        renderDefault={({ className, style }) => (
                          <Home className={className} style={style} aria-hidden="true" />
                        )}
                      />
                      <HomeIconSlot
                        slotId="home-nav-orders"
                        basePx={15}
                        renderDefault={({ className, style }) => (
                          <History className={className} style={style} aria-hidden="true" />
                        )}
                      />
                      <HomeIconSlot
                        slotId="home-nav-profile"
                        basePx={15}
                        renderDefault={({ className, style }) => (
                          <User className={className} style={style} aria-hidden="true" />
                        )}
                      />
                      <HomeIconSlot
                        slotId="home-notifications-bell"
                        basePx={15}
                        renderDefault={({ className, style }) => (
                          <Bell className={className} style={style} aria-hidden="true" />
                        )}
                      />
                      <HomeIconSlot
                        slotId="home-nav-menu"
                        basePx={15}
                        renderDefault={({ className, style }) => (
                          <Menu className={className} style={style} aria-hidden="true" />
                        )}
                      />
                    </div>
                  </div>

                  {/* Preview Sample Cards */}
                  <div className="p-3.5 space-y-3 flex-1">
                    <div className="text-center">
                      <p className="font-display font-extrabold text-sm text-[#121B30]">
                        Gurudev Creator Studio
                      </p>
                      <p className="text-[11px] font-semibold text-[#121B30]/75">
                        Sharp text &amp; icons above blurred background
                      </p>
                    </div>

                    {/* Sample Category Card */}
                    <div className="bg-white rounded-2xl p-3 border border-[#3B82F6]/30 shadow-sm flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CategoryLogo category={sampleCategory} size="sm" disableAnimation />
                        <div className="min-w-0">
                          <p className="font-display font-extrabold text-xs text-[#121B30] truncate">
                            {sampleCategory.name}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            Main Category Preview
                          </p>
                        </div>
                      </div>
                      <span className="w-7 h-7 rounded-full bg-[#EFF6FF] text-[#2563EB] inline-flex items-center justify-center shrink-0">
                        <HomeIconSlot
                          slotId="home-category-arrow"
                          basePx={14}
                          renderDefault={({ className, style }) => (
                            <ArrowRight className={className} style={style} aria-hidden="true" />
                          )}
                        />
                      </span>
                    </div>

                    {/* Sample Service Card */}
                    <div className="bg-white rounded-2xl p-3 border border-[#3B82F6]/30 shadow-sm flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ServiceIcon service={sampleService} size="sm" />
                        <div className="min-w-0">
                          <p className="font-display font-extrabold text-xs text-[#121B30] truncate">
                            {sampleService.name}
                          </p>
                          <p className="text-[11px] font-extrabold text-[#4C63FF]">
                            ₹{sampleService.price || 299}
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-full bg-[#2563EB] text-white text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0">
                        <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                        <span>Order</span>
                      </span>
                    </div>
                  </div>

                  {/* Preview Bottom Action Strip */}
                  <div className="bg-white/95 border-t border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2563EB] text-white text-[11px] font-bold">
                      <HomeIconSlot
                        slotId="home-nav-create-order"
                        basePx={13}
                        renderDefault={({ className, style }) => (
                          <Plus className={className} style={style} aria-hidden="true" />
                        )}
                      />
                      <span>Create Order</span>
                    </span>

                    <span className="w-8 h-8 rounded-full bg-[#25D366] text-white inline-flex items-center justify-center shadow-xs">
                      <HomeIconSlot
                        slotId="home-whatsapp-floating"
                        basePx={18}
                        renderDefault={({ className, style }) => (
                          <MessageCircle className={className} style={style} aria-hidden="true" />
                        )}
                      />
                    </span>
                  </div>
                </div>
              </div>
            </IconCustomizationProvider>
          </div>
        </div>
      </div>
    </div>
  );
};
