import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  ImagePlus,
  Percent,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deletePromoOffer,
  updateSiteSettings,
  upsertPromoOffer,
} from '../../services/firebaseService';
import type { OfferStatus, PhotoLockMap, PromotionalOffer, SiteSettings } from '../../types/design';
import { getTodayIST } from '../../utils/discountOfferUtils';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';
import {
  formatPhotoLockedWarning,
  isPhotoLocked,
  normalizeLockedPhotosMap,
  offerBannerLockKey,
} from '../../utils/photoLockUtils';
import {
  deleteAdminWebsitePhoto,
  uploadAdminWebsitePhoto,
  validateImageFileForUpload,
} from '../../utils/mediaUpload';
import {
  formatPromoDiscountBadge,
  getPromoOfferScheduleStatus,
  sanitizePromoCode,
  shouldDeleteOfferBannerUrl,
  sortPromoOffersNewestFirst,
  validatePromoOfferDraft,
} from '../../utils/promoOfferUtils';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';
import { AdminDeleteConfirmModal } from './AdminDeleteConfirmModal';
import {
  LOCKED_CARD_CLASS,
  PhotoLockBadge,
  PhotoLockToggleButton,
} from './PhotoLockControls';

interface AdminOfferManagementPanelProps {
  offers: PromotionalOffer[];
  settings?: SiteSettings;
  onLockedPhotosUpdated?: (nextLocks: PhotoLockMap) => void;
}

interface OfferDraft {
  id?: string;
  title: string;
  description: string;
  discountPercent: string;
  discountAmount: string;
  bannerUrl: string;
  promoCode: string;
  startDate: string;
  expiryDate: string;
  enabled: boolean;
  createdAt?: unknown;
}

function createEmptyOfferDraft(): OfferDraft {
  return {
    title: '',
    description: '',
    discountPercent: '',
    discountAmount: '',
    bannerUrl: '',
    promoCode: '',
    startDate: getTodayIST(),
    expiryDate: '',
    enabled: true,
  };
}

const STATUS_BADGE_CONFIG: Record<
  OfferStatus,
  { label: string; className: string }
> = {
  active: {
    label: 'Active Live',
    className: 'bg-[#41D181]/25 border-[#2EBB6C] text-[#000000]',
  },
  scheduled: {
    label: 'Scheduled',
    className: 'bg-sky-50 border-sky-300 text-sky-900',
  },
  expired: {
    label: 'Expired',
    className: 'bg-amber-50 border-amber-300 text-amber-900',
  },
  inactive: {
    label: 'Inactive',
    className: 'bg-slate-100 border-slate-300 text-slate-700',
  },
};

export const AdminOfferManagementPanel: React.FC<AdminOfferManagementPanelProps> = ({
  offers,
  settings,
  onLockedPhotosUpdated,
}) => {
  const formRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [localLockedPhotos, setLocalLockedPhotos] = useState<PhotoLockMap>(() =>
    normalizeLockedPhotosMap(settings?.lockedPhotos)
  );

  useEffect(() => {
    setLocalLockedPhotos(normalizeLockedPhotosMap(settings?.lockedPhotos));
  }, [settings?.lockedPhotos]);

  const lockedPhotos = localLockedPhotos;

  const sortedOffers = useMemo(() => sortPromoOffersNewestFirst(offers), [offers]);
  const todayStr = getTodayIST();

  const statusCounts = useMemo(() => {
    let active = 0;
    let scheduled = 0;
    let expired = 0;
    let inactive = 0;
    for (const item of sortedOffers) {
      const st = getPromoOfferScheduleStatus(item, todayStr);
      if (st === 'active') active += 1;
      else if (st === 'scheduled') scheduled += 1;
      else if (st === 'expired') expired += 1;
      else inactive += 1;
    }
    return { active, scheduled, expired, inactive };
  }, [sortedOffers, todayStr]);

  const [draft, setDraft] = useState<OfferDraft>(() => createEmptyOfferDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [togglingHeaderOffer, setTogglingHeaderOffer] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [deleteTarget, setDeleteTarget] = useState<PromotionalOffer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const headerOfferButtonEnabled = settings?.headerOfferButtonEnabled !== false;

  const handleToggleHeaderOfferButton = async () => {
    if (!settings || togglingHeaderOffer) return;
    setTogglingHeaderOffer(true);
    setFeedback(null);
    const nextEnabled = !headerOfferButtonEnabled;
    try {
      await updateSiteSettings({
        ...settings,
        headerOfferButtonEnabled: nextEnabled,
      });
      setFeedback({
        type: 'success',
        message: nextEnabled
          ? 'Website Header "Offer" button is now VISIBLE to all customers.'
          : 'Website Header "Offer" button is now HIDDEN on the customer website.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(error, 'Could not update header Offer button setting.'),
      });
    } finally {
      setTogglingHeaderOffer(false);
    }
  };

  const handleStartAddNew = () => {
    setEditingId(null);
    setDraft(createEmptyOfferDraft());
    setFeedback(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleStartEdit = (offer: PromotionalOffer) => {
    setEditingId(offer.id);
    setDraft({
      id: offer.id,
      title: offer.title,
      description: offer.description || '',
      discountPercent:
        offer.discountPercent && offer.discountPercent > 0 ? String(offer.discountPercent) : '',
      discountAmount:
        offer.discountAmount && offer.discountAmount > 0 ? String(offer.discountAmount) : '',
      bannerUrl: offer.bannerUrl || '',
      promoCode: offer.promoCode || '',
      startDate: offer.startDate || '',
      expiryDate: offer.expiryDate || '',
      enabled: offer.enabled !== false,
      createdAt: offer.createdAt,
    });
    setFeedback(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const editingBannerLockKey = editingId ? offerBannerLockKey(editingId) : '';
  const isEditingBannerLocked = Boolean(
    editingBannerLockKey && isPhotoLocked(lockedPhotos, editingBannerLockKey)
  );

  const handleBannerFileChange = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (isEditingBannerLocked) {
      setFeedback({
        type: 'error',
        message: formatPhotoLockedWarning('Offer banner'),
      });
      return;
    }
    const err = validateImageFileForUpload(file);
    if (err) {
      setFeedback({ type: 'error', message: err });
      return;
    }

    setUploadingBanner(true);
    setUploadProgress(5);
    setFeedback(null);
    try {
      const previousUrl = draft.bannerUrl;
      const res = await uploadAdminWebsitePhoto({
        file,
        folder: 'offers',
        onProgress: (pct) => setUploadProgress(pct),
      });
      setDraft((prev) => ({ ...prev, bannerUrl: res.url }));
      setFeedback({
        type: 'success',
        message: 'Offer banner uploaded successfully. Save the offer to publish it live.',
      });
      if (
        previousUrl &&
        previousUrl !== res.url &&
        shouldDeleteOfferBannerUrl(
          previousUrl,
          sortedOffers.map((o) => o.bannerUrl).filter((u): u is string => Boolean(u))
        )
      ) {
        await deleteAdminWebsitePhoto(previousUrl).catch(() => undefined);
      }
    } catch (error) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(error, 'Failed to upload offer banner image.'),
      });
    } finally {
      setUploadingBanner(false);
      setUploadProgress(0);
    }
  };

  const handleRemoveBannerUrl = async () => {
    if (isEditingBannerLocked) {
      setFeedback({
        type: 'error',
        message: formatPhotoLockedWarning('Offer banner'),
      });
      return;
    }
    const prevUrl = draft.bannerUrl;
    setDraft((prev) => ({ ...prev, bannerUrl: '' }));
    if (
      prevUrl &&
      shouldDeleteOfferBannerUrl(
        prevUrl,
        sortedOffers
          .filter((o) => o.id !== editingId)
          .map((o) => o.bannerUrl)
          .filter((u): u is string => Boolean(u))
      )
    ) {
      await deleteAdminWebsitePhoto(prevUrl).catch(() => undefined);
    }
  };

  const handleSaveOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploadingBanner) return;

    const validation = validatePromoOfferDraft({
      title: draft.title,
      description: draft.description,
      discountPercent: draft.discountPercent,
      discountAmount: draft.discountAmount,
      bannerUrl: draft.bannerUrl,
      promoCode: draft.promoCode,
      startDate: draft.startDate,
      expiryDate: draft.expiryDate,
      enabled: draft.enabled,
    });

    if (!validation.valid) {
      setFeedback({
        type: 'error',
        message: validation.error || 'Please verify all offer fields.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const pct = draft.discountPercent.trim() === '' ? 0 : Math.round(Number(draft.discountPercent));
      const amt = draft.discountAmount.trim() === '' ? 0 : Math.round(Number(draft.discountAmount));

      await upsertPromoOffer({
        id: editingId || undefined,
        title: draft.title.trim(),
        description: draft.description.trim(),
        discountPercent: pct,
        discountAmount: amt,
        bannerUrl: draft.bannerUrl.trim(),
        promoCode: sanitizePromoCode(draft.promoCode),
        startDate: draft.startDate.trim(),
        expiryDate: draft.expiryDate.trim(),
        enabled: draft.enabled,
        createdAt: editingId ? draft.createdAt : undefined,
      });

      setFeedback({
        type: 'success',
        message: editingId
          ? `Offer "${draft.title.trim()}" updated and synced live!`
          : `New offer "${draft.title.trim()}" added and synced live! Older offers stay intact.`,
      });
      setEditingId(null);
      setDraft(createEmptyOfferDraft());
    } catch (error) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(error, 'Could not save promotional offer.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (offer: PromotionalOffer) => {
    setTogglingId(offer.id);
    setFeedback(null);
    try {
      const nextEnabled = offer.enabled === false;
      await upsertPromoOffer({
        ...offer,
        enabled: nextEnabled,
      });
      setFeedback({
        type: 'success',
        message: `"${offer.title}" is now ${nextEnabled ? 'Active' : 'Inactive'}.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(error, 'Failed to toggle offer status.'),
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    if (
      deleteTarget.bannerUrl &&
      isPhotoLocked(lockedPhotos, offerBannerLockKey(deleteTarget.id))
    ) {
      setDeleteTarget(null);
      setFeedback({
        type: 'error',
        message: formatPhotoLockedWarning(`"${deleteTarget.title}" banner`),
      });
      return;
    }
    setDeleting(true);
    setFeedback(null);
    try {
      const removedBanner = deleteTarget.bannerUrl;
      await deletePromoOffer(deleteTarget.id);
      if (
        removedBanner &&
        shouldDeleteOfferBannerUrl(
          removedBanner,
          sortedOffers
            .filter((o) => o.id !== deleteTarget.id)
            .map((o) => o.bannerUrl)
            .filter((u): u is string => Boolean(u))
        )
      ) {
        await deleteAdminWebsitePhoto(removedBanner).catch(() => undefined);
      }
      if (editingId === deleteTarget.id) {
        setEditingId(null);
        setDraft(createEmptyOfferDraft());
      }
      setFeedback({
        type: 'success',
        message: `Offer "${deleteTarget.title}" deleted permanently.`,
      });
      setDeleteTarget(null);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: formatFirestoreUiError(error, 'Could not delete offer.'),
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8" data-testid="admin-offer-management-panel">
      {/* Section Header */}
      <div className="gd-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#4975B9] text-xs font-bold uppercase tracking-wider">
            <Gift className="w-4 h-4" aria-hidden="true" />
            <span>Dynamic Offer Management</span>
          </div>
          <h3 className="font-display font-extrabold text-xl text-[#000000]">
            Promo &amp; Offers Manager ({sortedOffers.length})
          </h3>
          <p className="text-xs sm:text-sm text-[#000000]/75">
            Create unlimited promotional offers, upload offer banners, set promo codes and start/expiry dates, and toggle active status live. Expired or inactive offers are automatically hidden on the customer screen.
          </p>
        </div>

        <button
          type="button"
          data-testid="offer-add-new-btn"
          onClick={handleStartAddNew}
          className="gd-glow-btn-royal h-11 px-4 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add New Offer</span>
        </button>
      </div>

      {/* Header Offer Button Dynamic Toggle */}
      {settings && (
        <div className="gd-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#4975B9]/30">
          <div className="space-y-0.5 min-w-0">
            <h4 className="font-display font-extrabold text-sm sm:text-base text-[#121B30] flex items-center gap-2">
              {headerOfferButtonEnabled ? (
                <Eye className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
              ) : (
                <EyeOff className="w-4 h-4 text-slate-500" aria-hidden="true" />
              )}
              <span>Website Header &ldquo;Offer&rdquo; Button</span>
            </h4>
            <p className="text-xs text-[#000000]/75">
              Turn ON or OFF the top-right Offer button shown in the Dark Navy header across the website.
            </p>
          </div>

          <button
            type="button"
            data-testid="admin-header-offer-toggle"
            disabled={togglingHeaderOffer}
            onClick={() => void handleToggleHeaderOfferButton()}
            className={`h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-all border ${
              headerOfferButtonEnabled
                ? 'bg-[#25D366] hover:bg-[#1ebe5b] text-white border-[#1ebe5b] shadow-sm'
                : 'bg-slate-200 hover:bg-slate-300 text-[#121B30] border-slate-300'
            }`}
          >
            {togglingHeaderOffer ? (
              <BouncingDots size="xs" variant={headerOfferButtonEnabled ? 'white' : 'blue'} />
            ) : headerOfferButtonEnabled ? (
              <>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Header Offer Button: ON</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4" aria-hidden="true" />
                <span>Header Offer Button: OFF</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Live Status Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="gd-card rounded-2xl p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#4975B9]">
            Live Active
          </p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
            {statusCounts.active}
          </p>
        </div>
        <div className="gd-card rounded-2xl p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700">
            Scheduled
          </p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
            {statusCounts.scheduled}
          </p>
        </div>
        <div className="gd-card rounded-2xl p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Expired
          </p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
            {statusCounts.expired}
          </p>
        </div>
        <div className="gd-card rounded-2xl p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Inactive
          </p>
          <p className="font-mono-tabular text-2xl font-extrabold text-[#121B30] mt-1">
            {statusCounts.inactive}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid="offer-management-feedback"
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-semibold border flex items-center gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-[#41D181]/20 border-[#41D181] text-[#000000]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Add / Edit Offer Form */}
      <div ref={formRef} className="gd-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ACC0ED] pb-3">
          <h4 className="font-display font-extrabold text-base sm:text-lg text-[#121B30] flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
            <span>{editingId ? 'Edit Promotional Offer' : 'Add New Offer'}</span>
          </h4>
          {editingId && (
            <button
              type="button"
              onClick={handleStartAddNew}
              className="px-3 py-1.5 rounded-xl bg-[#ACC0ED]/30 border border-[#4975B9]/30 text-xs font-bold text-[#121B30] hover:bg-[#4975B9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cancel Edit</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSaveOffer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 2. Offer Title */}
            <div className="space-y-1.5">
              <label
                htmlFor="offer-title-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Offer Title <span className="text-rose-600">*</span>
              </label>
              <input
                id="offer-title-input"
                data-testid="offer-title-input"
                type="text"
                required
                maxLength={150}
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Navratri Mega Creator Deal"
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
              />
            </div>

            {/* 7. Promo Code */}
            <div className="space-y-1.5">
              <label
                htmlFor="offer-promo-code-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Promo Code
              </label>
              <input
                id="offer-promo-code-input"
                data-testid="offer-promo-code-input"
                type="text"
                maxLength={40}
                value={draft.promoCode}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, promoCode: e.target.value.toUpperCase() }))
                }
                placeholder="e.g. GURUDEV20 (Optional)"
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-mono-tabular uppercase font-bold text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
              />
            </div>
          </div>

          {/* 3. Offer Description */}
          <div className="space-y-1.5">
            <label
              htmlFor="offer-description-input"
              className="block text-xs font-bold text-[#121B30]"
            >
              Offer Description
            </label>
            <textarea
              id="offer-description-input"
              data-testid="offer-description-input"
              rows={3}
              maxLength={1200}
              value={draft.description}
              onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
              placeholder="Explain the discount benefits, eligible services, or special offer terms..."
              className="w-full p-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20"
            />
          </div>

          {/* 4. Discount Percentage & 5. Discount Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="offer-discount-percent-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Discount Percentage (0–100%)
              </label>
              <div className="relative">
                <input
                  id="offer-discount-percent-input"
                  data-testid="offer-discount-percent-input"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={draft.discountPercent}
                  onChange={(e) => setDraft((p) => ({ ...p, discountPercent: e.target.value }))}
                  placeholder="0"
                  className="w-full h-11 pl-3.5 pr-9 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-mono-tabular font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
                <Percent
                  className="w-4 h-4 text-[#4975B9] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="offer-discount-amount-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Discount Amount (₹)
              </label>
              <input
                id="offer-discount-amount-input"
                data-testid="offer-discount-amount-input"
                type="number"
                min={0}
                step={1}
                value={draft.discountAmount}
                onChange={(e) => setDraft((p) => ({ ...p, discountAmount: e.target.value }))}
                placeholder="0"
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-mono-tabular font-bold text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>

            {/* 8. Offer Start Date */}
            <div className="space-y-1.5">
              <label
                htmlFor="offer-start-date-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Offer Start Date
              </label>
              <input
                id="offer-start-date-input"
                data-testid="offer-start-date-input"
                type="date"
                value={draft.startDate}
                onChange={(e) => setDraft((p) => ({ ...p, startDate: e.target.value }))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>

            {/* 9. Offer Expiry Date */}
            <div className="space-y-1.5">
              <label
                htmlFor="offer-expiry-date-input"
                className="block text-xs font-bold text-[#121B30]"
              >
                Offer Expiry Date
              </label>
              <input
                id="offer-expiry-date-input"
                data-testid="offer-expiry-date-input"
                type="date"
                value={draft.expiryDate}
                onChange={(e) => setDraft((p) => ({ ...p, expiryDate: e.target.value }))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#ACC0ED]/15 border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] focus:outline-none focus:border-[#4975B9]"
              />
            </div>
          </div>

          {/* 6. Offer Banner Upload */}
          <div
            className={`rounded-2xl border p-4 space-y-3 transition-colors ${
              isEditingBannerLocked
                ? LOCKED_CARD_CLASS
                : 'bg-[#ACC0ED]/15 border-[#ACC0ED]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#121B30] flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                  <span>Offer Banner Upload (Optional)</span>
                </span>
                {editingId && draft.bannerUrl && (
                  <PhotoLockBadge locked={isEditingBannerLocked} />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {editingId && draft.bannerUrl && (
                  <PhotoLockToggleButton
                    lockKey={editingBannerLockKey}
                    url={draft.bannerUrl}
                    locked={isEditingBannerLocked}
                    label="Offer banner"
                    compact
                    onError={(text) => setFeedback({ type: 'error', message: text })}
                    onChanged={(nextLocks, isNowLocked) => {
                      const normalized = normalizeLockedPhotosMap(nextLocks);
                      setLocalLockedPhotos(normalized);
                      onLockedPhotosUpdated?.(normalized);
                      setFeedback({
                        type: 'success',
                        message: isNowLocked
                          ? 'Offer banner locked permanently.'
                          : 'Offer banner unlocked.',
                      });
                    }}
                  />
                )}
                {draft.bannerUrl && (
                  <button
                    type="button"
                    disabled={isEditingBannerLocked}
                    title={
                      isEditingBannerLocked
                        ? 'Unlock banner before removing'
                        : undefined
                    }
                    onClick={() => void handleRemoveBannerUrl()}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove Banner</span>
                  </button>
                )}
              </div>
            </div>

            {draft.bannerUrl && (
              <div className="relative aspect-[16/7] max-w-md rounded-xl overflow-hidden bg-slate-900 border border-[#ACC0ED]">
                <SafeImage
                  src={draft.bannerUrl}
                  alt="Offer banner preview"
                  className="w-full h-full object-cover"
                  fallbackLabel={draft.title || 'Offer Banner'}
                />
                {isEditingBannerLocked && (
                  <div className="absolute top-2 right-2">
                    <PhotoLockBadge locked />
                  </div>
                )}
              </div>
            )}

            {uploadingBanner && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-[#121B30]">
                  <BouncingDots size="xs" variant="brand" label={`Uploading banner ${uploadProgress}%`} />
                  <span className="font-mono-tabular font-extrabold text-[#4975B9]">
                    {uploadProgress}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white overflow-hidden border border-[#ACC0ED]">
                  <div
                    className="h-full bg-[#4975B9] transition-all duration-150"
                    style={{ width: `${Math.max(5, uploadProgress)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                disabled={uploadingBanner || isEditingBannerLocked}
                onChange={(e) => {
                  void handleBannerFileChange(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
              <button
                type="button"
                data-testid="offer-upload-banner-btn"
                disabled={uploadingBanner || isEditingBannerLocked}
                title={
                  isEditingBannerLocked
                    ? 'Unlock banner before replacing'
                    : undefined
                }
                onClick={() => fileInputRef.current?.click()}
                className="gd-glow-btn-blue h-10 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {draft.bannerUrl ? (
                  <>
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>Replace Banner Image</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" aria-hidden="true" />
                    <span>Upload Offer Banner</span>
                  </>
                )}
              </button>

              <input
                type="url"
                disabled={isEditingBannerLocked}
                value={draft.bannerUrl}
                onChange={(e) => setDraft((p) => ({ ...p, bannerUrl: e.target.value }))}
                placeholder="Or paste offer banner image URL (https://...)"
                aria-label="Offer banner URL"
                className="flex-1 h-10 px-3.5 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9] disabled:opacity-60 disabled:bg-amber-50/50"
              />
            </div>
          </div>

          {/* 10. Active / Inactive + Save */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#ACC0ED]">
            <label className="inline-flex items-center gap-2.5 text-sm font-bold text-[#121B30] cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="offer-enabled-checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                className="w-4 h-4 rounded accent-[#4975B9]"
              />
              <span>Offer Active (Visible to customers within dates)</span>
            </label>

            <button
              type="submit"
              data-testid="offer-save-btn"
              disabled={saving || uploadingBanner}
              className="gd-glow-btn-royal h-11 px-6 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <BouncingDots size="xs" variant="white" label="Saving Offer..." />
              ) : (
                <>
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{editingId ? 'Save Offer Changes' : 'Publish Offer Live'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Existing Offers List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-display font-extrabold text-base text-[#121B30]">
            All Promotional Offers ({sortedOffers.length})
          </h4>
          <span className="text-xs font-semibold text-[#4975B9]">
            Synced real-time via Firestore
          </span>
        </div>

        {sortedOffers.length === 0 ? (
          <div className="gd-card rounded-2xl p-8 text-center space-y-2">
            <Gift className="w-9 h-9 text-[#4975B9] mx-auto" aria-hidden="true" />
            <p className="font-display font-bold text-base text-[#121B30]">
              No Promotional Offers Created Yet
            </p>
            <p className="text-xs text-[#000000]/70 max-w-md mx-auto">
              Use the Add New Offer form above to publish festival deals, promo codes, or flat/percentage discounts. Every new offer appears instantly inside Promo &amp; Offers on the website.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sortedOffers.map((offer) => {
              const status = getPromoOfferScheduleStatus(offer, todayStr);
              const badge = STATUS_BADGE_CONFIG[status];
              const discountText = formatPromoDiscountBadge(offer);
              const bannerLockKey = offerBannerLockKey(offer.id);
              const bannerLocked = Boolean(
                offer.bannerUrl && isPhotoLocked(lockedPhotos, bannerLockKey)
              );

              return (
                <div
                  key={offer.id}
                  data-testid={`admin-offer-card-${offer.id}`}
                  className={`rounded-2xl overflow-hidden flex flex-col justify-between transition-colors ${
                    bannerLocked ? `border ${LOCKED_CARD_CLASS}` : 'gd-card'
                  }`}
                >
                  <div>
                    {offer.bannerUrl && (
                      <div className="relative aspect-[16/7] w-full bg-slate-900 overflow-hidden border-b border-[#ACC0ED]/50">
                        <SafeImage
                          src={offer.bannerUrl}
                          alt={offer.title}
                          className="w-full h-full object-cover"
                          fallbackLabel={offer.title}
                        />
                        <div className="absolute top-2 right-2">
                          <PhotoLockBadge locked={bannerLocked} />
                        </div>
                      </div>
                    )}

                    <div className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#121B30] text-white text-[11px] font-extrabold">
                          {discountText}
                        </span>
                      </div>

                      <h5 className="font-display font-extrabold text-base text-[#121B30] leading-snug">
                        {offer.title}
                      </h5>

                      {offer.description && (
                        <p className="text-xs text-[#000000]/75 leading-relaxed line-clamp-3">
                          {offer.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        {offer.promoCode && (
                          <span className="px-2.5 py-1 rounded-lg bg-[#ACC0ED]/35 border border-[#4975B9]/35 font-mono-tabular font-extrabold text-[#121B30]">
                            CODE: {offer.promoCode}
                          </span>
                        )}
                        {(offer.startDate || offer.expiryDate) && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold text-slate-700">
                            <Calendar className="w-3.5 h-3.5 text-[#4975B9]" aria-hidden="true" />
                            <span>
                              {offer.startDate || 'Now'} → {offer.expiryDate || 'No Expiry'}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card Action Bar: Active/Inactive Toggle, Banner Lock, Edit, Delete */}
                  <div className="px-4 py-3 bg-[#ACC0ED]/15 border-t border-[#ACC0ED]/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={togglingId === offer.id}
                        data-testid={`offer-toggle-btn-${offer.id}`}
                        onClick={() => void handleToggleEnabled(offer)}
                        className={`h-9 px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                          offer.enabled !== false
                            ? 'bg-[#41D181]/25 border-[#2EBB6C] text-[#000000] hover:bg-[#41D181]/40'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {offer.enabled !== false ? (
                          <>
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Inactive</span>
                          </>
                        )}
                      </button>

                      {offer.bannerUrl && (
                        <PhotoLockToggleButton
                          lockKey={bannerLockKey}
                          url={offer.bannerUrl}
                          locked={bannerLocked}
                          label={`"${offer.title}" banner`}
                          compact
                          onError={(text) => setFeedback({ type: 'error', message: text })}
                          onChanged={(nextLocks, isNowLocked) => {
                            const normalized = normalizeLockedPhotosMap(nextLocks);
                            setLocalLockedPhotos(normalized);
                            onLockedPhotosUpdated?.(normalized);
                            setFeedback({
                              type: 'success',
                              message: isNowLocked
                                ? `"${offer.title}" banner locked permanently.`
                                : `"${offer.title}" banner unlocked.`,
                            });
                          }}
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid={`offer-edit-btn-${offer.id}`}
                        onClick={() => handleStartEdit(offer)}
                        className="gd-glow-btn-blue h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`offer-delete-btn-${offer.id}`}
                        disabled={bannerLocked}
                        title={
                          bannerLocked
                            ? 'Unlock offer banner before deleting'
                            : undefined
                        }
                        onClick={() => {
                          if (bannerLocked) {
                            setFeedback({
                              type: 'error',
                              message: formatPhotoLockedWarning(`"${offer.title}" banner`),
                            });
                            return;
                          }
                          setDeleteTarget(offer);
                        }}
                        className="h-9 px-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AdminDeleteConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Promotional Offer?"
        itemName={deleteTarget?.title || 'Offer'}
        itemTypeLabel="Promo Offer"
        description="This offer will be permanently removed from Firestore and hidden from the Promo & Offers popup immediately."
        imageUrl={deleteTarget?.bannerUrl}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
