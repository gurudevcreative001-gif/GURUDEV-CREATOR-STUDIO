import React, { useState } from 'react';
import { Lock, LockOpen, Loader2 } from 'lucide-react';
import type { PhotoLockMap } from '../../types/design';
import { setPhotoLockStatus } from '../../services/firebaseService';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';

export const LOCKED_CARD_CLASS =
  'border-2 border-amber-500 bg-amber-50/45 ring-1 ring-amber-400/60 shadow-[0_4px_18px_rgba(245,158,11,0.16)]';

export const UNLOCKED_CARD_CLASS = 'border-[#ACC0ED] bg-white';

interface PhotoLockBadgeProps {
  locked: boolean;
  compact?: boolean;
  className?: string;
}

export const PhotoLockBadge: React.FC<PhotoLockBadgeProps> = ({
  locked,
  compact = false,
  className = '',
}) => {
  if (locked) {
    return (
      <span
        data-testid="photo-lock-badge"
        className={`inline-flex items-center gap-1 rounded-full bg-amber-500 text-white font-extrabold uppercase tracking-wide shadow-xs shrink-0 ${
          compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
        } ${className}`}
      >
        <Lock className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} aria-hidden="true" />
        <span>Locked</span>
      </span>
    );
  }

  return (
    <span
      data-testid="photo-unlock-badge"
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold uppercase tracking-wide shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
      } ${className}`}
    >
      <LockOpen className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} aria-hidden="true" />
      <span>Unlocked</span>
    </span>
  );
};

interface PhotoLockToggleButtonProps {
  lockKey: string;
  url: string;
  locked: boolean;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  className?: string;
  onChanged?: (nextLocks: PhotoLockMap, isNowLocked: boolean) => void;
  onError?: (message: string) => void;
}

export const PhotoLockToggleButton: React.FC<PhotoLockToggleButtonProps> = ({
  lockKey,
  url,
  locked,
  label = 'Photo',
  compact = false,
  disabled = false,
  className = '',
  onChanged,
  onError,
}) => {
  const [busy, setBusy] = useState(false);
  const hasUrl = Boolean(String(url || '').trim());

  const handleToggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (busy || disabled) return;
    if (!locked && !hasUrl) {
      onError?.(`Please upload a photo for "${label}" before locking it.`);
      return;
    }

    setBusy(true);
    try {
      const nextLocked = !locked;
      const nextLocks = await setPhotoLockStatus(lockKey, url, nextLocked);
      onChanged?.(nextLocks, nextLocked);
    } catch (err) {
      const msg = formatFirestoreUiError(
        err,
        `Failed to ${locked ? 'unlock' : 'lock'} "${label}".`
      );
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      data-testid={`photo-lock-toggle-${lockKey}`}
      data-locked={locked ? 'true' : 'false'}
      onClick={(e) => void handleToggle(e)}
      disabled={busy || disabled || (!locked && !hasUrl)}
      aria-label={locked ? `Unlock ${label}` : `Lock ${label}`}
      aria-pressed={locked}
      title={
        locked
          ? `Locked — click to unlock "${label}" before replacing, editing, or deleting`
          : hasUrl
            ? `Lock "${label}" permanently so it cannot change without unlocking`
            : `Upload a photo for "${label}" first to lock it`
      }
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
        compact ? 'min-h-[30px] px-2 text-[10px]' : 'min-h-[34px] px-2.5 text-[11px]'
      } ${
        locked
          ? 'bg-amber-500 hover:bg-amber-600 text-white border border-amber-600 shadow-xs'
          : 'bg-white hover:bg-amber-50 text-[#121B30] border border-[#4975B9]/40 hover:border-amber-500'
      } ${className}`}
    >
      {busy ? (
        <Loader2 className={compact ? 'w-3 h-3 animate-spin' : 'w-3.5 h-3.5 animate-spin'} aria-hidden="true" />
      ) : locked ? (
        <Lock className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
      ) : (
        <LockOpen className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} aria-hidden="true" />
      )}
      <span>{locked ? 'Unlock' : 'Lock'}</span>
    </button>
  );
};
