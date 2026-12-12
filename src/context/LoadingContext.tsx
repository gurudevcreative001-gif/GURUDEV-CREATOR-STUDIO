import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  clearExpiredLoadingEntries,
  createInitialLoadingSnapshot,
  pushLoadingEntry,
  removeLoadingEntry,
  type LoadingSnapshot,
} from '../utils/loadingTracker';

interface LoadingContextValue {
  isLoading: boolean;
  activeCount: number;
  activeMessage: string;
  startLoading: (message?: string, customId?: string) => string;
  stopLoading: (id: string) => void;
  withLoading: <T>(task: () => Promise<T>, message?: string) => Promise<T>;
  trackedFetch: (
    input: RequestInfo | URL,
    init?: RequestInit,
    message?: string,
  ) => Promise<Response>;
}

const LoadingContext = createContext<LoadingContextValue>({
  isLoading: false,
  activeCount: 0,
  activeMessage: '',
  startLoading: () => '',
  stopLoading: () => {},
  withLoading: async (task) => task(),
  trackedFetch: (input, init) => fetch(input, init),
});

export const LoadingProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [snapshot, setSnapshot] = useState<LoadingSnapshot>(() =>
    createInitialLoadingSnapshot(),
  );
  const seqRef = useRef(0);

  const startLoading = useCallback((message?: string, customId?: string): string => {
    seqRef.current += 1;
    const id = customId?.trim() || `req_${seqRef.current}_${Date.now()}`;
    setSnapshot((prev) => pushLoadingEntry(prev, id, message));
    return id;
  }, []);

  const stopLoading = useCallback((id: string) => {
    if (!id) return;
    setSnapshot((prev) => removeLoadingEntry(prev, id));
  }, []);

  const withLoading = useCallback(
    async <T,>(task: () => Promise<T>, message?: string): Promise<T> => {
      const id = startLoading(message);
      try {
        return await task();
      } finally {
        stopLoading(id);
      }
    },
    [startLoading, stopLoading],
  );

  const trackedFetch = useCallback(
    async (
      input: RequestInfo | URL,
      init?: RequestInit,
      message?: string,
    ): Promise<Response> => {
      return withLoading(() => fetch(input, init), message);
    },
    [withLoading],
  );

  // Safety sweep so stalled requests never leave an infinite floating indicator
  useEffect(() => {
    if (!snapshot.isLoading) return undefined;
    const timer = window.setInterval(() => {
      setSnapshot((prev) => clearExpiredLoadingEntries(prev, 25000));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [snapshot.isLoading]);

  const value = useMemo<LoadingContextValue>(
    () => ({
      isLoading: snapshot.isLoading,
      activeCount: snapshot.count,
      activeMessage: snapshot.currentMessage,
      startLoading,
      stopLoading,
      withLoading,
      trackedFetch,
    }),
    [snapshot, startLoading, stopLoading, withLoading, trackedFetch],
  );

  return (
    <LoadingContext.Provider value={value}>{children}</LoadingContext.Provider>
  );
};

export function useLoading(): LoadingContextValue {
  return useContext(LoadingContext);
}
