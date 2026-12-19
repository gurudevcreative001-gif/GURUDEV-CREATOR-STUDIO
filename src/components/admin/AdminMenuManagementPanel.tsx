import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  ListPlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteDynamicMenuItem,
  reorderDynamicMenuItems,
  upsertDynamicMenuItem,
} from '../../services/firebaseService';
import type {
  DynamicMenuIconKey,
  DynamicMenuIconType,
  DynamicMenuItem,
  DynamicMenuLinkType,
  ServiceItem,
  SiteSettings,
} from '../../types/design';
import { shouldDeleteStorageMediaUrl } from '../../utils/adminMediaCleanup';
import {
  createStarterMenuPresets,
  DYNAMIC_MENU_LINK_PRESETS,
  getCustomerVisibleDynamicMenuItems,
  sanitizeCustomIconUrl,
  sanitizeDynamicMenuUrl,
  sanitizeMenuItemId,
  sortDynamicMenuItems,
  validateDynamicMenuDraft,
} from '../../utils/dynamicMenuUtils';
import { deleteAdminWebsitePhoto, uploadAdminWebsitePhoto } from '../../utils/mediaUpload';
import { DynamicMenuIcon, PRESET_MENU_ICON_OPTIONS, renderPresetMenuIconSvg } from '../DynamicMenuIcon';
import { BouncingDots } from '../Loaders';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';

interface AdminMenuManagementPanelProps {
  menuItems: DynamicMenuItem[];
  services: ServiceItem[];
  settings: SiteSettings;
}

interface MenuItemDraft {
  id?: string;
  title: string;
  subtitle: string;
  linkType: DynamicMenuLinkType;
  url: string;
  iconType: DynamicMenuIconType;
  iconKey: DynamicMenuIconKey;
  customIconUrl: string;
  enabled: boolean;
  openInNewTab: boolean;
  createdAt?: unknown;
}

const DEFAULT_DRAFT: MenuItemDraft = {
  title: '',
  subtitle: '',
  linkType: 'instagram',
  url: '',
  iconType: 'preset',
  iconKey: 'instagram',
  customIconUrl: '',
  enabled: true,
  openInNewTab: true,
};

const QUICK_LINK_TYPES: DynamicMenuLinkType[] = [
  'instagram',
  'youtube',
  'facebook',
  'telegram',
  'whatsapp',
  'custom',
];

export const AdminMenuManagementPanel: React.FC<AdminMenuManagementPanelProps> = ({
  menuItems,
  services,
  settings,
}) => {
  const formRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sortedItems = useMemo(() => sortDynamicMenuItems(menuItems), [menuItems]);
  const enabledCount = useMemo(
    () => sortedItems.filter((item) => item.enabled !== false).length,
    [sortedItems]
  );

  const [draft, setDraft] = useState<MenuItemDraft>(DEFAULT_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [seedingStarters, setSeedingStarters] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DynamicMenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const normalizedDraftUrl = useMemo(
    () => sanitizeDynamicMenuUrl(draft.url, draft.linkType),
    [draft.url, draft.linkType]
  );

  const resetForm = () => {
    setDraft(DEFAULT_DRAFT);
    setEditingId(null);
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const applyQuickTemplate = (linkType: DynamicMenuLinkType) => {
    const preset = DYNAMIC_MENU_LINK_PRESETS[linkType];
    setFeedback(null);
    setDraft((prev) => ({
      ...prev,
      linkType,
      title: editingId && prev.title.trim() ? prev.title : preset.defaultTitle,
      subtitle: editingId && prev.subtitle.trim() ? prev.subtitle : preset.defaultSubtitle,
      url:
        editingId && prev.url.trim()
          ? prev.url
          : linkType === 'whatsapp' && settings.whatsappNumber
            ? `https://wa.me/${settings.whatsappNumber.replace(/\D/g, '')}`
            : preset.urlPlaceholder,
      iconKey: prev.iconType === 'preset' ? preset.defaultIconKey : prev.iconKey,
    }));
  };

  const handleSelectLinkType = (linkType: DynamicMenuLinkType) => {
    const preset = DYNAMIC_MENU_LINK_PRESETS[linkType];
    setFeedback(null);
    setDraft((prev) => {
      const prevPreset = DYNAMIC_MENU_LINK_PRESETS[prev.linkType];
      const shouldSyncDefaultIcon = prev.iconKey === prevPreset.defaultIconKey;
      return {
        ...prev,
        linkType,
        iconKey: shouldSyncDefaultIcon ? preset.defaultIconKey : prev.iconKey,
      };
    });
  };

  const handleEditItem = (item: DynamicMenuItem) => {
    setFeedback(null);
    setEditingId(item.id);
    setDraft({
      id: item.id,
      title: item.title,
      subtitle: item.subtitle || '',
      linkType: item.linkType,
      url: item.url,
      iconType: item.iconType,
      iconKey: item.iconKey,
      customIconUrl: item.customIconUrl || '',
      enabled: item.enabled !== false,
      openInNewTab: item.openInNewTab !== false,
      createdAt: item.createdAt,
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleUploadCustomIcon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);
    setUploadingIcon(true);
    setUploadProgress(5);
    try {
      const res = await uploadAdminWebsitePhoto({
        file,
        folder: 'menu-icons',
        maxWidth: 512,
        onProgress: (pct) => setUploadProgress(pct),
      });
      setDraft((prev) => ({
        ...prev,
        iconType: 'custom',
        customIconUrl: res.url,
      }));
      setFeedback({
        type: 'success',
        message: 'Custom menu icon uploaded! Save the menu item to publish it live.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to upload custom icon.',
      });
    } finally {
      setUploadingIcon(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const validationError = validateDynamicMenuDraft({
      title: draft.title,
      url: draft.url,
      linkType: draft.linkType,
      iconType: draft.iconType,
      customIconUrl: draft.customIconUrl,
    });
    if (validationError) {
      setFeedback({ type: 'error', message: validationError });
      return;
    }

    const existingItem = editingId ? sortedItems.find((i) => i.id === editingId) : undefined;
    const nextOrder =
      existingItem?.displayOrder ||
      sortedItems.reduce((max, item) => Math.max(max, item.displayOrder || 0), 0) + 1;

    setSaving(true);
    try {
      const previousCustomUrl = existingItem?.customIconUrl || '';
      const nextCustomUrl =
        draft.iconType === 'custom' ? sanitizeCustomIconUrl(draft.customIconUrl) : '';

      const savedId = await upsertDynamicMenuItem({
        id: existingItem?.id || sanitizeMenuItemId(draft.id),
        title: draft.title.trim(),
        subtitle: draft.subtitle.trim(),
        linkType: draft.linkType,
        url: normalizedDraftUrl || draft.url.trim(),
        iconType: draft.iconType,
        iconKey: draft.iconKey,
        customIconUrl: nextCustomUrl,
        enabled: draft.enabled,
        displayOrder: nextOrder,
        openInNewTab: draft.openInNewTab,
        createdAt: existingItem?.createdAt,
      });

      if (
        previousCustomUrl &&
        previousCustomUrl !== nextCustomUrl &&
        shouldDeleteStorageMediaUrl(
          previousCustomUrl,
          settings,
          services,
          undefined,
          sortedItems.filter((item) => item.id !== savedId)
        )
      ) {
        void deleteAdminWebsitePhoto(previousCustomUrl);
      }

      setFeedback({
        type: 'success',
        message: editingId
          ? `Menu item "${draft.title.trim()}" updated and synced live to the Website Menu!`
          : `Menu item "${draft.title.trim()}" added and synced live to the Website Menu!`,
      });
      resetForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save menu item.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (item: DynamicMenuItem) => {
    setFeedback(null);
    setTogglingId(item.id);
    const nextEnabled = item.enabled === false;
    try {
      await upsertDynamicMenuItem({
        ...item,
        enabled: nextEnabled,
      });
      setFeedback({
        type: 'success',
        message: `"${item.title}" is now ${nextEnabled ? 'Enabled (visible on website)' : 'Disabled (hidden from customers)'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not update menu item visibility.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleCommitReorder = async (nextOrdered: DynamicMenuItem[]) => {
    setFeedback(null);
    setReordering(true);
    try {
      await reorderDynamicMenuItems(nextOrdered);
      setFeedback({
        type: 'success',
        message: 'Menu display order updated and synced live!',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save menu order.',
      });
    } finally {
      setReordering(false);
    }
  };

  const handleMoveIndex = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= sortedItems.length) return;
    const next = [...sortedItems];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    const reassigned = next.map((item, idx) => ({
      ...item,
      displayOrder: idx + 1,
    }));
    await handleCommitReorder(reassigned);
  };

  const handleDropOnRow = async (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const fromIndex = sortedItems.findIndex((i) => i.id === draggedId);
    const toIndex = sortedItems.findIndex((i) => i.id === targetId);
    setDraggedId(null);
    setDragOverId(null);
    if (fromIndex < 0 || toIndex < 0) return;

    const next = [...sortedItems];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    const reassigned = next.map((item, idx) => ({
      ...item,
      displayOrder: idx + 1,
    }));
    await handleCommitReorder(reassigned);
  };

  const handleSeedStarterLinks = async () => {
    setFeedback(null);
    setSeedingStarters(true);
    try {
      const existingIds = new Set(sortedItems.map((i) => i.id));
      const baseOrder =
        sortedItems.reduce((max, item) => Math.max(max, item.displayOrder || 0), 0) + 1;
      const missingStarters = createStarterMenuPresets(baseOrder).filter(
        (starter) => !existingIds.has(starter.id)
      );

      if (missingStarters.length === 0) {
        setFeedback({
          type: 'success',
          message: 'Starter social links (Instagram, YouTube, Facebook, WhatsApp) are already present.',
        });
        return;
      }

      for (const starter of missingStarters) {
        const customUrl =
          starter.linkType === 'whatsapp' && settings.whatsappNumber
            ? `https://wa.me/${settings.whatsappNumber.replace(/\D/g, '')}`
            : starter.url;
        await upsertDynamicMenuItem({
          ...starter,
          url: customUrl,
        });
      }

      setFeedback({
        type: 'success',
        message: `Added ${missingStarters.length} starter social menu items to Firebase!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to load starter social links.',
      });
    } finally {
      setSeedingStarters(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteDynamicMenuItem(deleteTarget.id);
      const remaining = sortedItems.filter((item) => item.id !== deleteTarget.id);

      if (
        deleteTarget.customIconUrl &&
        shouldDeleteStorageMediaUrl(
          deleteTarget.customIconUrl,
          settings,
          services,
          undefined,
          remaining
        )
      ) {
        void deleteAdminWebsitePhoto(deleteTarget.customIconUrl);
      }

      if (editingId === deleteTarget.id) {
        resetForm();
      }
      setFeedback({
        type: 'success',
        message: `Menu item "${deleteTarget.title}" deleted permanently.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete menu item.',
      });
    } finally {
      setDeleting(false);
    }
  };

  // Live iOS Website Menu Preview items combining existing visible items + active draft preview
  const previewItems = useMemo(() => {
    const visibleExisting = getCustomerVisibleDynamicMenuItems(sortedItems);
    const hasDraftContent = Boolean(draft.title.trim() || draft.url.trim());
    if (!hasDraftContent) {
      return visibleExisting;
    }

    const previewDraftItem: DynamicMenuItem = {
      id: editingId || '__draft_preview__',
      title: draft.title.trim() || DYNAMIC_MENU_LINK_PRESETS[draft.linkType].defaultTitle,
      subtitle: draft.subtitle.trim() || DYNAMIC_MENU_LINK_PRESETS[draft.linkType].defaultSubtitle,
      linkType: draft.linkType,
      url: normalizedDraftUrl || DYNAMIC_MENU_LINK_PRESETS[draft.linkType].urlPlaceholder,
      iconType: draft.iconType,
      iconKey: draft.iconKey,
      customIconUrl: draft.customIconUrl,
      enabled: draft.enabled,
      displayOrder: editingId
        ? sortedItems.find((i) => i.id === editingId)?.displayOrder || 1
        : visibleExisting.length + 1,
      openInNewTab: draft.openInNewTab,
    };

    if (!draft.enabled) {
      return visibleExisting.filter((i) => i.id !== editingId);
    }

    if (editingId) {
      const existsInVisible = visibleExisting.some((i) => i.id === editingId);
      if (existsInVisible) {
        return visibleExisting.map((i) => (i.id === editingId ? previewDraftItem : i));
      }
      return sortDynamicMenuItems([...visibleExisting, previewDraftItem]);
    }

    return [...visibleExisting, previewDraftItem];
  }, [sortedItems, draft, editingId, normalizedDraftUrl]);

  return (
    <div className="space-y-6" data-testid="admin-menu-management-panel">
      {/* Header Banner */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#A6F4EA]/45 border border-[#00B3A6]/35 text-[#004D4D] text-[11px] font-extrabold uppercase tracking-wider">
            <ListPlus className="w-3.5 h-3.5 text-[#007E7A]" aria-hidden="true" />
            <span>Dynamic Website Menu</span>
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#002B2B]">
            Menu Management
          </h2>
          <p className="text-xs sm:text-sm text-[#004D4D]/80 max-w-2xl">
            Add custom links like Instagram, YouTube, Facebook, Telegram, WhatsApp, or any custom URL with custom icons or uploaded logos. Drag items to reorder them — changes appear live on Desktop &amp; Mobile immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="px-3.5 py-2 rounded-2xl bg-[#E8FFFB] border border-[#00B3A6]/35 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#007E7A]">Total</p>
            <p className="font-mono-tabular font-extrabold text-lg text-[#002B2B]">
              {sortedItems.length}
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-2xl bg-[#34DCC7]/20 border border-[#00B3A6]/45 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#004D4D]">Live</p>
            <p className="font-mono-tabular font-extrabold text-lg text-[#002B2B]">
              {enabledCount}
            </p>
          </div>
          <button
            type="button"
            disabled={seedingStarters}
            onClick={() => void handleSeedStarterLinks()}
            data-testid="load-starter-menu-links-btn"
            className="gd-glow-btn-blue min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {seedingStarters ? (
              <BouncingDots size="xs" variant="dark" label="Loading..." />
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#007E7A]" aria-hidden="true" />
                <span>Load Starter Social Links</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Feedback Alert */}
      {feedback && (
        <div
          role="alert"
          data-testid="menu-management-feedback"
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold border flex items-center gap-2.5 shadow-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Editor + Live Preview Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Add / Edit Menu Item Form */}
        <div ref={formRef} className="xl:col-span-7 gd-card rounded-3xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#00B3A6]/30">
            <div className="flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl gd-admin-gradient-badge flex items-center justify-center">
                {editingId ? (
                  <Pencil className="w-4 h-4 text-white" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4 text-white" aria-hidden="true" />
                )}
              </span>
              <div>
                <h3 className="font-display font-extrabold text-base sm:text-lg text-[#002B2B]">
                  {editingId ? 'Edit Menu Item' : 'Add New Menu Item'}
                </h3>
                <p className="text-[11px] text-[#004D4D]/75">
                  Core links (Home, Change Language, Help &amp; Support, Terms, Logout) always stay protected.
                </p>
              </div>
            </div>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="gd-glow-btn-blue px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          {/* Quick Platform Templates */}
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#007E7A]">
              Quick Fill Templates
            </p>
            <div className="flex flex-wrap gap-2">
              {QUICK_LINK_TYPES.map((typeKey) => {
                const preset = DYNAMIC_MENU_LINK_PRESETS[typeKey];
                const isSelected = draft.linkType === typeKey;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    data-testid={`menu-quick-preset-${typeKey}`}
                    onClick={() => applyQuickTemplate(typeKey)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#007E7A] text-white border-[#007E7A] shadow-xs'
                        : 'bg-white text-[#002B2B] border-[#00B3A6]/35 hover:border-[#007E7A] hover:bg-[#E8FFFB]'
                    }`}
                  >
                    {renderPresetMenuIconSvg(preset.defaultIconKey, 'w-3.5 h-3.5')}
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSaveItem} className="space-y-4">
            {/* Title + Subtitle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="dynamic-menu-title"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Menu Item Name *
                </label>
                <input
                  id="dynamic-menu-title"
                  data-testid="menu-item-title-input"
                  type="text"
                  maxLength={120}
                  value={draft.title}
                  onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. Instagram, અમારી યુટ્યુબ ચેનલ"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-white text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dynamic-menu-subtitle"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Subtitle / Action Label (Optional)
                </label>
                <input
                  id="dynamic-menu-subtitle"
                  data-testid="menu-item-subtitle-input"
                  type="text"
                  maxLength={160}
                  value={draft.subtitle}
                  onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
                  placeholder={DYNAMIC_MENU_LINK_PRESETS[draft.linkType].defaultSubtitle}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-white text-sm font-medium text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
                />
              </div>
            </div>

            {/* Platform Type + URL */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="dynamic-menu-type"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Link Platform *
                </label>
                <select
                  id="dynamic-menu-type"
                  data-testid="menu-item-type-select"
                  value={draft.linkType}
                  onChange={(e) => handleSelectLinkType(e.target.value as DynamicMenuLinkType)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#4975B9]/40 bg-white text-sm font-semibold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                >
                  {QUICK_LINK_TYPES.map((typeKey) => (
                    <option key={typeKey} value={typeKey}>
                      {DYNAMIC_MENU_LINK_PRESETS[typeKey].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor="dynamic-menu-url"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Link / URL *
                </label>
                <input
                  id="dynamic-menu-url"
                  data-testid="menu-item-url-input"
                  type="text"
                  maxLength={1000}
                  value={draft.url}
                  onChange={(e) => setDraft((prev) => ({ ...prev, url: e.target.value }))}
                  placeholder={DYNAMIC_MENU_LINK_PRESETS[draft.linkType].urlPlaceholder}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#4975B9]/40 bg-white text-sm font-medium text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
                />
                {draft.url.trim() && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                    {normalizedDraftUrl ? (
                      <>
                        <span className="text-emerald-700 font-semibold truncate max-w-[340px]">
                          Resolved: {normalizedDraftUrl}
                        </span>
                        <a
                          href={normalizedDraftUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-bold text-[#4975B9] hover:underline shrink-0"
                        >
                          <span>Test Link</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </>
                    ) : (
                      <span className="text-rose-600 font-semibold">
                        Enter a valid domain, @handle, WhatsApp number, or https:// URL.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Icon Type Selector: Preset Icon OR Custom Logo Upload */}
            <div className="rounded-2xl border border-[#ACC0ED] bg-[#F4F7FD] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#121B30]">
                  Menu Icon / Custom Logo
                </span>
                <div className="inline-flex p-1 rounded-xl bg-white border border-[#ACC0ED]">
                  <button
                    type="button"
                    data-testid="menu-icon-mode-preset"
                    onClick={() => setDraft((prev) => ({ ...prev, iconType: 'preset' }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      draft.iconType === 'preset'
                        ? 'bg-[#4975B9] text-white'
                        : 'text-[#121B30] hover:bg-[#ACC0ED]/25'
                    }`}
                  >
                    Preset Icons
                  </button>
                  <button
                    type="button"
                    data-testid="menu-icon-mode-custom"
                    onClick={() => setDraft((prev) => ({ ...prev, iconType: 'custom' }))}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      draft.iconType === 'custom'
                        ? 'bg-[#4975B9] text-white'
                        : 'text-[#121B30] hover:bg-[#ACC0ED]/25'
                    }`}
                  >
                    Upload Logo / Icon
                  </button>
                </div>
              </div>

              {draft.iconType === 'preset' ? (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {PRESET_MENU_ICON_OPTIONS.map((opt) => {
                    const selected = draft.iconKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        data-testid={`menu-preset-icon-${opt.key}`}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            iconType: 'preset',
                            iconKey: opt.key,
                          }))
                        }
                        className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#4975B9] text-white border-[#4975B9] shadow-xs'
                            : 'bg-white text-[#121B30] border-[#ACC0ED] hover:border-[#4975B9]'
                        }`}
                      >
                        {renderPresetMenuIconSvg(opt.key, 'w-4 h-4')}
                        <span className="truncate max-w-full">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                  <DynamicMenuIcon
                    title={draft.title || 'Custom Icon'}
                    linkType={draft.linkType}
                    iconType={draft.iconType}
                    iconKey={draft.iconKey}
                    customIconUrl={draft.customIconUrl}
                  />
                  <div className="flex-1 space-y-2 w-full">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleUploadCustomIcon(e)}
                        className="hidden"
                        id="menu-custom-icon-upload"
                      />
                      <label
                        htmlFor="menu-custom-icon-upload"
                        data-testid="menu-upload-icon-btn"
                        className="gd-glow-btn-blue min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                        <span>
                          {uploadingIcon
                            ? `Uploading (${uploadProgress}%)`
                            : draft.customIconUrl
                              ? 'Replace Icon / Logo'
                              : 'Upload Custom Icon / Logo'}
                        </span>
                      </label>

                      {draft.customIconUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              iconType: 'preset',
                              customIconUrl: '',
                            }))
                          }
                          className="px-3 py-2 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                        >
                          Remove Icon
                        </button>
                      )}
                    </div>
                    {uploadingIcon && (
                      <div className="w-full h-2 rounded-full bg-white border border-[#ACC0ED] overflow-hidden">
                        <div
                          className="h-full bg-[#4975B9] transition-all duration-150"
                          style={{ width: `${Math.max(8, uploadProgress)}%` }}
                        />
                      </div>
                    )}
                    <p className="text-[11px] text-[#000000]/65">
                      Supports transparent PNG, JPG, JPEG, or WEBP from mobile gallery or computer.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Visibility & New Tab Switches */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#ACC0ED]">
                <input
                  type="checkbox"
                  data-testid="menu-item-enabled-checkbox"
                  checked={draft.enabled}
                  onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                  className="w-4 h-4 accent-[#4975B9] rounded"
                />
                <span className="text-xs font-extrabold text-[#121B30]">
                  Enabled (Show on Customer Website)
                </span>
              </label>

              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#ACC0ED]">
                <input
                  type="checkbox"
                  checked={draft.openInNewTab}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, openInNewTab: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#4975B9] rounded"
                />
                <span className="text-xs font-bold text-[#121B30]">Open Link in New Tab</span>
              </label>
            </div>

            {/* Submit Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="submit"
                disabled={saving || uploadingIcon}
                data-testid="save-menu-item-btn"
                className="gd-glow-btn-royal min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <BouncingDots size="xs" variant="white" label="Saving..." />
                ) : (
                  <>
                    <Save className="w-4 h-4" aria-hidden="true" />
                    <span>{editingId ? 'Update Menu Item' : 'Save & Add to Menu'}</span>
                  </>
                )}
              </button>

              {(draft.title || draft.url || draft.subtitle || editingId) && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="gd-glow-btn-blue min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Clear Form
                </button>
              )}
            </div>
          </form>
        </div>

        {/* Right: Live iOS-Style Menu Item Preview */}
        <div className="xl:col-span-5 gd-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ACC0ED]/70">
            <div>
              <h3 className="font-display font-extrabold text-base text-[#121B30]">
                Live Website Menu Preview
              </h3>
              <p className="text-[11px] text-[#000000]/65">
                iOS-style grouped drawer appearance for Desktop &amp; Mobile
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#ACC0ED]/35 text-[#121B30] text-[10px] font-extrabold uppercase tracking-wider">
              Live View
            </span>
          </div>

          <div
            data-testid="menu-item-live-preview"
            className="rounded-[24px] bg-[#F4F7FD] border border-[#ACC0ED] p-3.5 space-y-3 shadow-inner"
          >
            {/* Simulated Drawer Header Pill */}
            <div className="flex items-center justify-between px-2 py-1">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-4 rounded-full bg-[#41D181]" />
                <span className="text-xs font-extrabold text-[#121B30]">Website Menu</span>
              </div>
              <span className="text-[10px] font-bold text-[#4975B9]">
                {previewItems.length} Custom Link{previewItems.length === 1 ? '' : 's'}
              </span>
            </div>

            {/* Simulated Core Section */}
            <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#121B30]">
                <span>Home</span>
                <span className="text-[10px] font-bold text-[#4975B9]">Core</span>
              </div>
            </div>

            {/* Dynamic Menu Items Grouped iOS Section */}
            <div className="space-y-1.5">
              <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[#4975B9]">
                Quick Links &amp; Social
              </p>
              {previewItems.length === 0 ? (
                <div className="rounded-2xl bg-white border border-dashed border-[#4975B9]/35 px-4 py-5 text-center space-y-1">
                  <p className="text-xs font-bold text-[#121B30]">No active custom links yet</p>
                  <p className="text-[11px] text-[#000000]/60">
                    Type a Menu Item Name or click a Quick Fill template to preview it live.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-xs">
                  {previewItems.map((item) => {
                    const isDraftRow =
                      item.id === '__draft_preview__' ||
                      (editingId !== null && item.id === editingId);
                    return (
                      <div
                        key={item.id}
                        className={`px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                          isDraftRow ? 'bg-[#ACC0ED]/20' : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <DynamicMenuIcon
                            title={item.title}
                            linkType={item.linkType}
                            iconType={item.iconType}
                            iconKey={item.iconKey}
                            customIconUrl={item.customIconUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#000000] truncate">
                              {item.title}
                            </p>
                            {item.subtitle ? (
                              <p className="text-[11px] text-[#4975B9] font-medium truncate">
                                {item.subtitle}
                              </p>
                            ) : (
                              <p className="text-[10px] text-[#000000]/50 truncate">{item.url}</p>
                            )}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-[#4975B9] shrink-0" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Simulated Core Footer Links */}
            <div className="rounded-2xl bg-white border border-[#4975B9]/20 divide-y divide-[#4975B9]/12 overflow-hidden shadow-xs text-[11px] font-semibold text-[#121B30]/80">
              <div className="px-3.5 py-2 flex items-center justify-between">
                <span>Change Language</span>
                <span className="text-[10px] font-bold text-[#4975B9]">EN / GU / HI</span>
              </div>
              <div className="px-3.5 py-2">Help &amp; Support</div>
              <div className="px-3.5 py-2">Terms &amp; Conditions</div>
              <div className="px-3.5 py-2 text-rose-700 font-bold">Log Out</div>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Reorderable List of Menu Items */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-extrabold text-lg text-[#121B30]">
              Saved Menu Items ({sortedItems.length})
            </h3>
            <p className="text-xs text-[#000000]/65">
              Drag &amp; drop rows or use the Up / Down arrows to change the Website Menu order.
            </p>
          </div>
          {reordering && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ACC0ED]/35 text-[#121B30] text-xs font-bold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#4975B9]" aria-hidden="true" />
              <span>Saving order...</span>
            </span>
          )}
        </div>

        {sortedItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#4975B9]/35 bg-[#F4F7FD] p-8 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#ACC0ED]/35 text-[#4975B9] flex items-center justify-center">
              <ImagePlus className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="font-display font-extrabold text-sm text-[#121B30]">
                No Dynamic Menu Items Added Yet
              </p>
              <p className="text-xs text-[#000000]/65 max-w-md mx-auto">
                Add your first social link or custom menu item above, or click &ldquo;Load Starter Social Links&rdquo; to populate Instagram, YouTube, Facebook, and WhatsApp in one click.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5" data-testid="saved-menu-items-list">
            {sortedItems.map((item, idx) => {
              const isEnabled = item.enabled !== false;
              const isDragging = draggedId === item.id;
              const isDragTarget = dragOverId === item.id && draggedId !== item.id;
              const presetLabel = DYNAMIC_MENU_LINK_PRESETS[item.linkType].label;

              return (
                <div
                  key={item.id}
                  draggable
                  data-testid={`menu-row-${item.id}`}
                  onDragStart={(e) => {
                    setDraggedId(item.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverId !== item.id) setDragOverId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === item.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleDropOnRow(item.id);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition-all ${
                    isDragTarget
                      ? 'border-[#4975B9] bg-[#ACC0ED]/25 ring-2 ring-[#4975B9]/30'
                      : isDragging
                        ? 'opacity-50 border-[#4975B9] bg-white'
                        : isEnabled
                          ? 'border-[#ACC0ED] bg-white hover:border-[#4975B9]/60 shadow-xs'
                          : 'border-slate-200 bg-slate-50/80 opacity-85'
                  }`}
                >
                  {/* Left: Drag Handle, Order, Icon & Details */}
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <div
                      title="Drag to reorder"
                      className="mt-1 sm:mt-0 w-8 h-9 rounded-xl bg-[#F4F7FD] border border-[#ACC0ED] text-[#4975B9] flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-4 h-4" aria-hidden="true" />
                    </div>

                    <span className="mt-2 sm:mt-0 w-6 text-center font-mono-tabular text-xs font-extrabold text-[#4975B9] shrink-0">
                      #{idx + 1}
                    </span>

                    <DynamicMenuIcon
                      title={item.title}
                      linkType={item.linkType}
                      iconType={item.iconType}
                      iconKey={item.iconKey}
                      customIconUrl={item.customIconUrl}
                    />

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display font-extrabold text-sm text-[#121B30] truncate">
                          {item.title}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-[#ACC0ED]/35 text-[#121B30] text-[10px] font-extrabold uppercase tracking-wider">
                          {presetLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${
                            isEnabled
                              ? 'bg-[#41D181]/20 border-[#2EBB6C]/45 text-emerald-900'
                              : 'bg-slate-200 border-slate-300 text-slate-700'
                          }`}
                        >
                          {isEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>

                      {item.subtitle && (
                        <p className="text-xs font-semibold text-[#4975B9] truncate">
                          {item.subtitle}
                        </p>
                      )}

                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#000000]/70 hover:text-[#4975B9] hover:underline truncate max-w-full"
                      >
                        <span className="truncate">{item.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  {/* Right: Reorder Up/Down, Enable/Disable, Edit, Delete */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0 || reordering}
                        onClick={() => void handleMoveIndex(idx, -1)}
                        aria-label={`Move ${item.title} up`}
                        title="Move Up"
                        className="min-w-[36px] min-h-[36px] rounded-xl bg-[#F4F7FD] border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/40 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sortedItems.length - 1 || reordering}
                        onClick={() => void handleMoveIndex(idx, 1)}
                        aria-label={`Move ${item.title} down`}
                        title="Move Down"
                        className="min-w-[36px] min-h-[36px] rounded-xl bg-[#F4F7FD] border border-[#ACC0ED] text-[#121B30] hover:bg-[#ACC0ED]/40 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={togglingId === item.id}
                      data-testid={`menu-toggle-${item.id}`}
                      onClick={() => void handleToggleEnabled(item)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border cursor-pointer transition-colors disabled:opacity-60 ${
                        isEnabled
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      {isEnabled ? (
                        <>
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Disable</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Enable</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      data-testid={`menu-edit-${item.id}`}
                      onClick={() => handleEditItem(item)}
                      className="gd-glow-btn-blue min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`menu-delete-${item.id}`}
                      onClick={() => setDeleteTarget(item)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      <AdminDeleteConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Menu Item?"
        itemName={deleteTarget?.title || ''}
        itemTypeLabel="Dynamic Menu Item"
        description={`This removes "${deleteTarget?.title || ''}" (${deleteTarget?.url || ''}) from the customer Website Menu immediately.`}
        imageUrl={
          deleteTarget?.iconType === 'custom' ? deleteTarget.customIconUrl : undefined
        }
        deleting={deleting}
        confirmLabel="Yes, Delete Menu Item"
        onCancel={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
