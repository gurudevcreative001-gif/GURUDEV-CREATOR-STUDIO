const FIREBASE_BUCKET = 'mercurial-region-hct7q.firebasestorage.app';

/**
 * Validates that a proxied image URL strictly points to this studio's Firebase Storage bucket
 * or explicitly configured public R2 CDN origin (prevents SSRF / open-proxy abuse).
 */
export function isAllowedProxyMediaUrl(
  rawUrl: string,
  extraAllowedOrigins: string[] = []
): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  if (host === 'firebasestorage.googleapis.com') {
    return pathname.startsWith(`/v0/b/${FIREBASE_BUCKET}/`);
  }

  if (host === 'storage.googleapis.com') {
    return pathname.startsWith(`/${FIREBASE_BUCKET}/`);
  }

  for (const originCandidate of extraAllowedOrigins) {
    const cleanCandidate = String(originCandidate || '').trim();
    if (!cleanCandidate) continue;
    try {
      const allowedUrl = new URL(cleanCandidate);
      if (
        allowedUrl.protocol === 'https:' &&
        allowedUrl.origin.toLowerCase() === parsed.origin.toLowerCase()
      ) {
        return true;
      }
    } catch {
      // Ignore malformed env origin
    }
  }

  return false;
}
