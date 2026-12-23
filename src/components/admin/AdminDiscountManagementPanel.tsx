import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit2,
  Layers,
  Percent,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { batchUpdateServiceOffers, updateSiteSettings } from '../../services/firebaseService';
import type { ServiceItem, SiteSettings } from '../../types/design';
import { normalizeCategoryConfigList, resolveServiceCategoryId } from '../../utils/categoryUtils';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import { formatPriceINR } from '../../utils/orderUtils';
import {
  buildSelectiveServiceDiscountPatch,
  calculateSelectiveServicePricing,
  computeSelectiveDiscountPreview,
} from '../../utils/pricing';
import { BouncingDots } from '../Loaders';

interface AdminDiscountManagementPanelProps {
  services: ServiceItem[];
  settings: SiteSettings;
}

interface ServiceDiscountDraft {
  enabled: boolean;
  mode: 'percentage' | 'fixed';
  valueInput: string;
}

function createDraftFromService(service: ServiceItem, settings: SiteSettings): ServiceDiscountDraft {
  const pricing = calculateSelectiveServicePricing(service, settings);
  if (pricing.isOfferActive && pricing.discountAmount > 0) {
    if (service.discountType === 'fixed') {
      return {
        enabled: true,
        mode: 'fixed',
        valueInput: String(pricing.discountAmount),
      };
    }
    return {
      enabled: true,
      mode: 'percentage',
      valueInput: String(pricing.discountPercentage || service.discountValue || 10),
    };
  }
  return {
    enabled: true,
    mode: 'percentage',
    valueInput: '15',
  };
}

export const AdminDiscountManagementPanel: React.FC<AdminDiscountManagementPanelProps> = ({
  services,
  settings,
}) => {
  // Shared status
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const categories = useMemo(() => normalizeCategoryConfigList(settings.categories), [settings.categories]);
  const activeServices = useMemo(
    () => services.filter((s) => s.enabled !== false && s.isActive !== false),
    [services]
  );

  // =========================================================================
  // TAB 1: SELECTIVE SERVICE DISCOUNT MANAGEMENT
  // =========================================================================
  const [editorCategoryFilter, setEditorCategoryFilter] = useState<string>('all');
  const [singleSelectServiceId, setSingleSelectServiceId] = useState<string>('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [serviceDrafts, setServiceDrafts] = useState<Record<string, ServiceDiscountDraft>>({});
  const [multiPickerSearch, setMultiPickerSearch] = useState('');
  const [showMultiPicker, setShowMultiPicker] = useState(true);

  // Batch helper inputs when 2+ services selected
  const [batchApplyMode, setBatchApplyMode] = useState<'percentage' | 'fixed'>('percentage');
  const [batchApplyValue, setBatchApplyValue] = useState<string>('20');

  // Bottom list filters
  const [serviceSearchQuery, setServiceSearchQuery] = useState('');
  const [serviceStatusFilter, setServiceStatusFilter] = useState<'all' | 'active' | 'none'>('all');
  const [serviceListCategoryFilter, setServiceListCategoryFilter] = useState<string>('all');

  const servicesForEditorCategory = useMemo(() => {
    const list =
      editorCategoryFilter === 'all'
        ? activeServices
        : activeServices.filter((s) => resolveServiceCategoryId(s, categories) === editorCategoryFilter);
    return [...list].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  }, [activeServices, editorCategoryFilter, categories]);

  const pickerFilteredServices = useMemo(() => {
    const q = multiPickerSearch.trim().toLowerCase();
    return servicesForEditorCategory.filter((s) => {
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || (s.category || '').toLowerCase().includes(q);
    });
  }, [servicesForEditorCategory, multiPickerSearch]);

  // Keep default single-service selector pointing at a valid service
  useEffect(() => {
    if (servicesForEditorCategory.length === 0) {
      setSingleSelectServiceId('');
      return;
    }
    const stillValid = servicesForEditorCategory.some((s) => s.id === singleSelectServiceId);
    if (!stillValid) {
      const firstSvc = servicesForEditorCategory[0];
      setSingleSelectServiceId(firstSvc.id);
      if (selectedServiceIds.length === 0) {
        setSelectedServiceIds([firstSvc.id]);
        setServiceDrafts((prev) => ({
          ...prev,
          [firstSvc.id]: prev[firstSvc.id] || createDraftFromService(firstSvc, settings),
        }));
      }
    }
  }, [servicesForEditorCategory, singleSelectServiceId, selectedServiceIds.length, settings]);

  const serviceListRows = useMemo(() => {
    return activeServices.map((service) => {
      const catId = resolveServiceCategoryId(service, categories);
      const catName = categories.find((c) => c.id === catId)?.name || service.category || 'General';
      const pricing = calculateSelectiveServicePricing(service, settings);
      const isActive = pricing.isOfferActive && pricing.discountAmount > 0;
      return {
        service,
        catId,
        catName,
        pricing,
        isActive,
      };
    });
  }, [activeServices, categories, settings]);

  const filteredServiceListRows = useMemo(() => {
    const q = serviceSearchQuery.trim().toLowerCase();
    return serviceListRows.filter((row) => {
      if (serviceListCategoryFilter !== 'all' && row.catId !== serviceListCategoryFilter) {
        return false;
      }
      if (serviceStatusFilter === 'active' && !row.isActive) return false;
      if (serviceStatusFilter === 'none' && row.isActive) return false;
      if (q) {
        return (
          row.service.name.toLowerCase().includes(q) ||
          row.catName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [serviceListRows, serviceSearchQuery, serviceStatusFilter, serviceListCategoryFilter]);

  const activeServiceDiscountCount = useMemo(
    () => serviceListRows.filter((r) => r.isActive).length,
    [serviceListRows]
  );

  const hasLegacyStorewideDiscount =
    (Number(settings.discountPercent) || 0) > 0 || (Number(settings.discountFlat) || 0) > 0;

  const ensureServiceSelectedWithDraft = (svc: ServiceItem, exclusive = false) => {
    setSingleSelectServiceId(svc.id);
    setServiceDrafts((prev) => ({
      ...prev,
      [svc.id]: createDraftFromService(svc, settings),
    }));
    setSelectedServiceIds((prev) => {
      if (exclusive) return [svc.id];
      return prev.includes(svc.id) ? prev : [...prev, svc.id];
    });
  };

  const handleToggleMultiSelectService = (svc: ServiceItem) => {
    setFeedback(null);
    setSelectedServiceIds((prev) => {
      if (prev.includes(svc.id)) {
        return prev.filter((id) => id !== svc.id);
      }
      setServiceDrafts((draftPrev) => ({
        ...draftPrev,
        [svc.id]: draftPrev[svc.id] || createDraftFromService(svc, settings),
      }));
      setSingleSelectServiceId(svc.id);
      return [...prev, svc.id];
    });
  };

  const handleSingleDropdownChange = (svcId: string) => {
    setSingleSelectServiceId(svcId);
    const svc = activeServices.find((s) => s.id === svcId);
    if (!svc) return;
    ensureServiceSelectedWithDraft(svc, selectedServiceIds.length <= 1);
  };

  const updateServiceDraft = (
    svcId: string,
    updater: (cur: ServiceDiscountDraft) => ServiceDiscountDraft
  ) => {
    const svc = activeServices.find((s) => s.id === svcId);
    setServiceDrafts((prev) => {
      const current =
        prev[svcId] || (svc ? createDraftFromService(svc, settings) : { enabled: true, mode: 'percentage', valueInput: '15' });
      return {
        ...prev,
        [svcId]: updater(current),
      };
    });
  };

  const handleApplyBatchToSelected = () => {
    if (selectedServiceIds.length === 0) return;
    const val = Math.max(0, Number(batchApplyValue) || 0);
    const clampedVal = batchApplyMode === 'percentage' ? Math.min(100, Math.round(val)) : Math.round(val);
    setServiceDrafts((prev) => {
      const next = { ...prev };
      for (const id of selectedServiceIds) {
        next[id] = {
          enabled: clampedVal > 0,
          mode: batchApplyMode,
          valueInput: String(clampedVal),
        };
      }
      return next;
    });
    setFeedback({
      type: 'success',
      message: `Applied ${batchApplyMode === 'percentage' ? `${clampedVal}%` : `₹${clampedVal}`} discount preview to ${selectedServiceIds.length} selected service(s). Click "Save Discount" to publish live.`,
    });
  };

  const selectedEditorServices = useMemo(
    () =>
      selectedServiceIds
        .map((id) => activeServices.find((s) => s.id === id))
        .filter((s): s is ServiceItem => Boolean(s)),
    [selectedServiceIds, activeServices]
  );

  const handleSaveSelectedDiscounts = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving || selectedEditorServices.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const patches = selectedEditorServices.map((svc) => {
        const draft = serviceDrafts[svc.id] || createDraftFromService(svc, settings);
        return buildSelectiveServiceDiscountPatch(svc, {
          enabled: draft.enabled,
          mode: draft.mode,
          value: Number(draft.valueInput) || 0,
        });
      });

      await batchUpdateServiceOffers(patches, categories);

      // Ensure legacy global storewide discount is cleared if it was accidentally active
      if (hasLegacyStorewideDiscount) {
        await updateSiteSettings({
          ...settings,
          discountPercent: 0,
          discountFlat: 0,
          discountLabel: '',
        });
      }

      setFeedback({
        type: 'success',
        message: `Saved selective discount settings for ${patches.length} service(s). Only selected services were updated; all other services kept their original prices.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(err, 'Failed to save selective service discounts.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSelectedDiscounts = async () => {
    if (saving || selectedEditorServices.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const patches = selectedEditorServices.map((svc) =>
        buildSelectiveServiceDiscountPatch(svc, {
          enabled: false,
          mode: 'percentage',
          value: 0,
        })
      );
      await batchUpdateServiceOffers(patches, categories);

      setServiceDrafts((prev) => {
        const next = { ...prev };
        for (const svc of selectedEditorServices) {
          next[svc.id] = { enabled: false, mode: 'percentage', valueInput: '0' };
        }
        return next;
      });

      setFeedback({
        type: 'success',
        message: `Removed discounts from ${patches.length} selected service(s). Original prices restored immediately.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(err, 'Failed to remove discounts.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleServiceRow = async (svc: ServiceItem) => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const currentPricing = calculateSelectiveServicePricing(svc, settings);
      const nextEnabled = !(currentPricing.isOfferActive && currentPricing.discountAmount > 0);
      const fallbackMode: 'percentage' | 'fixed' =
        svc.discountType === 'fixed' ? 'fixed' : 'percentage';
      const fallbackValue = nextEnabled
        ? Math.max(1, Number(svc.discountValue) || (fallbackMode === 'percentage' ? 15 : 25))
        : 0;

      const updated = buildSelectiveServiceDiscountPatch(svc, {
        enabled: nextEnabled,
        mode: fallbackMode,
        value: fallbackValue,
      });

      await batchUpdateServiceOffers([updated], categories);
      setServiceDrafts((prev) => ({
        ...prev,
        [svc.id]: createDraftFromService(updated, settings),
      }));

      setFeedback({
        type: 'success',
        message: nextEnabled
          ? `Discount enabled for "${svc.name}".`
          : `Discount disabled for "${svc.name}". Original price ₹${svc.price} restored.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(err, 'Failed to toggle service discount.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickRemoveServiceRow = async (svc: ServiceItem) => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = buildSelectiveServiceDiscountPatch(svc, {
        enabled: false,
        mode: 'percentage',
        value: 0,
      });
      await batchUpdateServiceOffers([updated], categories);
      setServiceDrafts((prev) => ({
        ...prev,
        [svc.id]: { enabled: false, mode: 'percentage', valueInput: '0' },
      }));
      setFeedback({
        type: 'success',
        message: `Removed discount from "${svc.name}". Original price ${formatPriceINR(svc.price)} restored.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(err, 'Failed to remove service discount.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearLegacyStorewide = async () => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateSiteSettings({
        ...settings,
        discountPercent: 0,
        discountFlat: 0,
        discountLabel: '',
      });
      setFeedback({
        type: 'success',
        message: 'Cleared global storewide discount setting. Only selective service discounts are active.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(err, 'Failed to clear storewide discount setting.'),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-12" data-testid="admin-discount-management-panel">
      {/* Header Banner */}
      <div className="gd-card rounded-3xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-[#4975B9]/30 shadow-[0_4px_20px_rgba(18,27,48,0.06)]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ACC0ED]/30 border border-[#4975B9]/30 text-[#121B30] text-[11px] font-extrabold uppercase tracking-wider">
            <Tag className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
            <span>Selective Discount Management</span>
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#121B30]">
            Discount Management
          </h2>
          <p className="text-xs sm:text-sm text-[#000000]/75 max-w-2xl">
            Select one or multiple services to assign individual discounts (% or ₹). Unselected services always keep their original price with zero automatic global discounts.
          </p>
        </div>
      </div>

      {/* Legacy storewide warning (if residual Firestore setting exists) */}
      {hasLegacyStorewideDiscount && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950 font-semibold">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Legacy storewide setting detected ({settings.discountPercent}% / ₹{settings.discountFlat}). Customer screens already ignore global storewide discounts, and you can clear this stored setting here.
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleClearLegacyStorewide()}
            className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-extrabold cursor-pointer shrink-0"
          >
            Clear Legacy Storewide
          </button>
        </div>
      )}

      {/* Feedback Alert */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold border flex items-center gap-2.5 shadow-xs ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="gd-card rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
                  Total Active Services
                </p>
                <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
                  {activeServices.length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#ACC0ED]/25 text-[#4975B9] flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
            </div>

            <div className="gd-card rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#16A34A]">
                  Selected Discount ON
                </p>
                <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
                  {activeServiceDiscountCount}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#16A34A] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
            </div>

            <div className="gd-card rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Original Price (No Discount)
                </p>
                <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
                  {Math.max(0, activeServices.length - activeServiceDiscountCount)}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
                <Tag className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* SELECTIVE MULTI-SERVICE DISCOUNT BUILDER */}
          <form
            onSubmit={handleSaveSelectedDiscounts}
            data-testid="selective-discount-builder"
            className="gd-card rounded-3xl p-5 sm:p-6 bg-white border border-[#4975B9]/35 shadow-[0_6px_24px_rgba(18,27,48,0.07)] space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#ACC0ED]/70 pb-4">
              <div>
                <h3 className="font-display font-extrabold text-lg sm:text-xl text-[#121B30] flex items-center gap-2">
                  <Percent className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                  <span>Selective Service Discount Settings</span>
                </h3>
                <p className="text-xs text-[#000000]/70 mt-0.5">
                  Choose a Main Category and select one or multiple services. Set custom Discount % or Discount ₹ independently for each selected service.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowMultiPicker((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-[#ACC0ED]/25 hover:bg-[#ACC0ED]/40 border border-[#4975B9]/30 text-xs font-extrabold text-[#121B30] cursor-pointer shrink-0"
              >
                {showMultiPicker ? 'Hide Multi-Service Checklist' : 'Select Multiple Services'}
              </button>
            </div>

            {/* Step 1 & 2: Category & Single Quick Service Picker */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="discount-select-category"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Select Main Category
                </label>
                <select
                  id="discount-select-category"
                  data-testid="discount-select-category"
                  value={editorCategoryFilter}
                  onChange={(e) => setEditorCategoryFilter(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-semibold text-[#121B30] focus:outline-none focus:border-[#4975B9]"
                >
                  <option value="all">All Categories ({activeServices.length} Services)</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="discount-select-service"
                  className="block text-xs font-extrabold text-[#121B30]"
                >
                  Select Service
                </label>
                <select
                  id="discount-select-service"
                  data-testid="discount-select-service"
                  value={singleSelectServiceId}
                  onChange={(e) => handleSingleDropdownChange(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-semibold text-[#121B30] focus:outline-none focus:border-[#4975B9]"
                >
                  {servicesForEditorCategory.length === 0 ? (
                    <option value="">No services in this category</option>
                  ) : (
                    servicesForEditorCategory.map((svc) => {
                      const p = calculateSelectiveServicePricing(svc, settings);
                      const tag = p.isOfferActive ? ` — ${p.discountPercentage}% OFF (₹${p.finalOfferPrice})` : '';
                      return (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} (MRP ₹{svc.price}{tag})
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
            </div>

            {/* Multiple Service Selection Checklist */}
            {showMultiPicker && (
              <div className="rounded-2xl bg-[#F4F7FD] border border-[#ACC0ED] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#121B30]">
                      Multiple Service Selection ({selectedServiceIds.length} selected)
                    </p>
                    <p className="text-[11px] text-[#000000]/65">
                      Check multiple services across any category to set different discounts at the same time (e.g., Reel 20%, Logo 10%, Shorts 15%). Unchecked services remain unchanged.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const visibleIds = pickerFilteredServices.map((s) => s.id);
                        setServiceDrafts((prev) => {
                          const next = { ...prev };
                          for (const svc of pickerFilteredServices) {
                            if (!next[svc.id]) next[svc.id] = createDraftFromService(svc, settings);
                          }
                          return next;
                        });
                        setSelectedServiceIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#4975B9]/40 text-[11px] font-bold text-[#121B30] hover:bg-[#4975B9] hover:text-white cursor-pointer"
                    >
                      Select Visible ({pickerFilteredServices.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedServiceIds([])}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      Clear Selection
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[#4975B9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={multiPickerSearch}
                    onChange={(e) => setMultiPickerSearch(e.target.value)}
                    placeholder="Filter services to check/uncheck..."
                    aria-label="Filter services to check"
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#121B30] focus:outline-none focus:border-[#4975B9]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                  {pickerFilteredServices.map((svc) => {
                    const checked = selectedServiceIds.includes(svc.id);
                    const p = calculateSelectiveServicePricing(svc, settings);
                    return (
                      <label
                        key={svc.id}
                        data-testid={`multi-service-check-${svc.id}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#4975B9]/12 border-[#4975B9] text-[#121B30] font-bold'
                            : 'bg-white border-[#ACC0ED]/70 text-[#121B30]/85 hover:border-[#4975B9]/50'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleMultiSelectService(svc)}
                            className="w-4 h-4 accent-[#4975B9] rounded shrink-0"
                          />
                          <span className="truncate">{svc.name}</span>
                        </span>
                        <span className="font-mono-tabular text-[11px] font-bold shrink-0 text-[#4975B9]">
                          ₹{svc.price}
                          {p.isOfferActive ? ` (-${p.discountPercentage}%)` : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Batch Helper when 2+ services selected */}
            {selectedEditorServices.length >= 2 && (
              <div className="rounded-2xl bg-[#ACC0ED]/20 border border-[#4975B9]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-extrabold text-[#121B30]">
                  Quick Fill All {selectedEditorServices.length} Selected Services:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={batchApplyMode}
                    onChange={(e) => setBatchApplyMode(e.target.value === 'fixed' ? 'fixed' : 'percentage')}
                    aria-label="Batch discount type"
                    className="h-9 px-2.5 rounded-xl bg-white border border-[#ACC0ED] text-xs font-bold text-[#121B30]"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Amount (₹)</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={batchApplyMode === 'percentage' ? 100 : 100000}
                    value={batchApplyValue}
                    onChange={(e) => setBatchApplyValue(e.target.value)}
                    aria-label="Batch discount value"
                    className="w-24 h-9 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-mono-tabular font-bold text-[#121B30]"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBatchToSelected}
                    className="h-9 px-3.5 rounded-xl bg-[#121B30] hover:bg-[#4975B9] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    Apply to Selected
                  </button>
                </div>
              </div>
            )}

            {/* Per-Service Selected Controls Cards */}
            {selectedEditorServices.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#ACC0ED] p-6 text-center space-y-1.5">
                <p className="font-display font-bold text-sm text-[#121B30]">
                  No services selected yet
                </p>
                <p className="text-xs text-[#000000]/65">
                  Select a service from the dropdown above or check one or more services in the checklist.
                </p>
              </div>
            ) : (
              <div className="space-y-3" data-testid="selected-services-editor-list">
                {selectedEditorServices.map((svc) => {
                  const catId = resolveServiceCategoryId(svc, categories);
                  const catName = categories.find((c) => c.id === catId)?.name || svc.category || 'General';
                  const draft = serviceDrafts[svc.id] || createDraftFromService(svc, settings);
                  const preview = computeSelectiveDiscountPreview({
                    originalPrice: svc.price,
                    mode: draft.mode,
                    rawValue: Number(draft.valueInput) || 0,
                    enabled: draft.enabled,
                  });

                  const percentFieldValue =
                    draft.mode === 'percentage' ? draft.valueInput : String(preview.discountPercent);
                  const amountFieldValue =
                    draft.mode === 'fixed' ? draft.valueInput : String(preview.discountAmount);

                  return (
                    <div
                      key={svc.id}
                      data-testid={`selective-editor-row-${svc.id}`}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                        draft.enabled && preview.isActive
                          ? 'bg-emerald-50/40 border-emerald-300'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#ACC0ED]/35 text-[#4975B9] text-[10px] font-extrabold uppercase">
                            {catName}
                          </span>
                          <h4 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                            {svc.name}
                          </h4>
                          {preview.isActive ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold">
                              {draft.mode === 'fixed'
                                ? `-₹${preview.discountAmount} (${preview.discountPercent}% OFF)`
                                : `-${preview.discountPercent}% OFF`}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                              No Discount (Original Price)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Enable / Disable Discount Toggle */}
                          <button
                            type="button"
                            data-testid={`editor-toggle-discount-${svc.id}`}
                            onClick={() =>
                              updateServiceDraft(svc.id, (cur) => ({
                                ...cur,
                                enabled: !cur.enabled,
                                valueInput: !cur.enabled && (Number(cur.valueInput) || 0) <= 0 ? '15' : cur.valueInput,
                              }))
                            }
                            className={`h-8 px-3 rounded-xl text-xs font-extrabold cursor-pointer border transition-colors ${
                              draft.enabled
                                ? 'bg-[#16A34A] text-white border-[#16A34A]'
                                : 'bg-white text-slate-600 border-slate-300'
                            }`}
                          >
                            {draft.enabled ? 'Discount ON' : 'Discount OFF'}
                          </button>

                          {selectedEditorServices.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove ${svc.name} from selection`}
                              onClick={() =>
                                setSelectedServiceIds((prev) => prev.filter((id) => id !== svc.id))
                              }
                              className="w-8 h-8 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 4 synchronized fields: Original Price | Discount % | Discount ₹ | Final Discount Price */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-[#121B30]/75">
                            Original Price
                          </label>
                          <div className="h-10 px-3 rounded-xl bg-white border border-slate-200 text-sm font-mono-tabular font-bold text-slate-700 flex items-center">
                            {formatPriceINR(preview.originalPrice)}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`pct-${svc.id}`}
                            className="block text-[11px] font-bold text-[#121B30]/75"
                          >
                            Discount Percentage (%)
                          </label>
                          <input
                            id={`pct-${svc.id}`}
                            data-testid={`editor-percent-input-${svc.id}`}
                            type="number"
                            min={0}
                            max={100}
                            disabled={!draft.enabled}
                            value={draft.enabled ? percentFieldValue : '0'}
                            onChange={(e) =>
                              updateServiceDraft(svc.id, (cur) => ({
                                ...cur,
                                mode: 'percentage',
                                valueInput: e.target.value,
                              }))
                            }
                            placeholder="e.g. 20"
                            className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular font-extrabold text-rose-600 focus:outline-none focus:border-[#4975B9] disabled:opacity-50"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`amt-${svc.id}`}
                            className="block text-[11px] font-bold text-[#121B30]/75"
                          >
                            Discount Amount (₹)
                          </label>
                          <input
                            id={`amt-${svc.id}`}
                            data-testid={`editor-amount-input-${svc.id}`}
                            type="number"
                            min={0}
                            max={Math.max(0, svc.price)}
                            disabled={!draft.enabled}
                            value={draft.enabled ? amountFieldValue : '0'}
                            onChange={(e) =>
                              updateServiceDraft(svc.id, (cur) => ({
                                ...cur,
                                mode: 'fixed',
                                valueInput: e.target.value,
                              }))
                            }
                            placeholder="e.g. 50"
                            className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular font-extrabold text-rose-600 focus:outline-none focus:border-[#4975B9] disabled:opacity-50"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-bold text-[#121B30]/75">
                            Final Discount Price
                          </label>
                          <div
                            data-testid={`editor-final-price-${svc.id}`}
                            className="h-10 px-3 rounded-xl bg-[#EEF2FF] border border-[#4975B9]/40 text-sm font-mono-tabular font-extrabold text-[#5568FE] flex items-center justify-between"
                          >
                            <span>{formatPriceINR(preview.finalPrice)}</span>
                            {preview.isActive && (
                              <Check className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Save Discount & Remove Discount Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ACC0ED]/70">
              <p className="text-xs text-[#000000]/65">
                Changes save to Firestore and update customer Select Service, Quantity &amp; Order screens immediately.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  data-testid="remove-selected-discounts-btn"
                  disabled={saving || selectedEditorServices.length === 0}
                  onClick={() => void handleRemoveSelectedDiscounts()}
                  className="h-11 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Remove Discount</span>
                </button>
                <button
                  type="submit"
                  data-testid="save-selected-discounts-btn"
                  disabled={saving || selectedEditorServices.length === 0}
                  className="gd-glow-btn-royal h-11 px-6 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-md"
                >
                  {saving ? (
                    <BouncingDots size="xs" variant="white" label="Saving..." />
                  ) : (
                    <>
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>
                        Save Discount{selectedEditorServices.length > 1 ? ` (${selectedEditorServices.length})` : ''}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* Search & Filter All Services Selective Discount Status */}
          <div className="gd-card rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={serviceSearchQuery}
                onChange={(e) => setServiceSearchQuery(e.target.value)}
                placeholder="Search service name or category..."
                aria-label="Search services"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs sm:text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={serviceListCategoryFilter}
                onChange={(e) => setServiceListCategoryFilter(e.target.value)}
                aria-label="Filter service list by category"
                className="h-11 px-3 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-xs font-bold text-[#121B30] focus:outline-none focus:border-[#4975B9]"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <div className="inline-flex p-1 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED]">
                <button
                  type="button"
                  onClick={() => setServiceStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    serviceStatusFilter === 'all'
                      ? 'bg-[#4975B9] text-white shadow-xs'
                      : 'text-[#121B30] hover:bg-white/60'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => setServiceStatusFilter('active')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    serviceStatusFilter === 'active'
                      ? 'bg-[#16A34A] text-white shadow-xs'
                      : 'text-[#121B30] hover:bg-white/60'
                  }`}
                >
                  Discount ON
                </button>
                <button
                  type="button"
                  onClick={() => setServiceStatusFilter('none')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    serviceStatusFilter === 'none'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'text-[#121B30] hover:bg-white/60'
                  }`}
                >
                  No Discount
                </button>
              </div>
            </div>
          </div>

          {/* Services Selective Discount List */}
          <div className="gd-card rounded-3xl overflow-hidden shadow-sm">
            <div className="px-5 py-4 bg-[#ACC0ED]/20 border-b border-[#ACC0ED] flex items-center justify-between">
              <h3 className="font-display font-extrabold text-base text-[#121B30]">
                All Services &amp; Active Discounts ({filteredServiceListRows.length})
              </h3>
              <span className="text-xs font-semibold text-[#4975B9]">
                Synced Real-Time with Firestore
              </span>
            </div>

            {filteredServiceListRows.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Tag className="w-9 h-9 text-[#4975B9] mx-auto opacity-75" aria-hidden="true" />
                <p className="font-display font-bold text-base text-[#121B30]">
                  No services match your filter
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#ACC0ED]/60">
                {filteredServiceListRows.map(({ service, catName, pricing, isActive }) => {
                  const isCheckedForBatch = selectedServiceIds.includes(service.id);
                  return (
                    <div
                      key={service.id}
                      data-testid={`service-discount-row-${service.id}`}
                      className={`p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                        isActive ? 'bg-emerald-50/35' : 'bg-white hover:bg-[#F4F7FD]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isCheckedForBatch}
                          onChange={() => handleToggleMultiSelectService(service)}
                          aria-label={`Select ${service.name} for discount editing`}
                          className="w-4 h-4 mt-1 accent-[#4975B9] rounded shrink-0 cursor-pointer"
                        />
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#ACC0ED]/30 border border-[#4975B9]/30 text-[#4975B9] text-[10px] font-extrabold uppercase">
                              {catName}
                            </span>
                            {isActive ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold shadow-2xs">
                                {service.discountType === 'fixed'
                                  ? `-₹${pricing.discountAmount} (${pricing.discountPercentage}% OFF)`
                                  : `-${pricing.discountPercentage}% OFF`}
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                                No Discount
                              </span>
                            )}
                          </div>
                          <h4 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
                            {service.name}
                          </h4>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="text-left md:text-right">
                          <p className="text-[11px] text-[#000000]/60 font-medium">Customer Price</p>
                          <div className="flex items-center gap-2">
                            {isActive && (
                              <span className="text-xs text-slate-500 line-through font-mono-tabular">
                                {formatPriceINR(pricing.originalPrice)}
                              </span>
                            )}
                            <strong className="text-sm sm:text-base font-extrabold font-mono-tabular text-[#5568FE]">
                              {formatPriceINR(pricing.finalOfferPrice)}
                            </strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleQuickToggleServiceRow(service)}
                            className={`h-9 px-3.5 rounded-xl text-xs font-extrabold cursor-pointer transition-colors border ${
                              isActive
                                ? 'bg-[#16A34A] text-white border-[#16A34A] shadow-xs'
                                : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                            }`}
                          >
                            {isActive ? 'Discount ON' : 'Discount OFF'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              ensureServiceSelectedWithDraft(service, false);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="h-9 px-3 rounded-xl bg-white hover:bg-[#ACC0ED]/20 border border-[#4975B9]/40 text-[#121B30] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            disabled={!isActive || saving}
                            onClick={() => void handleQuickRemoveServiceRow(service)}
                            className="h-9 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
    </div>
  );
};
