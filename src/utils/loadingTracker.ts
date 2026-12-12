export interface LoadingEntry {
  id: string;
  message?: string;
  startedAt: number;
}

export interface LoadingSnapshot {
  entries: LoadingEntry[];
  count: number;
  isLoading: boolean;
  currentMessage: string;
}

export function createInitialLoadingSnapshot(): LoadingSnapshot {
  return {
    entries: [],
    count: 0,
    isLoading: false,
    currentMessage: '',
  };
}

export function pushLoadingEntry(
  snapshot: LoadingSnapshot,
  id: string,
  message?: string,
  now: number = Date.now(),
): LoadingSnapshot {
  const cleanId = id.trim() || `load_${now}`;
  const filtered = snapshot.entries.filter((item) => item.id !== cleanId);
  const nextEntries: LoadingEntry[] = [
    ...filtered,
    {
      id: cleanId,
      message: message?.trim() || undefined,
      startedAt: now,
    },
  ];
  return deriveLoadingSnapshot(nextEntries);
}

export function removeLoadingEntry(
  snapshot: LoadingSnapshot,
  id: string,
): LoadingSnapshot {
  const nextEntries = snapshot.entries.filter((item) => item.id !== id);
  if (nextEntries.length === snapshot.entries.length) {
    return snapshot;
  }
  return deriveLoadingSnapshot(nextEntries);
}

export function clearExpiredLoadingEntries(
  snapshot: LoadingSnapshot,
  maxAgeMs: number = 30000,
  now: number = Date.now(),
): LoadingSnapshot {
  const nextEntries = snapshot.entries.filter(
    (item) => now - item.startedAt < maxAgeMs,
  );
  if (nextEntries.length === snapshot.entries.length) {
    return snapshot;
  }
  return deriveLoadingSnapshot(nextEntries);
}

function deriveLoadingSnapshot(entries: LoadingEntry[]): LoadingSnapshot {
  let latestMessage = '';
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i].message) {
      latestMessage = entries[i].message || '';
      break;
    }
  }
  return {
    entries,
    count: entries.length,
    isLoading: entries.length > 0,
    currentMessage: latestMessage,
  };
}
