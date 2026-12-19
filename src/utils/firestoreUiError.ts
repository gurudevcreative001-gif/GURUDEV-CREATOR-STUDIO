import { BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase.ts';

/**
 * Extracts a clean, user-readable error message from thrown Firestore / Storage / network errors,
 * including JSON-serialized `FirestoreErrorInfo` payloads thrown by `handleFirestoreError`.
 */
export function formatFirestoreUiError(
  error: unknown,
  fallback = 'Operation failed. Please try again.'
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  let extracted = trimmed;
  let pathHint = '';

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        extracted = parsed.error.trim();
      }
      if (typeof parsed.path === 'string' && parsed.path.trim()) {
        pathHint = parsed.path.trim();
      }
    } catch {
      // Keep original message when payload is not JSON
    }
  }

  if (/missing or insufficient permissions|permission-denied/i.test(extracted)) {
    const scopeText = pathHint ? ` (${pathHint})` : '';
    return `Firestore permission denied${scopeText}. Sign in with the verified Admin account (${BOOTSTRAPPED_ADMIN_EMAIL}) and try again.`;
  }

  if (/unavailable|network|failed-precondition|offline/i.test(extracted)) {
    return 'Network or Firestore connection issue. Check your internet connection and retry.';
  }

  return extracted || fallback;
}
