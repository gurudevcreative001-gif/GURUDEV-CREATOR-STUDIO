import { deleteObject, ref } from 'firebase/storage';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, storage } from '../lib/firebase';
import { uploadFileWithProgress } from '../services/firebaseService';
import { resolveAssetUrl } from './assetUrl';
import { validateCustomFontFile } from './customFontUtils';
import { detectFontFormatFromName, getFontMimeType } from './fontEmojiUtils';

export type AdminMediaFolder =
  | 'banner'
  | 'slider'
  | 'gallery'
  | 'demo-gallery'
  | 'brand'
  | 'qr'
  | 'sections'
  | 'categories'
  | 'owner'
  | 'services'
  | 'service-logos'
  | 'menu-icons'
  | 'icons'
  | 'website-bg'
  | 'offers'
  | 'fonts';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_VIDEO_MIME_TYPES = new Set(['video/mp4']);

export interface UploadMediaResponse {
  url: string;
  storage: 'firebase' | 'r2' | 'local';
  mediaType?: 'photo' | 'video';
  folder?: string;
  filename?: string;
  objectKey?: string;
  mime?: string;
  bytes?: number;
  uploadedAt?: string;
}

export interface R2ProbeStatus {
  ok: boolean;
  endpointUrl: string | null;
  region: string;
  bucketName: string | null;
  message: string;
  errorCode?: string;
}

export interface MediaStorageStatus {
  configured: boolean;
  storageMode: 'firebase' | 'r2' | 'local';
  missingFields: string[];
  r2Host: string | null;
  endpointUrl?: string | null;
  region?: string;
  bucketName?: string | null;
  publicUrl: string | null;
  warnings: string[];
  probe?: R2ProbeStatus | null;
}

export interface BatchUploadItemState {
  id: string;
  file: File;
  fileName: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  url?: string;
  error?: string;
}

export function buildApiUrl(routePath: string): string {
  const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const baseUrl = String(env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  return baseUrl ? `${baseUrl}${cleanPath}` : cleanPath;
}

const ALLOWED_LOGO_MIME_TYPES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
]);

export function validateImageFileForUpload(file: File): string | null {
  if (!file) return 'Please select a photo file.';
  if (file.size === 0) return 'Selected photo file is empty.';
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Photo is larger than 15 MB. Please choose a smaller image or compress it.';
  }
  const type = (file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g|webp|gif)$/i.test(file.name || '');
  if (type && !ALLOWED_MIME_TYPES.has(type) && !extOk) {
    return 'Only PNG, JPG, JPEG, WEBP, and GIF photos are supported.';
  }
  if (!type && !extOk) {
    return 'Only PNG, JPG, JPEG, WEBP, and GIF photos are supported.';
  }
  return null;
}

export function validateCategoryLogoFile(file: File): string | null {
  if (!file) return 'Please select a logo image file.';
  if (file.size === 0) return 'Selected logo file is empty.';
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Logo image is larger than 15 MB. Please choose a smaller file.';
  }
  const type = (file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g|webp)$/i.test(file.name || '');
  if (type && !ALLOWED_LOGO_MIME_TYPES.has(type) && !extOk) {
    return 'Please select a valid PNG, JPG, JPEG, or WEBP logo image.';
  }
  if (!type && !extOk) {
    return 'Please select a valid PNG, JPG, JPEG, or WEBP logo image.';
  }
  return null;
}

const ALLOWED_ICON_MIME_TYPES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
  'image/svg+xml',
]);

export function validateIconAssetFile(file: File): string | null {
  if (!file) return 'Please select an icon file.';
  if (file.size === 0) return 'Selected icon file is empty.';
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Icon file is larger than 15 MB. Please choose a smaller file.';
  }
  const type = (file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g|webp|svg)$/i.test(file.name || '');
  if (type && !ALLOWED_ICON_MIME_TYPES.has(type) && !extOk) {
    return 'Only PNG, JPG, JPEG, WebP, and SVG icons are supported.';
  }
  if (!type && !extOk) {
    return 'Only PNG, JPG, JPEG, WebP, and SVG icons are supported.';
  }
  return null;
}

function isSvgAssetFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  return type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
}

export function validateVideoFileForUpload(file: File): string | null {
  if (!file) return 'Please select an MP4 video file.';
  if (file.size === 0) return 'Selected video file is empty.';
  if (file.size > MAX_VIDEO_BYTES) {
    return 'MP4 video is larger than 50 MB. Please compress or trim the video before uploading.';
  }
  const type = (file.type || '').toLowerCase();
  const extOk = /\.mp4$/i.test(file.name || '');
  if ((type && !ALLOWED_VIDEO_MIME_TYPES.has(type)) || (!type && !extOk)) {
    return 'Only MP4 video files are supported.';
  }
  return null;
}

export function getDefaultMaxWidthForFolder(folder: AdminMediaFolder): number {
  if (
    folder === 'brand' ||
    folder === 'categories' ||
    folder === 'service-logos' ||
    folder === 'menu-icons' ||
    folder === 'icons'
  ) {
    return folder === 'icons' ? 512 : 1024;
  }
  if (folder === 'website-bg') {
    return 1920;
  }
  if (folder === 'services' || folder === 'qr') {
    return 900;
  }
  if (folder === 'owner') {
    return 1000;
  }
  return 1600;
}

export function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight = maxWidth
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width || 1));
  const safeH = Math.max(1, Math.round(height || 1));
  const safeMaxW = Math.max(64, Math.round(maxWidth || 1600));
  const safeMaxH = Math.max(64, Math.round(maxHeight || safeMaxW));

  const scale = Math.min(1, safeMaxW / safeW, safeMaxH / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function buildUniqueStorageFileName(
  originalName: string,
  fallbackExt = 'webp'
): string {
  const raw = String(originalName || '').trim();
  const lastDot = raw.lastIndexOf('.');
  const rawBase = lastDot > 0 ? raw.slice(0, lastDot) : raw || 'media';
  const rawExt = lastDot > 0 ? raw.slice(lastDot + 1) : fallbackExt;
  const safeBase =
    rawBase
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'media';
  const safeExt =
    rawExt.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 8) || fallbackExt;

  const uniquePrefix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${uniquePrefix}_${safeBase}.${safeExt}`.slice(0, 140);
}

export function dedupeSelectedFiles<T extends Pick<File, 'name' | 'size' | 'lastModified'>>(
  files: Iterable<T>
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const file of files) {
    if (!file) continue;
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(file);
    }
  }
  return unique;
}

export function formatStorageUploadError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lowerMsg = msg.toLowerCase();

  if (code === 'storage/unauthorized' || lowerMsg.includes('storage/unauthorized')) {
    return `Permission denied in Firebase Storage. Sign in as verified owner ${BOOTSTRAPPED_ADMIN_EMAIL} and ensure Storage rules are deployed.`;
  }
  if (code === 'storage/unauthenticated' || lowerMsg.includes('storage/unauthenticated')) {
    return 'Authentication expired. Please sign in again and retry upload.';
  }
  if (code === 'storage/bucket-not-found' || lowerMsg.includes('storage/bucket-not-found')) {
    return 'Firebase Storage bucket is unavailable. Using studio server storage failed — please retry.';
  }
  if (code === 'storage/canceled' || lowerMsg.includes('storage/canceled')) {
    return 'Upload was canceled. Tap Retry to upload again.';
  }
  if (code === 'storage/retry-limit-exceeded' || lowerMsg.includes('retry-limit-exceeded')) {
    return 'Network interrupted during upload. Check your internet connection and tap Retry.';
  }
  if (code === 'storage/quota-exceeded' || lowerMsg.includes('quota-exceeded')) {
    return 'Firebase Storage quota reached. Please free space or upgrade Storage plan.';
  }
  if (
    lowerMsg.includes('ssl/tls alert handshake failure') ||
    lowerMsg.includes('handshake failed') ||
    lowerMsg.includes('ssl alert number 40') ||
    lowerMsg.includes('eproto')
  ) {
    return msg || 'Cloudflare R2 SSL/TLS handshake failed. Verify Account ID and endpoint format, then tap Retry.';
  }
  return msg || 'Upload failed. Please check connection and tap Retry.';
}

let cachedWebpSupport: boolean | null = null;
function supportsWebpEncoding(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') return false;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 2;
    testCanvas.height = 2;
    const dataUrl = testCanvas.toDataURL('image/webp');
    cachedWebpSupport = dataUrl.startsWith('data:image/webp');
    return cachedWebpSupport;
  } catch {
    cachedWebpSupport = false;
    return false;
  }
}

async function decodeImageForCanvas(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // Ignore close errors
        }
      },
    };
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objectUrl;
  });
}

export async function compressAndOptimizeImage(
  file: File,
  maxWidth = 1600,
  quality = 0.84,
  preserveTransparentPng = false
): Promise<File> {
  if (
    !file ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml' ||
    /\.svg$/i.test(file.name || '') ||
    file.type === 'video/mp4'
  ) {
    return file;
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }
  const isPngOrWebp =
    file.type === 'image/png' || file.type === 'image/x-png' || file.type === 'image/webp';
  if (preserveTransparentPng && isPngOrWebp && file.size > 0 && file.size <= 1200 * 1024) {
    return file;
  }
  // Skip tiny already-compressed files (<45 KB) unless non-web format
  if (
    file.size > 0 &&
    file.size <= 45 * 1024 &&
    (file.type === 'image/webp' || file.type === 'image/jpeg' || file.type === 'image/png')
  ) {
    return file;
  }

  const optimizeTask = (async (): Promise<File> => {
    let decoded: Awaited<ReturnType<typeof decodeImageForCanvas>> | null = null;
    try {
      decoded = await decodeImageForCanvas(file);
      const { width, height } = computeTargetDimensions(decoded.width, decoded.height, maxWidth);

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(decoded.source, 0, 0, width, height);

      const useWebp = supportsWebpEncoding();
      const targetMime = useWebp
        ? 'image/webp'
        : file.type === 'image/png'
          ? 'image/png'
          : 'image/jpeg';
      const targetExt = useWebp ? 'webp' : targetMime === 'image/png' ? 'png' : 'jpg';

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((out) => resolve(out), targetMime, quality);
      });
      if (!blob) return file;

      const baseName = (file.name || 'image').replace(/\.[^/.]+$/, '');
      const optimized = new File([blob], `${baseName}.${targetExt}`, {
        type: targetMime,
        lastModified: Date.now(),
      });

      const wasResized = width < decoded.width || height < decoded.height;
      if (wasResized || optimized.size < file.size) {
        return optimized.size <= file.size * 1.1 ? optimized : file;
      }
      return file;
    } catch {
      return file;
    } finally {
      decoded?.cleanup();
    }
  })();

  const timeoutFallback = new Promise<File>((resolve) => {
    window.setTimeout(() => resolve(file), 8000);
  });

  return Promise.race([optimizeTask, timeoutFallback]);
}

export function preloadAndVerifyImageUrl(url: string, timeoutMs = 15000): Promise<boolean> {
  const resolved = resolveAssetUrl(url);
  if (!resolved) return Promise.resolve(false);
  if (typeof Image === 'undefined') return Promise.resolve(true);

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = resolved;
  });
}

let cachedFirebaseBucketAvailable: boolean | null = null;
let pendingFirebaseBucketProbe: Promise<boolean> | null = null;

export function resetFirebaseBucketProbeCacheForTest(): void {
  cachedFirebaseBucketAvailable = null;
  pendingFirebaseBucketProbe = null;
}

export async function checkFirebaseStorageBucketAvailable(): Promise<boolean> {
  if (cachedFirebaseBucketAvailable !== null) {
    return cachedFirebaseBucketAvailable;
  }
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return false;
  }
  const bucket = String(storage?.app?.options?.storageBucket || '').trim();
  if (!bucket) {
    cachedFirebaseBucketAvailable = false;
    return false;
  }
  if (pendingFirebaseBucketProbe) {
    return pendingFirebaseBucketProbe;
  }

  pendingFirebaseBucketProbe = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 3000) : null;
    try {
      const resp = await fetch(
        `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
        {
          method: 'GET',
          signal: controller?.signal,
        }
      );
      if (resp.status === 404) {
        cachedFirebaseBucketAvailable = false;
        return false;
      }
      if (resp.ok || resp.status === 401 || resp.status === 403) {
        cachedFirebaseBucketAvailable = true;
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      pendingFirebaseBucketProbe = null;
    }
  })();

  return pendingFirebaseBucketProbe;
}

interface ServerUploadResult {
  url: string;
  storage: 'r2' | 'local';
  folder?: string;
  filename?: string;
  objectKey?: string;
  mime?: string;
  bytes?: number;
  uploadedAt?: string;
}

interface RawServerUploadPayload {
  url?: string;
  storage?: string;
  folder?: string;
  filename?: string;
  objectKey?: string;
  mime?: string;
  bytes?: number;
  uploadedAt?: string;
  error?: string;
}

async function uploadBinaryViaServerEndpoint(params: {
  endpointPath: string;
  file: File;
  folder?: AdminMediaFolder;
  authToken?: string;
  onProgress?: (percent: number) => void;
}): Promise<ServerUploadResult> {
  const { endpointPath, file, folder, authToken, onProgress } = params;
  const targetUrl = buildApiUrl(endpointPath);
  const contentType = (file.type || '').trim() || 'application/octet-stream';

  if (typeof XMLHttpRequest === 'undefined') {
    const headers: Record<string, string> = {
      'Content-Type': contentType,
    };
    if (folder) headers['X-Media-Folder'] = folder;
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const resp = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: file,
    });
    const data = (await resp.json().catch(() => ({}))) as RawServerUploadPayload;
    if (!resp.ok || !data.url) {
      throw new Error(data.error || `Server media upload failed (${resp.status}).`);
    }
    onProgress?.(100);
    return {
      url: data.url,
      storage: data.storage === 'r2' ? 'r2' : 'local',
      folder: data.folder,
      filename: data.filename,
      objectKey: data.objectKey,
      mime: data.mime,
      bytes: data.bytes,
      uploadedAt: data.uploadedAt,
    };
  }

  return new Promise<ServerUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', targetUrl, true);
    xhr.timeout = 60000;
    xhr.setRequestHeader('Content-Type', contentType);
    if (folder) {
      xhr.setRequestHeader('X-Media-Folder', folder);
    }
    if (authToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (!evt.lengthComputable || evt.total <= 0) return;
      const pct = Math.min(98, Math.max(22, Math.round(20 + (evt.loaded / evt.total) * 78)));
      onProgress?.(pct);
    };

    xhr.onload = () => {
      let data: RawServerUploadPayload = {};
      try {
        data = JSON.parse(xhr.responseText || '{}') as RawServerUploadPayload;
      } catch {
        // ignore JSON parse error
      }
      if (xhr.status >= 200 && xhr.status < 300 && data.url) {
        onProgress?.(100);
        resolve({
          url: data.url,
          storage: data.storage === 'r2' ? 'r2' : 'local',
          folder: data.folder,
          filename: data.filename,
          objectKey: data.objectKey,
          mime: data.mime,
          bytes: data.bytes,
          uploadedAt: data.uploadedAt,
        });
      } else {
        reject(new Error(data.error || `Server media upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network interrupted during upload. Check your internet connection and tap Retry.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Media upload timed out. Please check your connection and tap Retry.'));
    };

    xhr.send(file);
  });
}

function isCanceledStorageError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return code === 'storage/canceled' || msg.includes('storage/canceled');
}

export async function fetchAdminMediaStorageStatus(probe = false): Promise<MediaStorageStatus> {
  if (typeof window !== 'undefined' && auth.currentUser && auth.currentUser.emailVerified) {
    const firebaseReady = await checkFirebaseStorageBucketAvailable();
    if (firebaseReady) {
      return {
        configured: true,
        storageMode: 'firebase',
        missingFields: [],
        r2Host: null,
        endpointUrl: null,
        publicUrl: null,
        warnings: [],
        probe: null,
      };
    }

    try {
      const idToken = await auth.currentUser.getIdToken();
      const statusUrl = buildApiUrl(
        probe ? '/api/admin/media/status?probe=1' : '/api/admin/media/status'
      );
      const resp = await fetch(statusUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (resp.ok) {
        const data = (await resp.json()) as Partial<MediaStorageStatus>;
        return {
          configured: Boolean(data.configured),
          storageMode: data.storageMode === 'r2' ? 'r2' : 'local',
          missingFields: Array.isArray(data.missingFields) ? data.missingFields : [],
          r2Host: typeof data.r2Host === 'string' ? data.r2Host : null,
          endpointUrl: typeof data.endpointUrl === 'string' ? data.endpointUrl : null,
          region: typeof data.region === 'string' ? data.region : 'auto',
          bucketName: typeof data.bucketName === 'string' ? data.bucketName : null,
          publicUrl: typeof data.publicUrl === 'string' ? data.publicUrl : null,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
          probe: data.probe && typeof data.probe === 'object' ? data.probe : null,
        };
      }
    } catch {
      // Fall through to safe local descriptor
    }
  }

  return {
    configured: false,
    storageMode: 'local',
    missingFields: [],
    r2Host: null,
    endpointUrl: null,
    publicUrl: null,
    warnings: [],
    probe: null,
  };
}

export function appendCacheBustVersion(rawUrl: string, version = Date.now()): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  const cleanVer = String(Math.max(1, Math.round(version)));
  if (/[?&]v=[^&]*/i.test(trimmed)) {
    return trimmed.replace(/([?&])v=[^&]*/i, `$1v=${cleanVer}`);
  }
  return trimmed.includes('?') ? `${trimmed}&v=${cleanVer}` : `${trimmed}?v=${cleanVer}`;
}

export async function uploadAdminWebsiteMedia(params: {
  file: File;
  folder: AdminMediaFolder;
  kind?: 'photo' | 'video' | 'auto';
  maxWidth?: number;
  onProgress?: (percent: number) => void;
}): Promise<UploadMediaResponse> {
  const { file, folder, kind = 'auto', maxWidth, onProgress } = params;
  const isVideo =
    kind === 'video' ||
    (kind === 'auto' &&
      ((file.type || '').toLowerCase() === 'video/mp4' || /\.mp4$/i.test(file.name || '')));

  const validationError = isVideo
    ? validateVideoFileForUpload(file)
    : folder === 'icons'
      ? validateIconAssetFile(file)
      : folder === 'categories' || folder === 'service-logos' || folder === 'menu-icons'
        ? validateCategoryLogoFile(file)
        : validateImageFileForUpload(file);
  if (validationError) {
    throw new Error(validationError);
  }

  onProgress?.(5);

  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error(
      `Sign in with verified owner account ${BOOTSTRAPPED_ADMIN_EMAIL} before uploading media.`
    );
  }

  const targetWidth = maxWidth ?? getDefaultMaxWidthForFolder(folder);
  const isLogoFolder =
    folder === 'brand' ||
    folder === 'categories' ||
    folder === 'service-logos' ||
    folder === 'menu-icons' ||
    folder === 'icons';
  const isSvg = isSvgAssetFile(file);
  onProgress?.(12);
  const processedFile =
    isVideo || isSvg
      ? file
      : await compressAndOptimizeImage(
          file,
          targetWidth,
          isLogoFolder ? 0.94 : 0.88,
          isLogoFolder
        );
  onProgress?.(20);

  const bucketReady = await checkFirebaseStorageBucketAvailable();
  if (bucketReady) {
    try {
      const uniqueName = buildUniqueStorageFileName(
        processedFile.name || `upload.${isVideo ? 'mp4' : 'webp'}`,
        isVideo ? 'mp4' : 'webp'
      );
      const storagePath = `public-assets/${folder}/${uniqueName}`;

      const fbUrl = await uploadFileWithProgress(processedFile, storagePath, (pct) => {
        const mapped = pct >= 100 ? 100 : Math.min(99, Math.max(20, Math.round(20 + pct * 0.8)));
        onProgress?.(mapped);
      });

      if (fbUrl && (fbUrl.startsWith('https://') || fbUrl.startsWith('http://'))) {
        onProgress?.(100);
        return {
          url: isVideo ? fbUrl : appendCacheBustVersion(fbUrl),
          storage: 'firebase',
          mediaType: isVideo ? 'video' : 'photo',
        };
      }
    } catch (err) {
      if (isCanceledStorageError(err)) {
        throw new Error(formatStorageUploadError(err));
      }
      console.warn('[mediaUpload] Firebase Storage upload failed, falling back to server storage:', err);
    }
  }

  try {
    const idToken = await currentUser.getIdToken();
    const serverRes = await uploadBinaryViaServerEndpoint({
      endpointPath: '/api/admin/media/upload',
      file: processedFile,
      folder,
      authToken: idToken,
      onProgress,
    });

    onProgress?.(100);
    return {
      url: isVideo ? serverRes.url : appendCacheBustVersion(serverRes.url),
      storage: serverRes.storage,
      mediaType: isVideo ? 'video' : 'photo',
      folder: serverRes.folder,
      filename: serverRes.filename,
      objectKey: serverRes.objectKey,
      mime: serverRes.mime,
      bytes: serverRes.bytes,
      uploadedAt: serverRes.uploadedAt,
    };
  } catch (err) {
    console.error('[mediaUpload] Admin upload failed:', err);
    throw new Error(formatStorageUploadError(err));
  }
}

export async function uploadAdminWebsitePhoto(params: {
  file: File;
  folder: AdminMediaFolder;
  maxWidth?: number;
  onProgress?: (percent: number) => void;
}): Promise<UploadMediaResponse> {
  return uploadAdminWebsiteMedia({
    ...params,
    kind: 'photo',
  });
}

export async function uploadAdminCustomFont(params: {
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<UploadMediaResponse> {
  const { file, onProgress } = params;
  const validationError = validateCustomFontFile(file);
  if (validationError) {
    throw new Error(validationError);
  }
  const format = detectFontFormatFromName(file.name);
  if (!format) {
    throw new Error('Unsupported format. Please select a .ttf, .otf, .woff, or .woff2 font file.');
  }

  onProgress?.(5);

  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error(
      `Sign in with verified owner account ${BOOTSTRAPPED_ADMIN_EMAIL} before uploading custom fonts.`
    );
  }

  const mimeType = getFontMimeType(format);
  const uploadFile =
    file.type && file.type.startsWith('font/')
      ? file
      : new File([file], file.name, { type: mimeType });

  onProgress?.(15);

  const bucketReady = await checkFirebaseStorageBucketAvailable();
  if (bucketReady) {
    try {
      const uniqueName = buildUniqueStorageFileName(uploadFile.name || `font.${format}`, format);
      const storagePath = `public-assets/fonts/${uniqueName}`;
      const fbUrl = await uploadFileWithProgress(uploadFile, storagePath, (pct) => {
        const mapped = pct >= 100 ? 100 : Math.min(99, Math.max(18, Math.round(18 + pct * 0.82)));
        onProgress?.(mapped);
      });
      if (fbUrl && (fbUrl.startsWith('https://') || fbUrl.startsWith('http://'))) {
        onProgress?.(100);
        return {
          url: fbUrl,
          storage: 'firebase',
          folder: 'fonts',
          filename: uniqueName,
          mime: mimeType,
          bytes: uploadFile.size,
          uploadedAt: new Date().toISOString(),
        };
      }
    } catch (err) {
      if (isCanceledStorageError(err)) {
        throw new Error(formatStorageUploadError(err));
      }
      console.warn('[mediaUpload] Firebase Storage font upload failed, falling back to server storage:', err);
    }
  }

  try {
    const idToken = await currentUser.getIdToken();
    const serverRes = await uploadBinaryViaServerEndpoint({
      endpointPath: '/api/admin/media/upload',
      file: uploadFile,
      folder: 'fonts',
      authToken: idToken,
      onProgress,
    });
    onProgress?.(100);
    return {
      url: serverRes.url,
      storage: serverRes.storage,
      folder: serverRes.folder || 'fonts',
      filename: serverRes.filename,
      objectKey: serverRes.objectKey,
      mime: serverRes.mime || mimeType,
      bytes: serverRes.bytes ?? uploadFile.size,
      uploadedAt: serverRes.uploadedAt,
    };
  } catch (err) {
    console.error('[mediaUpload] Custom font upload failed:', err);
    throw new Error(formatStorageUploadError(err));
  }
}

export async function uploadCustomerOrderMedia(params: {
  file: File;
  sessionId: string;
  skipCompression?: boolean;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const { file, sessionId, skipCompression = false, onProgress } = params;
  const isPdf = (file.type || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name);
  onProgress?.(3);

  const processedFile =
    isPdf || skipCompression
      ? file
      : await compressAndOptimizeImage(file, 1400, 0.82);
  onProgress?.(10);

  const bucketReady = await checkFirebaseStorageBucketAvailable();
  if (bucketReady) {
    try {
      const uniqueName = buildUniqueStorageFileName(
        processedFile.name || `attachment.${isPdf ? 'pdf' : 'webp'}`,
        isPdf ? 'pdf' : 'webp'
      );
      const storagePath = `order-uploads/${sessionId}/${uniqueName}`;
      const url = await uploadFileWithProgress(processedFile, storagePath, (pct) => {
        onProgress?.(pct >= 100 ? 100 : Math.max(10, pct));
      });
      onProgress?.(100);
      return url;
    } catch (err) {
      if (isCanceledStorageError(err)) {
        throw new Error(formatStorageUploadError(err));
      }
      console.warn('[customerUpload] Firebase Storage failed, falling back to server endpoint:', err);
    }
  }

  try {
    const serverRes = await uploadBinaryViaServerEndpoint({
      endpointPath: '/api/orders/media/upload',
      file: processedFile,
      onProgress,
    });
    onProgress?.(100);
    return serverRes.url;
  } catch (err) {
    console.error('[customerUpload] Customer attachment upload failed:', err);
    throw new Error(formatStorageUploadError(err));
  }
}

export async function uploadMultipleMediaFiles(params: {
  files: File[];
  folder: AdminMediaFolder;
  concurrency?: number;
  onItemUpdate?: (item: BatchUploadItemState) => void;
  onItemSuccess?: (item: BatchUploadItemState) => Promise<void> | void;
}): Promise<BatchUploadItemState[]> {
  const { files, folder, concurrency = 3, onItemUpdate, onItemSuccess } = params;
  const uniqueFiles = dedupeSelectedFiles(files);
  const items: BatchUploadItemState[] = uniqueFiles.map((file, idx) => ({
    id: `batch_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    file,
    fileName: file.name || `Photo ${idx + 1}`,
    progress: 0,
    status: 'queued',
  }));

  items.forEach((item) => onItemUpdate?.({ ...item }));

  let cursor = 0;
  const workerCount = Math.max(1, Math.min(concurrency, items.length));

  const runNext = async (): Promise<void> => {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      item.status = 'uploading';
      item.progress = 2;
      onItemUpdate?.({ ...item });

      try {
        const res = await uploadAdminWebsitePhoto({
          file: item.file,
          folder,
          onProgress: (pct) => {
            item.progress = pct;
            onItemUpdate?.({ ...item });
          },
        });
        item.status = 'done';
        item.progress = 100;
        item.url = res.url;
        onItemUpdate?.({ ...item });
        if (onItemSuccess) {
          await onItemSuccess({ ...item });
        }
      } catch (err) {
        item.status = 'error';
        item.error = formatStorageUploadError(err);
        onItemUpdate?.({ ...item });
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runNext()));
  return items;
}

export interface DeleteMediaResult {
  ok: boolean;
  error?: string;
}

export async function deleteAdminWebsitePhoto(url: string): Promise<DeleteMediaResult> {
  const trimmed = String(url || '').trim();
  if (!trimmed) return { ok: true };

  const isFirebaseUrl =
    trimmed.includes('firebasestorage.googleapis.com') ||
    trimmed.startsWith('gs://') ||
    trimmed.includes('public-assets');

  if (!isFirebaseUrl) {
    if (
      (trimmed.startsWith('/media/') ||
        trimmed.startsWith('https://') ||
        trimmed.startsWith('http://')) &&
      auth.currentUser
    ) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const resp = await fetch(buildApiUrl('/api/admin/media/delete'), {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ url: trimmed }),
        });
        if (resp.ok) {
          return { ok: true };
        }
      } catch {
        // Non-blocking cleanup for server/R2 URLs
      }
    }
    return { ok: true };
  }

  try {
    const fileRef = ref(storage, trimmed);
    await deleteObject(fileRef);
    return { ok: true };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    if (code === 'storage/object-not-found' || code === 'storage/bucket-not-found') {
      return { ok: true };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to remove file from storage.',
    };
  }
}
