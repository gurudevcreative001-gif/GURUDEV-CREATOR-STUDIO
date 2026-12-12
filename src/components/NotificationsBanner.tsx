import React from 'react';
import { Bell, Calendar, ChevronRight, Sparkles } from 'lucide-react';
import type { NotificationItem } from '../types/design';
import { isNotificationRecentlyPublished, isNotificationUnread } from '../utils/customerNotificationStorage';

interface NotificationsBannerProps {
  notifications: NotificationItem[];
  readIds: Set<string>;
  onOpenNotifications: () => void;
  onMarkAsRead?: (id: string) => void;
}

export const NotificationsBanner: React.FC<NotificationsBannerProps> = ({
  notifications,
  readIds,
  onOpenNotifications,
  onMarkAsRead,
}) => {
  const activeList = notifications.filter((n) => n.enabled !== false);

  if (activeList.length === 0) {
    return null;
  }

  const latest = activeList[0];
  const isUnread = isNotificationUnread(latest, readIds);
  const isRecent = isNotificationRecentlyPublished(latest);
  const showNewBadge = isUnread || isRecent;

  const handleClick = () => {
    if (onMarkAsRead && latest.id) {
      onMarkAsRead(latest.id);
    }
    onOpenNotifications();
  };

  return (
    <section aria-label="Important Announcement" className="max-w-6xl mx-auto px-4 sm:px-6">
      <div
        data-testid="notifications-banner-card"
        onClick={handleClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick();
          }
        }}
        className="gd-card group relative overflow-hidden rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 bg-white border border-[#ACC0ED] shadow-[0_3px_14px_rgba(18,27,48,0.07)] hover:border-[#4975B9] cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2.5 sm:gap-3 relative z-10">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#4975B9] text-white flex items-center justify-center shadow-[0_3px_10px_rgba(73,117,185,0.25)] shrink-0 gd-icon-blink-glow">
              <Bell className="w-4 h-4 sm:w-5 sm:h-5 gd-svg-blink-glow" aria-hidden="true" />
            </div>

            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {showNewBadge && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase bg-[#41D181] text-[#000000] shadow-xs tracking-wide">
                    <Sparkles className="w-3 h-3 text-[#000000]" aria-hidden="true" />
                    NEW
                  </span>
                )}
                <h3 className="font-display font-bold text-[11.5px] sm:text-sm text-[#000000] group-hover:text-[#4975B9] transition-colors leading-snug">
                  {latest.title}
                </h3>
                {latest.date && (
                  <span className="hidden sm:inline-flex items-center text-[10px] font-medium text-[#000000] bg-[#ACC0ED]/35 px-1.5 py-0.5 rounded-md border border-[#ACC0ED]">
                    <Calendar className="w-3 h-3 mr-1 text-[#4975B9]" aria-hidden="true" />
                    {latest.date}
                  </span>
                )}
              </div>

              <p className="text-[11px] sm:text-xs text-[#000000]/75 line-clamp-1 leading-snug">
                {latest.message}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 text-[11px] font-bold text-[#4975B9]">
            <span className="hidden sm:inline whitespace-nowrap">
              {activeList.length > 1 ? `View all (${activeList.length})` : 'Open'}
            </span>
            <ChevronRight className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
  );
};
