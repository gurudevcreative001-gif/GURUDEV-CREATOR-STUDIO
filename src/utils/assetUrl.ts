function isValidDataAssetUri(uri: string): boolean {
  const base64Marker = ';base64,';
  const markerIdx = uri.indexOf(base64Marker);
  if (markerIdx === -1) {
    // Allow non-base64 data URIs (e.g. utf8 inline SVG) as long as they have content after the comma
    const commaIdx = uri.indexOf(',');
    return commaIdx > 5 && uri.length > commaIdx + 1;
  }

  const header = uri.slice(0, markerIdx).toLowerCase();
  const payload = uri.slice(markerIdx + base64Marker.length);
  if (
    payload.length < 4 ||
    payload.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)
  ) {
    return false;
  }

  // Detect truncated WebP data URIs (where RIFF header declares more bytes than exist in the payload)
  if (header === 'data:image/webp' && typeof atob === 'function') {
    try {
      const sample = atob(payload.slice(0, 16));
      if (
        sample.length >= 12 &&
        sample.slice(0, 4) === 'RIFF' &&
        sample.slice(8, 12) === 'WEBP'
      ) {
        const riffSize =
          (sample.charCodeAt(4) & 0xff) |
          ((sample.charCodeAt(5) & 0xff) << 8) |
          ((sample.charCodeAt(6) & 0xff) << 16) |
          ((sample.charCodeAt(7) & 0xff) << 24);
        const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
        const actualBytes = Math.floor((payload.length * 3) / 4) - padding;
        if (riffSize > 0 && actualBytes < riffSize + 8) {
          return false;
        }
      }
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Resolves static and uploaded asset URLs so they resolve properly across all deployment targets:
 * - GitHub Pages subfolder repositories (e.g. https://username.github.io/repo-name/)
 * - Custom root domains (e.g. https://gurudevdesigns.in/)
 * - Local development and Cloud Run environments
 */
export function resolveAssetUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('data:')) {
    return isValidDataAssetUri(trimmed) ? trimmed : '';
  }

  // Preserve absolute URLs, blob URLs, and protocol-relative URLs
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('//')
  ) {
    return trimmed;
  }

  // If already relative (e.g., ./assets/... or assets/...), leave as is
  if (trimmed.startsWith('./')) {
    return trimmed;
  }

  // Uploaded media files served by Express should always stay root-anchored
  if (trimmed.startsWith('/media/')) {
    return trimmed;
  }

  // If path starts with root slash (e.g., /assets/... or /src/assets/...),
  // convert to relative path so it loads inside GitHub Pages repository subpaths
  if (trimmed.startsWith('/')) {
    return `./${trimmed.slice(1)}`;
  }

  return `./${trimmed}`;
}

/**
 * Resolves a primary asset URL and falls back to a secondary asset URL when the
 * primary URL is empty, whitespace, or invalid/truncated (e.g. broken data URI).
 */
export function resolveAssetUrlWithFallback(
  primaryUrl?: string | null,
  fallbackUrl?: string | null
): string {
  return resolveAssetUrl(primaryUrl) || resolveAssetUrl(fallbackUrl);
}

