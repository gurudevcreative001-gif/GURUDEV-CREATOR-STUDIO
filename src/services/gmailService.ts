import { clearGmailAccessToken } from './gmailAuth';
import {
  buildRawMimeEmail,
  extractGmailMessageBody,
  formatGmailTimestamp,
  getGmailHeader,
  parseSenderDisplay,
  type GmailComposeDraft,
  type GmailHeaderEntry,
  type GmailMessagePart,
} from '../utils/gmailUtils';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthExpiredError extends Error {
  constructor(message = 'Your Gmail session expired. Please sign in with Google again.') {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

export interface GmailProfile {
  emailAddress: string;
  messagesTotal: number;
  threadsTotal: number;
}

export interface GmailLabelItem {
  id: string;
  name: string;
  type: 'system' | 'user';
  messagesUnread?: number;
  messagesTotal?: number;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  dateLabel: string;
  messageIdHeader: string;
  unread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
  referencesHeader: string;
}

interface RawGmailMessage {
  id?: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart & { headers?: GmailHeaderEntry[] };
}

async function gmailFetchJson<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const token = String(accessToken || '').trim();
  if (!token) {
    clearGmailAccessToken();
    throw new GmailAuthExpiredError();
  }

  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    clearGmailAccessToken();
    throw new GmailAuthExpiredError('Gmail access expired or was revoked. Please reconnect with Google.');
  }

  if (res.status === 204) {
    return {} as T;
  }

  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number };
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `Gmail API request failed (${res.status}).`);
  }

  return data as T;
}

function mapRawMessageToSummary(raw: RawGmailMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const fromRaw = getGmailHeader(headers, 'From');
  const parsedFrom = parseSenderDisplay(fromRaw);
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  return {
    id: String(raw.id || ''),
    threadId: String(raw.threadId || ''),
    labelIds,
    snippet: String(raw.snippet || ''),
    fromName: parsedFrom.name,
    fromEmail: parsedFrom.email,
    to: getGmailHeader(headers, 'To'),
    subject: getGmailHeader(headers, 'Subject') || '(No Subject)',
    dateLabel: formatGmailTimestamp(raw.internalDate, getGmailHeader(headers, 'Date')),
    messageIdHeader: getGmailHeader(headers, 'Message-ID'),
    unread: labelIds.includes('UNREAD'),
  };
}

export async function fetchGmailProfile(accessToken: string): Promise<GmailProfile> {
  const res = await gmailFetchJson<{
    emailAddress?: string;
    messagesTotal?: number;
    threadsTotal?: number;
  }>(accessToken, '/profile');
  return {
    emailAddress: String(res.emailAddress || ''),
    messagesTotal: Number(res.messagesTotal || 0),
    threadsTotal: Number(res.threadsTotal || 0),
  };
}

export async function fetchGmailLabels(accessToken: string): Promise<GmailLabelItem[]> {
  const res = await gmailFetchJson<{
    labels?: Array<{
      id?: string;
      name?: string;
      type?: string;
      messagesUnread?: number;
      messagesTotal?: number;
    }>;
  }>(accessToken, '/labels');
  const list = Array.isArray(res.labels) ? res.labels : [];
  return list
    .filter((l) => Boolean(l.id && l.name))
    .map((l) => ({
      id: String(l.id),
      name: String(l.name),
      type: l.type === 'user' ? 'user' : 'system',
      messagesUnread: typeof l.messagesUnread === 'number' ? l.messagesUnread : undefined,
      messagesTotal: typeof l.messagesTotal === 'number' ? l.messagesTotal : undefined,
    }));
}

export async function listGmailMessages(
  accessToken: string,
  options: {
    q?: string;
    labelId?: string;
    maxResults?: number;
    pageToken?: string;
  } = {}
): Promise<{
  messages: GmailMessageSummary[];
  nextPageToken: string | null;
}> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 15));
  if (options.q?.trim()) {
    params.set('q', options.q.trim());
  }
  if (options.labelId && options.labelId !== 'ALL') {
    params.append('labelIds', options.labelId);
  }
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const listRes = await gmailFetchJson<{
    messages?: Array<{ id?: string }>;
    nextPageToken?: string;
  }>(accessToken, `/messages?${params.toString()}`);

  const ids = (listRes.messages || []).map((m) => String(m.id || '')).filter(Boolean);
  if (ids.length === 0) {
    return { messages: [], nextPageToken: null };
  }

  const details = await Promise.all(
    ids.map((id) =>
      gmailFetchJson<RawGmailMessage>(
        accessToken,
        `/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID`
      )
    )
  );

  return {
    messages: details.map(mapRawMessageToSummary),
    nextPageToken: listRes.nextPageToken || null,
  };
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailFetchJson<RawGmailMessage>(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}?format=full`
  );
  const summary = mapRawMessageToSummary(raw);
  return {
    ...summary,
    bodyText: extractGmailMessageBody(raw.payload) || summary.snippet || '(Empty message body)',
    referencesHeader: getGmailHeader(raw.payload?.headers, 'References'),
  };
}

export async function sendGmailMessage(
  accessToken: string,
  draft: GmailComposeDraft
): Promise<{ id: string; threadId: string }> {
  const raw = buildRawMimeEmail(draft);
  const payload: { raw: string; threadId?: string } = { raw };
  if (draft.threadId) {
    payload.threadId = draft.threadId;
  }
  return gmailFetchJson<{ id: string; threadId: string }>(accessToken, '/messages/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function saveGmailDraft(
  accessToken: string,
  draft: GmailComposeDraft
): Promise<{ id: string }> {
  const raw = buildRawMimeEmail(draft);
  const message: { raw: string; threadId?: string } = { raw };
  if (draft.threadId) {
    message.threadId = draft.threadId;
  }
  return gmailFetchJson<{ id: string }>(accessToken, '/drafts', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export async function modifyGmailMessageLabels(
  accessToken: string,
  messageId: string,
  changes: { addLabelIds?: string[]; removeLabelIds?: string[] }
): Promise<void> {
  await gmailFetchJson(
    accessToken,
    `/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      body: JSON.stringify(changes),
    }
  );
}

export async function trashGmailMessage(accessToken: string, messageId: string): Promise<void> {
  await gmailFetchJson(accessToken, `/messages/${encodeURIComponent(messageId)}/trash`, {
    method: 'POST',
  });
}

export async function deleteGmailMessagePermanently(
  accessToken: string,
  messageId: string
): Promise<void> {
  await gmailFetchJson(accessToken, `/messages/${encodeURIComponent(messageId)}`, {
    method: 'DELETE',
  });
}

export async function createGmailLabel(
  accessToken: string,
  name: string
): Promise<GmailLabelItem> {
  const res = await gmailFetchJson<{ id: string; name: string }>(accessToken, '/labels', {
    method: 'POST',
    body: JSON.stringify({
      name: name.trim(),
      labelListVisibility: 'labelShow',
      messageListVisibility: 'show',
    }),
  });
  return {
    id: res.id,
    name: res.name,
    type: 'user',
  };
}
