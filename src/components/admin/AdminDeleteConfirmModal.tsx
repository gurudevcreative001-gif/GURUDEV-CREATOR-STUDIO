import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { resolveAssetUrl } from '../../utils/assetUrl';
import { BouncingDots } from '../Loaders';
import { SafeImage } from '../SafeImage';

export interface AdminDeleteConfirmModalProps {
  open: boolean;
  title: string;
  itemName: string;
  itemTypeLabel: string;
  description: string;
  imageUrl?: string;
  deleting?: boolean;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export const AdminDeleteConfirmModal: React.FC<AdminDeleteConfirmModalProps> = ({
  open,
  title,
  itemName,
  itemTypeLabel,
  description,
  imageUrl,
  deleting = false,
  confirmLabel = 'Yes, Delete Permanently',
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!open || deleting) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, deleting, onCancel]);

  if (!open) return null;

  const cleanImageUrl = resolveAssetUrl(imageUrl);

  return (
    <div
      data-testid="admin-delete-confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-delete-confirm-title"
      className="fixed inset-0 z-[80] bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-[#ACC0ED] text-[#000000] relative">
        <button
          type="button"
          disabled={deleting}
          onClick={onCancel}
          aria-label="Close delete confirmation"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[#121B30] hover:bg-[#121B30] hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 pr-8">
          <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="inline-block px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-extrabold uppercase tracking-wider">
              {itemTypeLabel}
            </span>
            <h3
              id="admin-delete-confirm-title"
              className="font-display font-extrabold text-lg text-[#000000] leading-snug"
            >
              {title}
            </h3>
          </div>
        </div>

        {cleanImageUrl && (
          <div className="rounded-2xl overflow-hidden bg-[#ACC0ED]/15 border border-[#ACC0ED] h-36 flex items-center justify-center p-2">
            <SafeImage
              src={cleanImageUrl}
              alt={itemName}
              className="w-full h-full object-contain rounded-xl"
              fallbackLabel={itemName}
            />
          </div>
        )}

        <div className="rounded-2xl bg-rose-50/80 border border-rose-200 p-3.5 space-y-1">
          <p className="text-xs font-extrabold text-[#121B30] truncate">{itemName}</p>
          <p className="text-xs text-rose-800 leading-relaxed">{description}</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-1">
          <button
            type="button"
            data-testid="admin-delete-cancel-btn"
            disabled={deleting}
            onClick={onCancel}
            className="gd-glow-btn-blue min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="admin-delete-confirm-btn"
            disabled={deleting}
            onClick={() => void onConfirm()}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-sm"
          >
            {deleting ? (
              <BouncingDots size="xs" variant="white" label="Deleting..." />
            ) : (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>{confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
