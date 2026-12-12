/**
 * Helpers for automatic live website update detection inside WebView & browser
 * without any manual APK version prompt or clearing WebView storage.
 */

export function extractHtmlAssetSignature(html: string): string {
  if (!html) return '';
  const matches: string[] = [];
  const tagRegex = /(?:src|href)=["']([^"']*?(?:\.(?:js|css)|assets\/[^"']+))["']/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(html)) !== null) {
    matches.push(match[1]);
  }
  return matches.sort().join('|');
}

export function shouldReloadForServerBuild(
  initialBuildId: string | null,
  latestBuildId: string | null
): boolean {
  if (!initialBuildId || !latestBuildId) return false;
  return initialBuildId !== latestBuildId;
}

export async function fetchLiveBuildFingerprint(): Promise<string | null> {
  if (typeof window === 'undefined' || !navigator.onLine) return null;

  try {
    const apiRes = await fetch(`/api/version?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { buildId?: string };
      if (typeof data.buildId === 'string' && data.buildId.trim()) {
        return data.buildId.trim();
      }
    }
  } catch {
    // Static hosting fallback below
  }

  try {
    const htmlRes = await fetch(`${window.location.pathname || '/'}?_live=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const sig = extractHtmlAssetSignature(html);
      return sig || null;
    }
  } catch {
    // Offline or unreachable
  }

  return null;
}
