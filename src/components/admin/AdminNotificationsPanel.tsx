import React, { useEffect, useState } from 'react';
import { Bell, Calendar, Edit3, Plus, Trash2, Check, X, Sparkles, CheckCircle2 } from 'lucide-react';
import type { NotificationItem } from '../../types/design';
import { BouncingDots } from '../Loaders';
import {
  subscribeNotifications,
  upsertNotification,
  deleteNotification,
} from '../../services/firebaseService';
import { formatFirestoreUiError } from '../../utils/firestoreUiError';

export const AdminNotificationsPanel: React.FC = () => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formEnabled, setFormEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    const unsub = subscribeNotifications(
      (list) => {
        setNotifications(list);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(formatFirestoreUiError(err, 'Failed to load announcements from Firestore.'));
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const handleStartAdd = () => {
    setIsAdding(true);
    setEditingId(null);
    setFormTitle('');
    setFormMessage('');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormEnabled(true);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleStartEdit = (item: NotificationItem) => {
    setEditingId(item.id);
    setIsAdding(false);
    setFormTitle(item.title);
    setFormMessage(item.message);
    setFormDate(item.date || new Date().toISOString().slice(0, 10));
    setFormEnabled(item.enabled !== false);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleCancel = () => {
    setIsAdding(false);
    setEditingId(null);
    setErrorMsg('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formMessage.trim()) {
      setErrorMsg('Please enter both notification title and message.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      await upsertNotification({
        id: editingId || undefined,
        title: formTitle.trim(),
        message: formMessage.trim(),
        date: formDate,
        enabled: formEnabled,
      });
      setSuccessMsg(
        editingId
          ? 'All Changes Saved Successfully — Notification updated live!'
          : 'All Changes Saved Successfully — Notification published live!'
      );
      setIsAdding(false);
      setEditingId(null);
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: unknown) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to save notification.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setErrorMsg('');
    try {
      await deleteNotification(id);
      setConfirmDeleteId((prev) => (prev === id ? null : prev));
      setSuccessMsg('Notification deleted successfully.');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: unknown) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to delete notification.'));
    }
  };

  const handleToggleStatus = async (item: NotificationItem) => {
    setErrorMsg('');
    try {
      await upsertNotification({
        ...item,
        enabled: item.enabled === false ? true : false,
      });
    } catch (err: unknown) {
      setErrorMsg(formatFirestoreUiError(err, 'Failed to update status.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Card */}
      <div className="gd-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#4975B9] font-semibold text-xs tracking-wider uppercase mb-1">
            <Bell className="w-4 h-4" />
            <span>Admin Control Panel</span>
          </div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#000000] tracking-tight">
            Manage Home Screen Notifications
          </h2>
          <p className="text-xs sm:text-sm text-[#000000]/75 mt-1 max-w-2xl leading-relaxed">
            Create, edit, activate/deactivate, and delete announcements, discounts, and alerts. Published notifications appear immediately in real time on the customer Home Screen and in the Notification Bell panel.
          </p>
        </div>

        {!isAdding && !editingId && (
          <button
            type="button"
            data-testid="admin-add-notification-btn"
            onClick={handleStartAdd}
            className="gd-glow-btn-royal px-4 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Notification</span>
          </button>
        )}
      </div>

      {/* Success Notification */}
      {successMsg && (
        <div
          role="status"
          className="rounded-2xl bg-[#41D181]/20 border border-[#41D181] p-4 text-xs sm:text-sm text-[#000000] font-semibold flex items-center justify-between gap-3 animate-in fade-in"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#000000] shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-[#000000] hover:text-[#4975B9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error Notification */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs sm:text-sm text-rose-700 font-medium flex items-center justify-between gap-3 animate-in fade-in"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg('')}
            className="text-rose-600 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add / Edit Form Modal / Card */}
      {(isAdding || editingId) && (
        <form
          onSubmit={handleSave}
          className="gd-card rounded-2xl p-5 sm:p-6 border-[#4975B9] shadow-lg space-y-4 animate-in fade-in"
        >
          <div className="flex items-center justify-between border-b border-[#ACC0ED] pb-3">
            <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#4975B9]" />
              <span>{editingId ? 'Edit Notification' : 'Create New Notification'}</span>
            </h3>
            <button
              type="button"
              onClick={handleCancel}
              className="p-1 text-[#000000]/50 hover:text-[#000000] cursor-pointer rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#000000] uppercase tracking-wider mb-1.5">
                Notification Title *
              </label>
              <input
                type="text"
                data-testid="notif-title-input"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Special Festive Discount on Reels!"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#ACC0ED] bg-[#ACC0ED]/15 text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:ring-2 focus:ring-[#4975B9]/30 focus:border-[#4975B9] focus:bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#000000] uppercase tracking-wider mb-1.5">
                Display Date *
              </label>
              <input
                type="date"
                data-testid="notif-date-input"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#ACC0ED] bg-[#ACC0ED]/15 text-[#000000] focus:outline-none focus:ring-2 focus:ring-[#4975B9]/30 focus:border-[#4975B9] focus:bg-white text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#000000] uppercase tracking-wider mb-1.5">
              Message Content (Unlimited Text) *
            </label>
            <textarea
              data-testid="notif-message-input"
              value={formMessage}
              onChange={(e) => setFormMessage(e.target.value)}
              placeholder="Write your announcement, festival offer, delivery updates, or important message here..."
              rows={4}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#ACC0ED] bg-[#ACC0ED]/15 text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:ring-2 focus:ring-[#4975B9]/30 focus:border-[#4975B9] focus:bg-white text-sm"
            />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <input
              type="checkbox"
              id="notif_enabled"
              data-testid="notif-enabled-checkbox"
              checked={formEnabled}
              onChange={(e) => setFormEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-[#ACC0ED] bg-white accent-[#4975B9] cursor-pointer"
            />
            <label htmlFor="notif_enabled" className="text-xs sm:text-sm font-medium text-[#000000] cursor-pointer">
              Active / Visible on Customer Home Screen &amp; Bell Panel
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#ACC0ED]">
            <button
              type="button"
              onClick={handleCancel}
              className="gd-glow-btn-blue px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="notif-submit-btn"
              disabled={saving}
              className="gd-glow-btn-royal px-6 py-2.5 rounded-xl text-xs sm:text-sm font-bold disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {saving ? (
                <BouncingDots size="xs" variant="white" label="Saving..." />
              ) : editingId ? (
                'Update Notification'
              ) : (
                'Publish Notification'
              )}
            </button>
          </div>
        </form>
      )}

      {/* Notifications List */}
      {loading ? (
        <div className="gd-card rounded-2xl py-12 text-center flex items-center justify-center">
          <BouncingDots size="md" variant="brand" label="Loading announcements..." />
        </div>
      ) : notifications.length === 0 ? (
        <div className="gd-card rounded-2xl p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#ACC0ED]/35 border border-[#ACC0ED] mx-auto flex items-center justify-center text-[#4975B9]">
            <Bell className="w-7 h-7" />
          </div>
          <h3 className="font-display font-bold text-lg text-[#000000]">No Notifications Published</h3>
          <p className="text-xs sm:text-sm text-[#000000]/70 max-w-md mx-auto">
            Click "Add New Notification" above to publish your first announcement to customer home screens.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {notifications.map((item) => (
            <div
              key={item.id}
              className={`gd-card rounded-2xl p-4 sm:p-5 transition-all duration-200 ${
                item.enabled !== false
                  ? 'border-[#ACC0ED] hover:border-[#4975B9]'
                  : 'border-slate-200 opacity-70'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <div
                    className={`p-2.5 rounded-xl shadow-sm shrink-0 ${
                      item.enabled !== false
                        ? 'bg-[#4975B9] text-white'
                        : 'bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[#000000]/55'
                    }`}
                  >
                    <Bell className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-display font-bold text-base text-[#000000] truncate">
                        {item.title}
                      </h4>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                          item.enabled !== false
                            ? 'bg-[#41D181] text-[#000000] border border-[#2EBB6C]'
                            : 'bg-slate-100 text-[#000000]/65 border border-slate-200'
                        }`}
                      >
                        {item.enabled !== false ? 'Active' : 'Inactive'}
                      </span>
                      {item.date && (
                        <span className="flex items-center text-[11px] text-[#000000]/65">
                          <Calendar className="w-3.5 h-3.5 mr-1 text-[#4975B9]" />
                          {item.date}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[#000000]/75 whitespace-pre-line leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-start shrink-0 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(item)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      item.enabled !== false
                        ? 'bg-[#ACC0ED]/35 border border-[#ACC0ED] text-[#000000] hover:bg-[#ACC0ED]/60'
                        : 'bg-[#4975B9] border border-[#4975B9] text-white hover:bg-[#3A63A4]'
                    }`}
                  >
                    {item.enabled !== false ? 'Deactivate' : 'Activate'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleStartEdit(item)}
                    className="p-2 text-[#4975B9] hover:text-[#000000] bg-[#ACC0ED]/25 hover:border-[#4975B9] border border-[#ACC0ED] rounded-xl transition-colors cursor-pointer"
                    title="Edit Notification"
                    aria-label="Edit Notification"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  {confirmDeleteId === item.id ? (
                    <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2 py-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => void handleDelete(item.id)}
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[#000000] text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="p-2 text-rose-600 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 rounded-xl transition-colors cursor-pointer"
                      title="Delete Notification"
                      aria-label="Delete Notification"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
