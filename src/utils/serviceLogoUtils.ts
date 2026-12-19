import type {
  ServiceCategoryConfig,
  ServiceItem,
  ServiceLogoAdjustment,
  ServiceLogoCrop,
  ServiceLogoRecord,
  ServiceLogoTargetType,
} from '../types/design.ts';

export const MAX_SERVICE_LOGO_BYTES = 15 * 1024 * 1024;
export const ALLOWED_SERVICE_LOGO_MIME_TYPES = new Set([
  'image/png',
  'image/x-png',
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/webp',
]);

export const DEFAULT_SERVICE_LOGO_CROP: ServiceLogoCrop = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

export const DEFAULT_SERVICE_LOGO_ADJUSTMENT: ServiceLogoAdjustment = {
  widthPercent: 84,
  heightPercent: 84,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  aspectLocked: true,
  naturalWidth: 512,
  naturalHeight: 512,
  crop: { ...DEFAULT_SERVICE_LOGO_CROP },
};

const VALID_TARGET_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function clampLogoSizePercent(value: number): number {
  if (!Number.isFinite(value)) return 84;
  return roundTo(Math.max(10, Math.min(160, value)), 1);
}

export function clampLogoZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return roundTo(Math.max(0.4, Math.min(3.0, value)), 2);
}

export function clampLogoOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return roundTo(Math.max(-60, Math.min(60, value)), 1);
}

export function normalizeLogoRotation(value: number): number {
  if (!Number.isFinite(value)) return 0;
  let deg = Math.round(value) % 360;
  if (deg > 180) deg -= 360;
  if (deg < -180) deg += 360;
  return Math.max(-180, Math.min(180, deg));
}

export function clampLogoCrop(raw?: Partial<ServiceLogoCrop> | null): ServiceLogoCrop {
  const rawW = Number(raw?.width);
  const rawH = Number(raw?.height);
  const width = roundTo(
    Math.max(0.05, Math.min(1, Number.isFinite(rawW) ? rawW : 1)),
    4
  );
  const height = roundTo(
    Math.max(0.05, Math.min(1, Number.isFinite(rawH) ? rawH : 1)),
    4
  );
  const rawX = Number(raw?.x);
  const rawY = Number(raw?.y);
  const maxX = Math.max(0, roundTo(1 - width, 4));
  const maxY = Math.max(0, roundTo(1 - height, 4));
  const x = roundTo(Math.max(0, Math.min(maxX, Number.isFinite(rawX) ? rawX : 0)), 4);
  const y = roundTo(Math.max(0, Math.min(maxY, Number.isFinite(rawY) ? rawY : 0)), 4);
  return { x, y, width, height };
}

export function getCroppedAspectRatio(
  naturalWidth: number,
  naturalHeight: number,
  crop: ServiceLogoCrop = DEFAULT_SERVICE_LOGO_CROP
): number {
  const safeW =
    Number.isFinite(naturalWidth) && naturalWidth > 0
      ? Math.max(1, Math.min(10000, naturalWidth))
      : 512;
  const safeH =
    Number.isFinite(naturalHeight) && naturalHeight > 0
      ? Math.max(1, Math.min(10000, naturalHeight))
      : 512;
  const safeCrop = clampLogoCrop(crop);
  const ratio = (safeW * safeCrop.width) / Math.max(1, safeH * safeCrop.height);
  return Math.max(0.1, Math.min(10, ratio));
}

export function fitDimensionsToAspectRatio(
  basePercent: number,
  naturalWidth: number,
  naturalHeight: number,
  crop: ServiceLogoCrop = DEFAULT_SERVICE_LOGO_CROP
): { widthPercent: number; heightPercent: number } {
  const safeBase = clampLogoSizePercent(basePercent);
  const ratio = getCroppedAspectRatio(naturalWidth, naturalHeight, crop);
  if (ratio >= 1) {
    return {
      widthPercent: safeBase,
      heightPercent: clampLogoSizePercent(safeBase / ratio),
    };
  }
  return {
    widthPercent: clampLogoSizePercent(safeBase * ratio),
    heightPercent: safeBase,
  };
}

export function resizeLogoAdjustment(
  adj: ServiceLogoAdjustment,
  deltaPercent: number
): ServiceLogoAdjustment {
  const currentMax = Math.max(adj.widthPercent, adj.heightPercent, 10);
  const nextMax = clampLogoSizePercent(currentMax + deltaPercent);
  if (adj.aspectLocked) {
    const dims = fitDimensionsToAspectRatio(
      nextMax,
      adj.naturalWidth,
      adj.naturalHeight,
      adj.crop
    );
    return {
      ...adj,
      widthPercent: dims.widthPercent,
      heightPercent: dims.heightPercent,
    };
  }
  const scale = nextMax / currentMax;
  return {
    ...adj,
    widthPercent: clampLogoSizePercent(adj.widthPercent * scale),
    heightPercent: clampLogoSizePercent(adj.heightPercent * scale),
  };
}

export function updateLogoDimension(
  adj: ServiceLogoAdjustment,
  axis: 'width' | 'height',
  rawValue: number
): ServiceLogoAdjustment {
  const nextVal = clampLogoSizePercent(rawValue);
  if (!adj.aspectLocked) {
    return axis === 'width'
      ? { ...adj, widthPercent: nextVal }
      : { ...adj, heightPercent: nextVal };
  }
  const ratio = getCroppedAspectRatio(adj.naturalWidth, adj.naturalHeight, adj.crop);
  if (axis === 'width') {
    const computedHeight = nextVal / ratio;
    const clampedHeight = clampLogoSizePercent(computedHeight);
    return {
      ...adj,
      widthPercent: nextVal,
      heightPercent: clampedHeight,
    };
  }
  const computedWidth = nextVal * ratio;
  const clampedWidth = clampLogoSizePercent(computedWidth);
  return {
    ...adj,
    widthPercent: clampedWidth,
    heightPercent: nextVal,
  };
}

export function applyLogoCropAndRefit(
  adj: ServiceLogoAdjustment,
  nextCrop: Partial<ServiceLogoCrop>
): ServiceLogoAdjustment {
  const clampedCrop = clampLogoCrop(nextCrop);
  if (!adj.aspectLocked) {
    return { ...adj, crop: clampedCrop };
  }
  const maxSpan = Math.max(adj.widthPercent, adj.heightPercent, 40);
  const dims = fitDimensionsToAspectRatio(
    maxSpan,
    adj.naturalWidth,
    adj.naturalHeight,
    clampedCrop
  );
  return {
    ...adj,
    crop: clampedCrop,
    widthPercent: dims.widthPercent,
    heightPercent: dims.heightPercent,
  };
}

export function nudgeLogoPosition(
  adj: ServiceLogoAdjustment,
  deltaX: number,
  deltaY: number
): ServiceLogoAdjustment {
  return {
    ...adj,
    offsetX: clampLogoOffset(adj.offsetX + deltaX),
    offsetY: clampLogoOffset(adj.offsetY + deltaY),
  };
}

export function stepLogoZoom(adj: ServiceLogoAdjustment, deltaZoom: number): ServiceLogoAdjustment {
  return {
    ...adj,
    zoom: clampLogoZoom(adj.zoom + deltaZoom),
  };
}

export function stepLogoRotation(
  adj: ServiceLogoAdjustment,
  deltaDegrees: number
): ServiceLogoAdjustment {
  return {
    ...adj,
    rotation: normalizeLogoRotation(adj.rotation + deltaDegrees),
  };
}

export function normalizeServiceLogoAdjustment(
  raw?: Partial<ServiceLogoAdjustment> | null
): ServiceLogoAdjustment {
  const crop = clampLogoCrop(raw?.crop);
  const naturalWidth = Math.max(
    1,
    Math.min(10000, Math.round(Number(raw?.naturalWidth) || DEFAULT_SERVICE_LOGO_ADJUSTMENT.naturalWidth))
  );
  const naturalHeight = Math.max(
    1,
    Math.min(10000, Math.round(Number(raw?.naturalHeight) || DEFAULT_SERVICE_LOGO_ADJUSTMENT.naturalHeight))
  );
  return {
    widthPercent: clampLogoSizePercent(
      typeof raw?.widthPercent === 'number'
        ? raw.widthPercent
        : DEFAULT_SERVICE_LOGO_ADJUSTMENT.widthPercent
    ),
    heightPercent: clampLogoSizePercent(
      typeof raw?.heightPercent === 'number'
        ? raw.heightPercent
        : DEFAULT_SERVICE_LOGO_ADJUSTMENT.heightPercent
    ),
    zoom: clampLogoZoom(
      typeof raw?.zoom === 'number' ? raw.zoom : DEFAULT_SERVICE_LOGO_ADJUSTMENT.zoom
    ),
    offsetX: clampLogoOffset(
      typeof raw?.offsetX === 'number' ? raw.offsetX : DEFAULT_SERVICE_LOGO_ADJUSTMENT.offsetX
    ),
    offsetY: clampLogoOffset(
      typeof raw?.offsetY === 'number' ? raw.offsetY : DEFAULT_SERVICE_LOGO_ADJUSTMENT.offsetY
    ),
    rotation: normalizeLogoRotation(
      typeof raw?.rotation === 'number' ? raw.rotation : DEFAULT_SERVICE_LOGO_ADJUSTMENT.rotation
    ),
    aspectLocked:
      typeof raw?.aspectLocked === 'boolean'
        ? raw.aspectLocked
        : DEFAULT_SERVICE_LOGO_ADJUSTMENT.aspectLocked,
    naturalWidth,
    naturalHeight,
    crop,
  };
}

export function normalizeServiceLogoRecord(
  raw: Partial<ServiceLogoRecord> | null | undefined,
  fallbackId = ''
): ServiceLogoRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const targetId = String(raw.targetId || fallbackId || '').trim();
  if (!VALID_TARGET_ID_REGEX.test(targetId)) return null;

  const logoUrl = String(raw.logoUrl || '').trim().slice(0, 1000);
  if (!logoUrl) return null;

  const targetType: ServiceLogoTargetType =
    raw.targetType === 'category' ? 'category' : 'service';
  const serviceName =
    String(raw.serviceName || '').trim().slice(0, 240) || targetId;

  return {
    targetId,
    targetType,
    serviceName,
    logoUrl,
    ...normalizeServiceLogoAdjustment(raw),
    ...(raw.updatedAt !== undefined ? { updatedAt: raw.updatedAt } : {}),
  };
}

export function buildServiceLogoFirestorePayload(
  record: ServiceLogoRecord
): Omit<ServiceLogoRecord, 'updatedAt'> {
  const safeTargetId = String(record.targetId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 128);
  const adj = normalizeServiceLogoAdjustment(record);
  return {
    targetId: safeTargetId,
    targetType: record.targetType === 'category' ? 'category' : 'service',
    serviceName: String(record.serviceName || safeTargetId).trim().slice(0, 240) || safeTargetId,
    logoUrl: String(record.logoUrl || '').trim().slice(0, 1000),
    widthPercent: adj.widthPercent,
    heightPercent: adj.heightPercent,
    zoom: adj.zoom,
    offsetX: adj.offsetX,
    offsetY: adj.offsetY,
    rotation: adj.rotation,
    aspectLocked: adj.aspectLocked,
    naturalWidth: adj.naturalWidth,
    naturalHeight: adj.naturalHeight,
    crop: adj.crop,
  };
}

export function validateServiceLogoFile(file: File | null | undefined): string | null {
  if (!file) {
    return 'કૃપા કરીને લોગો ફાઇલ પસંદ કરો (Please select a logo file).';
  }
  if (file.size === 0) {
    return 'પસંદ કરેલ લોગો ફાઇલ ખાલી છે (Selected logo file is empty).';
  }
  if (file.size > MAX_SERVICE_LOGO_BYTES) {
    return 'લોગો ફાઇલ 15 MB થી નાની હોવી જોઈએ (Logo must be 15 MB or smaller).';
  }
  const mime = (file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g|webp)$/i.test(file.name || '');
  if ((mime && !ALLOWED_SERVICE_LOGO_MIME_TYPES.has(mime) && !extOk) || (!mime && !extOk)) {
    return 'ફક્ત PNG, JPG, JPEG, WEBP અને પારદર્શક PNG લોગો જ અપલોડ કરી શકાય છે.';
  }
  return null;
}

export interface ServiceLogoTargetOption {
  targetId: string;
  targetType: ServiceLogoTargetType;
  displayName: string;
  subtitle: string;
  categoryId?: string;
  enabled: boolean;
  fallbackImageUrl: string;
  serviceRef?: ServiceItem;
  categoryRef?: ServiceCategoryConfig;
}

export function buildDynamicLogoTargets(
  services: ReadonlyArray<ServiceItem>,
  categories: ReadonlyArray<ServiceCategoryConfig>
): ServiceLogoTargetOption[] {
  const categoryItems: ServiceLogoTargetOption[] = (categories || []).map((cat) => ({
    targetId: cat.id,
    targetType: 'category',
    displayName: cat.name,
    subtitle: 'Homepage Card · હોમપેજ કાર્ડ',
    categoryId: cat.id,
    enabled: cat.enabled !== false,
    fallbackImageUrl: cat.logoUrl || '',
    categoryRef: cat,
  }));

  const serviceItems: ServiceLogoTargetOption[] = (services || []).map((svc) => ({
    targetId: svc.id,
    targetType: 'service',
    displayName: svc.name,
    subtitle: svc.category || 'Service',
    categoryId: svc.categoryId,
    enabled: svc.enabled !== false && svc.isActive !== false,
    fallbackImageUrl: svc.imageUrl || (svc.photos && svc.photos[0]) || '',
    serviceRef: svc,
  }));

  return [...serviceItems, ...categoryItems];
}

export function filterLogoTargets(
  targets: ReadonlyArray<ServiceLogoTargetOption>,
  searchQuery: string,
  filterType: 'all' | ServiceLogoTargetType = 'all'
): ServiceLogoTargetOption[] {
  const q = searchQuery.trim().toLowerCase();
  return targets.filter((item) => {
    if (filterType !== 'all' && item.targetType !== filterType) {
      return false;
    }
    if (!q) return true;
    return (
      item.displayName.toLowerCase().includes(q) ||
      item.subtitle.toLowerCase().includes(q) ||
      item.targetId.toLowerCase().includes(q)
    );
  });
}
