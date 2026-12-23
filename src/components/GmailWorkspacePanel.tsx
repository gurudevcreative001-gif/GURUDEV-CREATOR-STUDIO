import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  MailPlus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearGmailAccessToken,
  initGmailAuth,
  signInWithGoogleForGmail,
  signOutGmailSession,
} from '../services/gmailAuth';
import {
  createGmailLabel,
  deleteGmailMessagePermanently,
  fetchGmailLabels,
  fetchGmailProfile,
  getGmailMessageDetail,
  GmailAuthExpiredError,
  listGmailMessages,
  modifyGmailMessageLabels,
  saveGmailDraft,
  sendGmailMessage,
  trashGmailMessage,
  type GmailLabelItem,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GmailProfile,
} from '../services/gmailService';
import { isValidEmailAddress, type GmailComposeDraft } from '../utils/gmailUtils';
import { BouncingDots } from './Loaders';

interface GmailWorkspacePanelProps {
  initialDraft?: GmailComposeDraft | null;
  onClearInitialDraft?: () => void;
  onBack?: () => void;
  compactHeader?: boolean;
}

type PendingGmailMutation =
  | {
      type: 'send-email';
      title: string;
      description: string;
      confirmLabel: string;
      danger?: boolean;
      draft: GmailComposeDraft;
    }
  | {
      type: 'save-draft';
      title: string;
      description: string;
      confirmLabel: string;
      danger?: boolean;
      draft: GmailComposeDraft;
    }
  | {
      type: 'trash-message';
      title: string;
      description: string;
      confirmLabel: string;
      danger: true;
      messageId: string;
    }
  | {
      type: 'delete-message';
      title: string;
      description: string;
      confirmLabel: string;
      danger: true;
      messageId: string;
    }
  | {
      type: 'toggle-read';
      title: string;
      description: string;
      confirmLabel: string;
      danger?: boolean;
      messageId: string;
      markUnread: boolean;
    }
  | {
      type: 'create-label';
      title: string;
      description: string;
      confirmLabel: string;
      danger?: boolean;
      labelName: string;
    };

const SYSTEM_LABEL_TABS: ReadonlyArray<{
  id: string;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'INBOX', label: 'Inbox', icon: <Inbox className="w-4 h-4" aria-hidden="true" /> },
  { id: 'SENT', label: 'Sent', icon: <Send className="w-4 h-4" aria-hidden="true" /> },
  { id: 'STARRED', label: 'Starred', icon: <Star className="w-4 h-4" aria-hidden="true" /> },
  { id: 'DRAFT', label: 'Drafts', icon: <Archive className="w-4 h-4" aria-hidden="true" /> },
  { id: 'TRASH', label: 'Trash', icon: <Trash2 className="w-4 h-4" aria-hidden="true" /> },
];

const GoogleSignInButton: React.FC<{
  disabled?: boolean;
  onClick: () => void;
}> = ({ disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    data-testid="gmail-google-signin-btn"
    onClick={onClick}
    className="gsi-material-button"
  >
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          style={{ display: 'block' }}
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </div>
      <span className="gsi-material-button-contents">Sign in with Google</span>
    </div>
  </button>
);

export const GmailWorkspacePanel: React.FC<GmailWorkspacePanelProps> = ({
  initialDraft = null,
  onClearInitialDraft,
  onBack,
  compactHeader = false,
}) => {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<GmailProfile | null>(null);
  const [labels, setLabels] = useState<GmailLabelItem[]>([]);
  const [activeLabelId, setActiveLabelId] = useState<string>('INBOX');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearchQuery, setAppliedSearchQuery] = useState('');

  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<GmailMessageDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(undefined);
  const [composeInReplyTo, setComposeInReplyTo] = useState<string | undefined>(undefined);
  const [composeReferences, setComposeReferences] = useState<string | undefined>(undefined);

  const [newLabelOpen, setNewLabelOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');

  const [pendingMutation, setPendingMutation] = useState<PendingGmailMutation | null>(null);
  const [mutating, setMutating] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof GmailAuthExpiredError) {
      clearGmailAccessToken();
      setToken(null);
      setNeedsAuth(true);
      setAuthNotice(err.message);
      setErrorMessage(err.message);
      return;
    }
    setErrorMessage(err instanceof Error ? err.message : fallback);
  }, []);

  const loadWorkspaceData = useCallback(
    async (
      accessToken: string,
      opts: { labelId?: string; q?: string; pageToken?: string; append?: boolean } = {}
    ) => {
      const targetLabel = opts.labelId ?? activeLabelId;
      const targetQuery = opts.q ?? appliedSearchQuery;
      setLoadingList(true);
      setErrorMessage(null);
      try {
        const [prof, lbls, list] = await Promise.all([
          profile ? Promise.resolve(profile) : fetchGmailProfile(accessToken),
          labels.length > 0 ? Promise.resolve(labels) : fetchGmailLabels(accessToken),
          listGmailMessages(accessToken, {
            labelId: targetLabel,
            q: targetQuery,
            maxResults: 15,
            pageToken: opts.pageToken,
          }),
        ]);
        setProfile(prof);
        setLabels(lbls);
        setMessages((prev) => (opts.append ? [...prev, ...list.messages] : list.messages));
        setNextPageToken(list.nextPageToken);
      } catch (err) {
        handleApiError(err, 'Unable to load Gmail messages right now.');
      } finally {
        setLoadingList(false);
      }
    },
    [activeLabelId, appliedSearchQuery, handleApiError, labels, profile]
  );

  useEffect(() => {
    const unsubscribe = initGmailAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      (existingUser) => {
        setUser(existingUser);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!token || needsAuth) return;
    void loadWorkspaceData(token, { labelId: activeLabelId, q: appliedSearchQuery });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, needsAuth, activeLabelId, appliedSearchQuery]);

  useEffect(() => {
    if (!initialDraft) return;
    setComposeTo(initialDraft.to || '');
    setComposeSubject(initialDraft.subject || '');
    setComposeBody(initialDraft.body || '');
    setComposeThreadId(initialDraft.threadId);
    setComposeInReplyTo(initialDraft.inReplyTo);
    setComposeReferences(initialDraft.references);
    setComposeOpen(true);
    onClearInitialDraft?.();
  }, [initialDraft, onClearInitialDraft]);

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setErrorMessage(null);
    try {
      const result = await signInWithGoogleForGmail();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please allow pop-ups and try again.';
      setAuthNotice(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleDisconnectGmail = async () => {
    clearGmailAccessToken();
    setToken(null);
    setProfile(null);
    setLabels([]);
    setMessages([]);
    setSelectedMessage(null);
    setNeedsAuth(true);
    await signOutGmailSession();
  };

  const handleSelectMessage = async (msg: GmailMessageSummary) => {
    if (!token) return;
    setLoadingDetail(true);
    setErrorMessage(null);
    try {
      const detail = await getGmailMessageDetail(token, msg.id);
      setSelectedMessage(detail);
    } catch (err) {
      handleApiError(err, 'Unable to load the selected message.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleOpenCompose = (prefill?: Partial<GmailComposeDraft>) => {
    setComposeTo(prefill?.to || '');
    setComposeSubject(prefill?.subject || '');
    setComposeBody(prefill?.body || '');
    setComposeThreadId(prefill?.threadId);
    setComposeInReplyTo(prefill?.inReplyTo);
    setComposeReferences(prefill?.references);
    setErrorMessage(null);
    setComposeOpen(true);
  };

  const handleReplyToSelected = () => {
    if (!selectedMessage) return;
    const replyAddr = selectedMessage.fromEmail || selectedMessage.to;
    const rawSubj = selectedMessage.subject || '';
    const replySubj = /^re:/i.test(rawSubj) ? rawSubj : `Re: ${rawSubj}`;
    const refs = [selectedMessage.referencesHeader, selectedMessage.messageIdHeader]
      .filter(Boolean)
      .join(' ')
      .trim();
    handleOpenCompose({
      to: replyAddr,
      subject: replySubj,
      body: `\n\n---\nOn ${selectedMessage.dateLabel}, ${selectedMessage.fromName} wrote:\n${selectedMessage.bodyText}`,
      threadId: selectedMessage.threadId,
      inReplyTo: selectedMessage.messageIdHeader,
      references: refs || undefined,
    });
  };

  const requestSendEmailConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!isValidEmailAddress(composeTo)) {
      setErrorMessage('Please enter a valid recipient email address before sending.');
      return;
    }
    if (!composeSubject.trim()) {
      setErrorMessage('Please enter an email subject.');
      return;
    }
    if (!composeBody.trim()) {
      setErrorMessage('Please write a message before sending.');
      return;
    }
    setPendingMutation({
      type: 'send-email',
      title: 'Confirm Send Email',
      description: `Send this email to "${composeTo.trim()}" with subject "${composeSubject.trim()}"?`,
      confirmLabel: 'Send Email',
      draft: {
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        body: composeBody,
        threadId: composeThreadId,
        inReplyTo: composeInReplyTo,
        references: composeReferences,
      },
    });
  };

  const requestSaveDraftConfirmation = () => {
    setErrorMessage(null);
    if (!composeSubject.trim() && !composeBody.trim() && !composeTo.trim()) {
      setErrorMessage('Enter a recipient, subject, or message before saving a draft.');
      return;
    }
    setPendingMutation({
      type: 'save-draft',
      title: 'Confirm Save Draft',
      description: `Save draft "${composeSubject.trim() || '(No Subject)'}" to your Gmail Drafts folder?`,
      confirmLabel: 'Save Draft',
      draft: {
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        body: composeBody,
        threadId: composeThreadId,
      },
    });
  };

  const executeConfirmedMutation = async () => {
    if (!pendingMutation || !token) return;
    setMutating(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      switch (pendingMutation.type) {
        case 'send-email': {
          await sendGmailMessage(token, pendingMutation.draft);
          setComposeOpen(false);
          setComposeTo('');
          setComposeSubject('');
          setComposeBody('');
          setStatusMessage(`Email sent to ${pendingMutation.draft.to}.`);
          await loadWorkspaceData(token, { labelId: activeLabelId, q: appliedSearchQuery });
          break;
        }
        case 'save-draft': {
          await saveGmailDraft(token, pendingMutation.draft);
          setComposeOpen(false);
          setStatusMessage('Draft saved to your Gmail Drafts.');
          if (activeLabelId === 'DRAFT') {
            await loadWorkspaceData(token, { labelId: 'DRAFT', q: appliedSearchQuery });
          }
          break;
        }
        case 'trash-message': {
          await trashGmailMessage(token, pendingMutation.messageId);
          if (selectedMessage?.id === pendingMutation.messageId) {
            setSelectedMessage(null);
          }
          setMessages((prev) => prev.filter((m) => m.id !== pendingMutation.messageId));
          setStatusMessage('Email moved to Trash.');
          break;
        }
        case 'delete-message': {
          await deleteGmailMessagePermanently(token, pendingMutation.messageId);
          if (selectedMessage?.id === pendingMutation.messageId) {
            setSelectedMessage(null);
          }
          setMessages((prev) => prev.filter((m) => m.id !== pendingMutation.messageId));
          setStatusMessage('Email permanently deleted from Gmail.');
          break;
        }
        case 'toggle-read': {
          await modifyGmailMessageLabels(token, pendingMutation.messageId, {
            addLabelIds: pendingMutation.markUnread ? ['UNREAD'] : [],
            removeLabelIds: pendingMutation.markUnread ? [] : ['UNREAD'],
          });
          setMessages((prev) =>
            prev.map((m) =>
              m.id === pendingMutation.messageId ? { ...m, unread: pendingMutation.markUnread } : m
            )
          );
          if (selectedMessage?.id === pendingMutation.messageId) {
            setSelectedMessage((prev) =>
              prev ? { ...prev, unread: pendingMutation.markUnread } : null
            );
          }
          setStatusMessage(
            pendingMutation.markUnread ? 'Message marked as unread.' : 'Message marked as read.'
          );
          break;
        }
        case 'create-label': {
          const created = await createGmailLabel(token, pendingMutation.labelName);
          setLabels((prev) => [...prev, created]);
          setNewLabelName('');
          setNewLabelOpen(false);
          setStatusMessage(`Label "${created.name}" created in Gmail.`);
          break;
        }
      }
      setPendingMutation(null);
    } catch (err) {
      setPendingMutation(null);
      handleApiError(err, 'Unable to complete the Gmail action.');
    } finally {
      setMutating(false);
    }
  };

  const customLabels = useMemo(
    () => labels.filter((l) => l.type === 'user').slice(0, 12),
    [labels]
  );

  if (isCheckingAuth) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="gd-card rounded-3xl p-8 flex flex-col items-center justify-center gap-3">
          <BouncingDots size="md" variant="blue" label="Checking Gmail session..." />
          <p className="text-sm font-semibold text-[#121B30]">Checking Google Workspace session...</p>
        </div>
      </div>
    );
  }

  if (needsAuth || !token) {
    return (
      <section
        data-testid="gmail-connect-screen"
        aria-labelledby="gmail-connect-heading"
        className="max-w-3xl mx-auto px-4 sm:px-6 py-4 space-y-5"
      >
        {onBack && !compactHeader && (
          <button
            type="button"
            onClick={onBack}
            className="gd-glow-btn-blue px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back</span>
          </button>
        )}

        <div className="gd-card rounded-3xl p-6 sm:p-10 text-center space-y-6 bg-white border border-[#ACC0ED] shadow-[0_12px_36px_rgba(18,27,48,0.12)]">
          <div className="mx-auto w-20 h-20 rounded-3xl bg-gradient-to-br from-[#121B30] via-[#243B6B] to-[#4975B9] text-white flex items-center justify-center shadow-lg">
            <Mail className="w-10 h-10" aria-hidden="true" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-xs font-extrabold uppercase tracking-widest text-[#4975B9]">
              Google Workspace · Gmail Integration
            </p>
            <h1
              id="gmail-connect-heading"
              className="font-display font-extrabold text-2xl sm:text-3xl text-[#121B30]"
            >
              Connect Your Gmail Account
            </h1>
            <p className="text-sm text-[#000000]/75 leading-relaxed">
              Sign in with Google to access your live Gmail inbox, search studio and client messages,
              organize labels, save drafts, and send or reply to emails directly from Gurudev Studio.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left text-xs">
            <div className="rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED] p-3.5 space-y-1">
              <p className="font-bold text-[#121B30] flex items-center gap-1.5">
                <Inbox className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                Live Inbox &amp; Labels
              </p>
              <p className="text-[#000000]/70">
                Browse Inbox, Sent, Starred, Drafts, Trash, and custom Gmail labels in real time.
              </p>
            </div>
            <div className="rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED] p-3.5 space-y-1">
              <p className="font-bold text-[#121B30] flex items-center gap-1.5">
                <Send className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                Compose &amp; Reply
              </p>
              <p className="text-[#000000]/70">
                Send client order updates and replies with explicit confirmation before sending.
              </p>
            </div>
            <div className="rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED] p-3.5 space-y-1">
              <p className="font-bold text-[#121B30] flex items-center gap-1.5">
                <Search className="w-4 h-4 text-[#4975B9]" aria-hidden="true" />
                In-Memory Security
              </p>
              <p className="text-[#000000]/70">
                Access tokens stay strictly in memory for your active session and clear on sign-out.
              </p>
            </div>
          </div>

          {user?.email && (
            <p className="text-xs font-medium text-[#4975B9]">
              Signed in as {user.email}. Authorize Gmail access below to load your live mailbox.
            </p>
          )}

          {authNotice && (
            <p
              role="alert"
              data-testid="gmail-auth-notice"
              className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3 max-w-md mx-auto"
            >
              {authNotice}
            </p>
          )}

          <div className="flex flex-col items-center gap-3 pt-1">
            <GoogleSignInButton disabled={isLoggingIn} onClick={() => void handleGoogleSignIn()} />
            {isLoggingIn && (
              <span className="text-xs font-semibold text-[#4975B9]">
                Completing Google authentication...
              </span>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      data-testid="gmail-workspace"
      aria-labelledby="gmail-workspace-heading"
      className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4"
    >
      {/* Top Bar */}
      <div className="gd-card rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-[#ACC0ED]">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && !compactHeader && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="w-9 h-9 rounded-xl bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[#121B30] hover:bg-[#4975B9] hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="w-11 h-11 rounded-2xl bg-[#121B30] text-white inline-flex items-center justify-center shrink-0">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1
              id="gmail-workspace-heading"
              className="font-display font-extrabold text-lg sm:text-xl text-[#121B30] truncate"
            >
              Gmail Workspace
            </h1>
            <p className="text-xs text-[#000000]/70 truncate">
              {profile?.emailAddress || user?.email || 'Connected Account'}
              {typeof profile?.messagesTotal === 'number'
                ? ` · ${profile.messagesTotal.toLocaleString('en-IN')} total messages`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="gmail-compose-btn"
            onClick={() => handleOpenCompose()}
            className="gd-glow-btn-royal px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MailPlus className="w-4 h-4" aria-hidden="true" />
            <span>Compose</span>
          </button>

          <button
            type="button"
            data-testid="gmail-refresh-btn"
            disabled={loadingList}
            onClick={() =>
              void loadWorkspaceData(token, { labelId: activeLabelId, q: appliedSearchQuery })
            }
            className="px-3.5 py-2 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-[#121B30] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            data-testid="gmail-disconnect-btn"
            onClick={() => void handleDisconnectGmail()}
            className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-600 hover:text-white text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="gmail-status-banner"
          className="rounded-2xl bg-[#E8F8EF] border border-[#41D181] px-4 py-3 text-xs font-semibold text-[#0F5132] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {statusMessage}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss notice"
            className="text-[#0F5132]/70 hover:text-[#0F5132] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="gmail-error-banner"
          className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center justify-between gap-2"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
            className="text-rose-700/70 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Labels Toolbar */}
      <div className="gd-card rounded-2xl p-4 space-y-3 bg-white border border-[#ACC0ED]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearchQuery(searchQuery.trim());
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-[#4975B9] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Gmail (e.g. from:client@gmail.com, subject:invoice, has:attachment)..."
              aria-label="Search Gmail messages"
              className="w-full h-10 pl-10 pr-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9]"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              className="gd-glow-btn-blue h-10 px-4 rounded-xl text-xs font-bold cursor-pointer"
            >
              Search
            </button>
            {appliedSearchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setAppliedSearchQuery('');
                }}
                className="h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-semibold text-[#121B30] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          {SYSTEM_LABEL_TABS.map((tab) => {
            const active = activeLabelId === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedMessage(null);
                  setActiveLabelId(tab.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                  active
                    ? 'bg-[#4975B9] border-[#4975B9] text-white shadow-xs'
                    : 'bg-[#ACC0ED]/20 border-[#ACC0ED] text-[#121B30] hover:border-[#4975B9]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}

          {customLabels.map((lbl) => {
            const active = activeLabelId === lbl.id;
            return (
              <button
                key={lbl.id}
                type="button"
                onClick={() => {
                  setSelectedMessage(null);
                  setActiveLabelId(lbl.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                  active
                    ? 'bg-[#121B30] border-[#121B30] text-white shadow-xs'
                    : 'bg-white border-[#ACC0ED] text-[#121B30] hover:border-[#4975B9]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lbl.name}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setNewLabelOpen((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-white border border-dashed border-[#4975B9] text-[#4975B9] hover:bg-[#F4F8FF] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
            <span>+ New Label</span>
          </button>
        </div>

        {newLabelOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newLabelName.trim()) return;
              setPendingMutation({
                type: 'create-label',
                title: 'Create Gmail Label',
                description: `Create a new custom Gmail label named "${newLabelName.trim()}"?`,
                confirmLabel: 'Create Label',
                labelName: newLabelName.trim(),
              });
            }}
            className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#ACC0ED]"
          >
            <input
              type="text"
              value={newLabelName}
              onChange={(e) => setNewLabelName(e.target.value)}
              placeholder="New label name (e.g. Client Orders)"
              maxLength={64}
              className="flex-1 min-w-[200px] h-9 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs text-[#000000] focus:outline-none focus:border-[#4975B9]"
            />
            <button
              type="submit"
              className="gd-glow-btn-royal h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
            >
              Create Label
            </button>
          </form>
        )}
      </div>

      {/* Main Split Pane: Message List + Message Detail Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Message List */}
        <div className="lg:col-span-5 gd-card rounded-2xl p-3 bg-white border border-[#ACC0ED] space-y-2 max-h-[640px] overflow-y-auto">
          {loadingList && messages.length === 0 ? (
            <div className="space-y-2.5 p-2" aria-label="Loading emails">
              {[1, 2, 3, 4].map((skeleton) => (
                <div
                  key={skeleton}
                  className="rounded-xl border border-[#ACC0ED]/60 bg-[#F4F8FF] p-3.5 space-y-2 animate-pulse"
                >
                  <div className="h-3.5 w-1/2 rounded bg-[#ACC0ED]/60" />
                  <div className="h-4 w-4/5 rounded bg-[#ACC0ED]/50" />
                  <div className="h-3 w-full rounded bg-[#ACC0ED]/40" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <Inbox className="w-10 h-10 text-[#4975B9]/60 mx-auto" aria-hidden="true" />
              <p className="font-display font-bold text-sm text-[#121B30]">No emails found</p>
              <p className="text-xs text-[#000000]/65">
                {appliedSearchQuery
                  ? `No messages matched "${appliedSearchQuery}".`
                  : `Your ${activeLabelId.toLowerCase()} folder has no messages.`}
              </p>
            </div>
          ) : (
            <>
              {messages.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => void handleSelectMessage(msg)}
                    className={`w-full text-left rounded-xl p-3 border transition-all cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-[#121B30] text-white border-[#121B30] shadow-sm'
                        : msg.unread
                          ? 'bg-[#F4F8FF] border-[#4975B9]/55 text-[#000000] hover:border-[#4975B9]'
                          : 'bg-white border-[#ACC0ED]/80 text-[#000000] hover:border-[#4975B9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`truncate ${msg.unread ? 'font-extrabold' : 'font-semibold'}`}>
                        {msg.fromName}
                      </span>
                      <span
                        className={`shrink-0 ${
                          isSelected ? 'text-white/75' : 'text-[#000000]/55'
                        }`}
                      >
                        {msg.dateLabel}
                      </span>
                    </div>
                    <p
                      className={`text-xs truncate ${
                        msg.unread ? 'font-extrabold' : 'font-semibold'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p
                      className={`text-[11px] line-clamp-2 ${
                        isSelected ? 'text-white/80' : 'text-[#000000]/65'
                      }`}
                    >
                      {msg.snippet}
                    </p>
                  </button>
                );
              })}

              {nextPageToken && (
                <button
                  type="button"
                  disabled={loadingList}
                  onClick={() =>
                    void loadWorkspaceData(token, {
                      labelId: activeLabelId,
                      q: appliedSearchQuery,
                      pageToken: nextPageToken,
                      append: true,
                    })
                  }
                  className="w-full py-2.5 rounded-xl bg-[#F4F8FF] border border-[#ACC0ED] hover:border-[#4975B9] text-xs font-bold text-[#121B30] cursor-pointer"
                >
                  {loadingList ? 'Loading more...' : 'Load More Messages'}
                </button>
              )}
            </>
          )}
        </div>

        {/* Message Detail Reader */}
        <div className="lg:col-span-7 gd-card rounded-2xl p-5 bg-white border border-[#ACC0ED] min-h-[360px] flex flex-col">
          {loadingDetail ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 py-12">
              <BouncingDots size="md" variant="blue" label="Loading message..." />
              <p className="text-xs font-semibold text-[#4975B9]">Loading full message...</p>
            </div>
          ) : !selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 space-y-2">
              <MailOpen className="w-10 h-10 text-[#4975B9]/50" aria-hidden="true" />
              <p className="font-display font-bold text-base text-[#121B30]">
                Select an email to read
              </p>
              <p className="text-xs text-[#000000]/65 max-w-sm">
                Click any message on the left to view full details, reply, toggle read status, or
                manage labels and trash.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ACC0ED]">
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display font-extrabold text-lg text-[#121B30] break-words">
                    {selectedMessage.subject}
                  </h2>
                  <p className="text-xs text-[#000000]/80 break-all">
                    <strong>From:</strong> {selectedMessage.fromName}{' '}
                    {selectedMessage.fromEmail ? `<${selectedMessage.fromEmail}>` : ''}
                  </p>
                  {selectedMessage.to && (
                    <p className="text-xs text-[#000000]/70 break-all">
                      <strong>To:</strong> {selectedMessage.to}
                    </p>
                  )}
                  <p className="text-[11px] text-[#000000]/60">{selectedMessage.dateLabel}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleReplyToSelected}
                    className="gd-glow-btn-royal px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reply</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setPendingMutation({
                        type: 'toggle-read',
                        title: selectedMessage.unread ? 'Mark Email as Read' : 'Mark Email as Unread',
                        description: `Update "${selectedMessage.subject}" to ${
                          selectedMessage.unread ? 'Read' : 'Unread'
                        }?`,
                        confirmLabel: selectedMessage.unread ? 'Mark Read' : 'Mark Unread',
                        messageId: selectedMessage.id,
                        markUnread: !selectedMessage.unread,
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-xs font-bold text-[#121B30] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MailOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{selectedMessage.unread ? 'Mark Read' : 'Mark Unread'}</span>
                  </button>

                  {activeLabelId !== 'TRASH' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          type: 'trash-message',
                          title: 'Move Email to Trash',
                          description: `Move "${selectedMessage.subject}" from ${selectedMessage.fromName} to Gmail Trash?`,
                          confirmLabel: 'Move to Trash',
                          danger: true,
                          messageId: selectedMessage.id,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-600 hover:text-white text-rose-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Trash</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({
                          type: 'delete-message',
                          title: 'Permanently Delete Email',
                          description: `Permanently delete "${selectedMessage.subject}" from Gmail? This action cannot be undone.`,
                          confirmLabel: 'Delete Permanently',
                          danger: true,
                          messageId: selectedMessage.id,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete Permanently</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#F8FAFF] border border-[#ACC0ED]/70 p-4 text-sm text-[#000000] whitespace-pre-wrap break-words leading-relaxed max-h-[420px] overflow-y-auto">
                {selectedMessage.bodyText}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compose / Reply Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#121B30]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-compose-title"
        >
          <form
            onSubmit={requestSendEmailConfirmation}
            className="bg-white border border-[#ACC0ED] rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="gmail-compose-title" className="font-display font-extrabold text-lg text-[#121B30]">
                {composeThreadId ? 'Reply via Gmail' : 'New Gmail Message'}
              </h2>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Close compose window"
                className="w-9 h-9 rounded-xl bg-[#ACC0ED]/30 border border-[#ACC0ED] text-[#121B30] hover:bg-[#4975B9] hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label htmlFor="gmail-compose-to" className="block font-bold text-[#121B30]">
                  To
                </label>
                <input
                  id="gmail-compose-to"
                  type="email"
                  required
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gmail-compose-subject" className="block font-bold text-[#121B30]">
                  Subject
                </label>
                <input
                  id="gmail-compose-subject"
                  type="text"
                  required
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Subject line"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gmail-compose-body" className="block font-bold text-[#121B30]">
                  Message
                </label>
                <textarea
                  id="gmail-compose-body"
                  rows={7}
                  required
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Write your email message..."
                  className="w-full p-3 rounded-xl bg-white border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ACC0ED]">
              <button
                type="button"
                onClick={requestSaveDraftConfirmation}
                className="px-4 py-2.5 rounded-xl bg-white border border-[#ACC0ED] hover:border-[#4975B9] text-xs font-bold text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Save Draft</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#121B30] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="gmail-send-review-btn"
                  className="gd-glow-btn-royal px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Review &amp; Send</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Mandatory User Confirmation Dialog for Mutating & Destructive Workspace Actions */}
      {pendingMutation && (
        <div
          className="fixed inset-0 z-[60] bg-[#121B30]/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          data-testid="gmail-confirm-dialog"
        >
          <div className="bg-white border border-[#ACC0ED] rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  pendingMutation.danger
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-[#ACC0ED]/40 text-[#4975B9]'
                }`}
              >
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 id="gmail-confirm-title" className="font-display font-bold text-base text-[#121B30]">
                  {pendingMutation.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed break-words">
                  {pendingMutation.description}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={mutating}
                data-testid="gmail-confirm-cancel-btn"
                onClick={() => setPendingMutation(null)}
                className="px-4 py-2 rounded-xl bg-white border border-[#ACC0ED] text-xs font-bold text-[#121B30] hover:bg-slate-50 cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={mutating}
                data-testid="gmail-confirm-proceed-btn"
                onClick={() => void executeConfirmedMutation()}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  pendingMutation.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'gd-glow-btn-royal'
                }`}
              >
                {mutating ? (
                  <BouncingDots size="xs" variant="white" label="Processing..." />
                ) : (
                  pendingMutation.confirmLabel
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
