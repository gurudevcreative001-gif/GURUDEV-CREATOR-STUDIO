import React, { useEffect, useState } from 'react';
import { Check, Eye, RefreshCw, UploadCloud, X } from 'lucide-react';
import { BouncingDots } from '../Loaders';

export interface AdminSavePreviewModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  file?: File | null;
  previewUrl?: string;
  isContain?: boolean;
  uploading?: boolean;
  progressPercent?: number;
  error?: string | null;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  children?: React.ReactNode;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminSavePreviewModal: React.FC<AdminSavePreviewModalProps> = ({
  open,
  title,
  subtitle,
  file,
  previewUrl,
  isContain = true,
  uploading = false,
  progressPercent = 0,
  error,
  confirmLabel = 'Confirm & Save Live',
  onCancel,
  onConfirm,
  children,
}) => {
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setDimensions(null);
    if (!open || !previewUrl) return undefined;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      setDimensions({
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      });
    };
    img.src = previewUrl;
    return () => {
      active = false;
    };
  }, [open, previewUrl]);

  useEffect(() => {
    if (!open || uploading) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, uploading, onCancel]);

  if (!open) return null;

  return (
    <div
      data-testid="admin-save-preview-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-save-preview-title"
      className="fixed inset-0 z-[75] bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onCancel();
      }}
    >
      <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-2xl border border-[#ACC0ED] text-[#000000] relative">
        <button
          type="button"
          disabled={uploading}
          onClick={onCancel}
          aria-label="Close preview"
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[#121B30] hover:bg-[#121B30] hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3 pr-9">
          <div className="w-10 h-10 rounded-2xl bg-[#ACC0ED]/35 border border-[#4975B9]/40 text-[#4975B9] flex items-center justify-center shrink-0">
            <Eye className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#4975B9]">
              Preview Before Saving
            </p>
            <h3
              id="admin-save-preview-title"
              className="font-display font-extrabold text-lg sm:text-xl text-[#000000] leading-snug"
            >
              {title}
            </h3>
            {subtitle && <p className="text-xs text-[#000000]/70">{subtitle}</p>}
          </div>
        </div>

        {previewUrl && (
          <div className="space-y-2">
            <div className="rounded-2xl overflow-hidden bg-[#EEF3FC] border border-[#ACC0ED] max-h-72 min-h-[160px] flex items-center justify-center p-2">
              <img
                src={previewUrl}
                alt={file?.name || title}
                className={`max-h-64 w-full rounded-xl ${
                  isContain ? 'object-contain' : 'object-cover'
                }`}
              />
            </div>

            {(file || dimensions) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#121B30]/75 bg-[#ACC0ED]/20 border border-[#ACC0ED]/70 rounded-xl px-3 py-2">
                <span className="truncate max-w-[260px]">
                  {file?.name || 'Ready to save permanently'}
                </span>
                <span className="font-mono-tabular">
                  {[
                    dimensions && dimensions.width > 0
                      ? `${dimensions.width} × ${dimensions.height}px`
                      : '',
                    file ? formatFileSize(file.size) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
            )}
          </div>
        )}

        {children}

        {uploading && (
          <div className="space-y-1.5 rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#121B30]">
              <span className="inline-flex items-center gap-1.5">
                <UploadCloud className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                Uploading to permanent studio storage...
              </span>
              <span className="font-mono-tabular text-[#4975B9]">
                {Math.max(4, Math.min(100, progressPercent))}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white overflow-hidden border border-[#ACC0ED]">
              <div
                className="h-full bg-gradient-to-r from-[#121B30] to-[#4975B9] transition-all duration-150"
                style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
              />
            </div>
          </div>
        )}

        {error && !uploading && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2"
          >
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-1 border-t border-[#ACC0ED]/60">
          <button
            type="button"
            data-testid="admin-save-preview-cancel-btn"
            disabled={uploading}
            onClick={onCancel}
            className="gd-glow-btn-blue min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Cancel / Discard
          </button>
          <button
            type="button"
            data-testid="admin-save-preview-confirm-btn"
            disabled={uploading}
            onClick={() => void onConfirm()}
            className="gd-glow-btn-royal min-h-[42px] px-5 py-2 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {uploading ? (
              <BouncingDots size="xs" variant="white" label="Saving..." />
            ) : error ? (
              <>
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry &amp; Save Live</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>{confirmLabel}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
