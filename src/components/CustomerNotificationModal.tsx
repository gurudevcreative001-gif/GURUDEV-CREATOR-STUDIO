import React, { useEffect } from 'react';
import {
  Bell,
  Calendar,
  CheckCheck,
  MessageCircle,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type { NotificationItem, SiteSettings } from '../types/design';
import {
  formatNotificationDateTime,
  isNotificationUnread,
} from '../utils/customerNotificationStorage';
import { buildWhatsAppUrl } from '../utils/orderUtils';

interface CustomerNotificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  readIds: Set<string>;
  onMarkAllAsRead: () => void;
  onMarkSingleAsRead: (id: string) => void;
  onNavigateToOrder?: () => void;
  settings?: SiteSettings;
}

export const CustomerNotificationModal: React.FC<CustomerNotificationModalProps> = ({
  isOpen,
  onClose,
  notifications,
  readIds,
  onMarkAllAsRead,
  onMarkSingleAsRead,
  onNavigateToOrder,
  settings,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeList = notifications.filter((n) => n.enabled !== false);
  const unreadCount = activeList.filter((n) => isNotificationUnread(n, readIds)).length;

  const waSupportUrl = buildWhatsAppUrl(
    settings?.whatsappNumber || '916353894486',
    `Hello ${settings?.brandName || 'Gurudev Studio'}, I have a question about the latest announcement.`
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Notifications"
      data-testid="notification-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#121B30]/65 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-xl max-h-[90vh] bg-white border border-[#ACC0ED] rounded-3xl shadow-2xl flex flex-col overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-200 text-[#000000]">
        {/* Dark Navy Header */}
        <div className="px-5 py-4 bg-[#121B30] border-b border-[#4975B9]/40 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#4975B9] text-white flex items-center justify-center shadow-[0_4px_14px_rgba(73,117,185,0.35)] shrink-0 gd-icon-blink-glow">
              <Bell className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-extrabold text-lg sm:text-xl text-white tracking-tight truncate">
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span className="bg-[#41D181] text-[#000000] text-[11px] font-extrabold px-2 py-0.5 rounded-full shrink-0 shadow-xs">
                    {unreadCount} NEW
                  </span>
                )}
              </div>
              <p className="text-xs text-[#ACC0ED] truncate">
                Official announcements &amp; special offers
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                title="Mark all as read"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-[#4975B9] border border-white/20 transition-colors cursor-pointer"
              >
                <CheckCheck className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications panel"
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Unread Action Bar for Mobile */}
        {unreadCount > 0 && (
          <div className="sm:hidden px-4 py-2 bg-[#ACC0ED]/35 border-b border-[#ACC0ED] flex items-center justify-between">
            <span className="text-xs font-semibold text-[#000000]">
              {unreadCount} unread notification{unreadCount > 1 ? 's' : ''}
            </span>
            <button
              type="button"
              onClick={onMarkAllAsRead}
              className="text-xs font-bold text-[#4975B9] hover:text-[#000000] inline-flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-[#ACC0ED]/20">
          {activeList.length === 0 ? (
            <div
              data-testid="notification-empty-state"
              className="py-12 px-4 text-center space-y-3"
            >
              <div className="w-20 h-20 rounded-3xl bg-white border border-[#ACC0ED] shadow-sm mx-auto flex items-center justify-center text-[#4975B9] gd-icon-blink-glow">
                <Bell className="w-10 h-10 opacity-90" aria-hidden="true" />
              </div>
              <h3 className="font-display font-bold text-base sm:text-lg text-[#000000]">
                હાલમાં કોઈ નવી Notification નથી
              </h3>
              <p className="text-xs sm:text-sm text-[#000000]/75 max-w-sm mx-auto leading-relaxed">
                નવી અપડેટ્સ, ખાસ ઓફર્સ અને મહત્વની જાહેરાતો અહીં તરત દેખાશે.
              </p>
            </div>
          ) : (
            activeList.map((item) => {
              const unread = isNotificationUnread(item, readIds);
              const dateTimeLabel = formatNotificationDateTime(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`notification-item-${item.id}`}
                  data-read={unread ? 'false' : 'true'}
                  onClick={() => onMarkSingleAsRead(item.id)}
                  className={`w-full text-left rounded-2xl p-4 sm:p-5 border transition-all duration-200 relative overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4975B9] ${
                    unread
                      ? 'bg-white border-[#4975B9] shadow-[0_4px_16px_rgba(73,117,185,0.18)] ring-1 ring-[#4975B9]'
                      : 'bg-white border-[#ACC0ED] hover:border-[#4975B9] shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      {unread && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#41D181] text-[#000000] shadow-xs tracking-wide">
                          <Sparkles className="w-3.5 h-3.5 text-[#000000]" aria-hidden="true" />
                          NEW
                        </span>
                      )}
                      <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] tracking-tight leading-snug">
                        {item.title}
                      </h3>
                    </div>

                    {dateTimeLabel && (
                      <span className="inline-flex items-center text-[11px] font-medium text-[#000000] bg-[#ACC0ED]/35 px-2.5 py-1 rounded-lg border border-[#ACC0ED] shrink-0">
                        <Calendar className="w-3.5 h-3.5 mr-1 text-[#4975B9]" aria-hidden="true" />
                        {dateTimeLabel}
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-[#000000]/75 whitespace-pre-line leading-relaxed font-normal">
                    {item.message}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#ACC0ED] bg-white flex flex-wrap items-center justify-between gap-3">
          <a
            href={waSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-[#000000] hover:text-[#4975B9] inline-flex items-center gap-1.5 transition-colors"
          >
            <MessageCircle className="w-5 h-5 text-[#41D181] gd-svg-blink-glow" aria-hidden="true" />
            <span>Have questions? WhatsApp Us</span>
          </a>

          {onNavigateToOrder && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToOrder();
              }}
              className="gd-glow-btn-royal px-4 py-2 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
              <span>Create Order</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
