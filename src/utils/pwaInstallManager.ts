/**
 * PWA Installation and Standalone Mode Manager for GURUDEV_DESIGNS
 *
 * Requirements:
 * 1. Strict standalone detection:
 *    - window.matchMedia('(display-mode: standalone)').matches
 *    - navigator.standalone for iOS Safari only
 *    - NEVER use localStorage, sessionStorage, cookies, or assumption flags to decide installed state
 * 2. Shared singleton deferredPrompt listener so prompts are not missed or double-handled
 * 3. Detailed [PWA Debug] console logs for display-mode, navigator.standalone, prompt availability, and events
 * 4. Safe fallback to manual instructions when native prompt is unavailable or already consumed
 */

import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable' | 'error';

// In-memory reference only - never persisted to localStorage/cookies
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null;
const subscribers = new Set<() => void>();

function notifySubscribers(): void {
  subscribers.forEach((callback) => {
    try {
      callback();
    } catch (err) {
      console.error('[PWA Debug] Error notifying subscriber:', err);
    }
  });
}

/**
 * Genuinely detects if the application is currently running as an installed standalone PWA.
 * Strictly adheres to:
 * - window.matchMedia('(display-mode: standalone)').matches
 * - navigator.standalone === true (specifically for iOS Safari)
 *
 * Does NOT check cookies, localStorage, sessionStorage, or user interaction history.
 */
export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    // 1. Standard W3C display-mode check
    const isStandaloneDisplay = Boolean(
      window.matchMedia && window.matchMedia('(display-mode: standalone)').matches
    );

    // 2. iOS Safari standalone check (only valid on iOS devices)
    const userAgent = window.navigator?.userAgent?.toLowerCase() || '';
    const isIOS = /iphone|ipad|ipod/.test(userAgent);
    const isIOSStandalone =
      isIOS &&
      Boolean((window.navigator as unknown as { standalone?: boolean })?.standalone === true);

    return isStandaloneDisplay || isIOSStandalone;
  } catch (err) {
    console.warn('[PWA Debug] Error evaluating standalone status:', err);
    return false;
  }
}

/**
 * Checks if the browser's native beforeinstallprompt event is currently available in memory.
 */
export function isInstallPromptAvailable(): boolean {
  return Boolean(globalDeferredPrompt);
}

/**
 * Comprehensive debug logger outputting current PWA state to browser console.
 */
export function logPwaDebugStatus(context = 'Manual Check'): void {
  if (typeof window === 'undefined') return;

  const isStandalone = isStandaloneApp();
  const mediaStandalone = Boolean(
    window.matchMedia && window.matchMedia('(display-mode: standalone)').matches
  );
  const userAgent = window.navigator?.userAgent?.toLowerCase() || '';
  const isIOS = /iphone|ipad|ipod/.test(userAgent);
  const navStandalone = (window.navigator as unknown as { standalone?: boolean })?.standalone;
  const promptAvailable = Boolean(globalDeferredPrompt);

  console.log(`[PWA Debug] ==========================================`);
  console.log(`[PWA Debug] CONTEXT: ${context}`);
  console.log(`[PWA Debug] 1. display-mode: standalone -> ${mediaStandalone}`);
  console.log(`[PWA Debug] 2. navigator.standalone -> ${navStandalone} (isIOS: ${isIOS})`);
  console.log(`[PWA Debug] 3. isStandaloneApp() -> ${isStandalone}`);
  console.log(`[PWA Debug] 4. beforeinstallprompt available -> ${promptAvailable}`);
  console.log(`[PWA Debug] 5. Running Environment -> ${isStandalone ? 'INSTALLED_STANDALONE' : 'REGULAR_BROWSER'}`);
  console.log(`[PWA Debug] ==========================================`);
}

/**
 * Triggers the native Chrome/Edge install prompt if available.
 * Returns outcome: 'accepted' | 'dismissed' | 'unavailable' | 'error'.
 */
export async function triggerPwaInstall(): Promise<PwaInstallOutcome> {
  logPwaDebugStatus('triggerPwaInstall invoked');

  if (isStandaloneApp()) {
    console.log('[PWA Debug] App is already running in standalone mode.');
    return 'unavailable';
  }

  if (!globalDeferredPrompt) {
    console.log('[PWA Debug] Native beforeinstallprompt is not cached or already consumed.');
    return 'unavailable';
  }

  try {
    const promptEvent = globalDeferredPrompt;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;

    console.log(`[PWA Debug] Native install prompt userChoice outcome: ${choice.outcome}`);

    // The BeforeInstallPromptEvent can only be used once per prompt cycle
    globalDeferredPrompt = null;
    notifySubscribers();

    if (choice.outcome === 'accepted') {
      console.log('[PWA Debug] User accepted the installation prompt.');
      return 'accepted';
    } else {
      console.log('[PWA Debug] User dismissed the installation prompt.');
      return 'dismissed';
    }
  } catch (error) {
    console.error('[PWA Debug] Error triggering native installation prompt:', error);
    globalDeferredPrompt = null;
    notifySubscribers();
    return 'error';
  }
}

// Attach window listeners immediately upon module evaluation in the browser
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Prevent default mini-infobar from appearing on mobile
    e.preventDefault();
    globalDeferredPrompt = e as BeforeInstallPromptEvent;
    console.log('[PWA Debug] beforeinstallprompt event captured and stored in memory.');
    logPwaDebugStatus('beforeinstallprompt event fired');
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null;
    console.log('[PWA Debug] appinstalled event fired by browser! Installation finished.');
    logPwaDebugStatus('appinstalled event fired');
    notifySubscribers();
  });

  // Initial debug log on script execution
  logPwaDebugStatus('Module initialization');
}

/**
 * React hook to reactively subscribe to PWA standalone state and prompt availability.
 */
export function usePwaInstall() {
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneApp());
  const [hasPrompt, setHasPrompt] = useState<boolean>(() => Boolean(globalDeferredPrompt));

  useEffect(() => {
    const handleUpdate = () => {
      setIsStandalone(isStandaloneApp());
      setHasPrompt(Boolean(globalDeferredPrompt));
    };

    subscribers.add(handleUpdate);
    handleUpdate();

    // Listen for display-mode changes (e.g. if opened in windowed then shifted to standalone)
    let mql: MediaQueryList | null = null;
    try {
      if (typeof window !== 'undefined' && window.matchMedia) {
        mql = window.matchMedia('(display-mode: standalone)');
        mql.addEventListener?.('change', handleUpdate);
      }
    } catch {
      // Fallback
    }

    return () => {
      subscribers.delete(handleUpdate);
      mql?.removeEventListener?.('change', handleUpdate);
    };
  }, []);

  return {
    isStandalone,
    hasPrompt,
    triggerInstall: triggerPwaInstall,
    logDebugStatus: logPwaDebugStatus,
  };
}
