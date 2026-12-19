import { DEFAULT_SITE_SETTINGS, SEED_SERVICES } from '../src/data/seedCatalog.ts';
import type { DiscountRule, ServiceItem, ServicePricingResult, SiteSettings } from '../src/types/design.ts';
import { normalizeDiscountRule } from '../src/utils/discountOfferUtils.ts';
import { calculateServicePricing, normalizeServiceDiscountFields } from '../src/utils/pricing.ts';

export type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
};

export interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
}

export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

export function decodeFirestoreFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  if (!fields) return {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = decodeFirestoreValue(value);
  }
  return result;
}

export async function fetchPublicFirestoreDoc(
  projectId: string,
  databaseId: string,
  relativeDocPath: string
): Promise<Record<string, unknown> | null> {
  const cleanDb = databaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(cleanDb)}/documents/${relativeDocPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')}`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as FirestoreRestDocument;
    if (!doc.fields) return null;
    return decodeFirestoreFields(doc.fields);
  } catch {
    return null;
  }
}

export async function fetchPublicFirestoreCollection(
  projectId: string,
  databaseId: string,
  collectionName: string
): Promise<Array<{ id: string; fields: Record<string, unknown> }>> {
  const cleanDb = databaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(cleanDb)}/documents/${encodeURIComponent(
    collectionName
  )}?pageSize=200`;

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as { documents?: FirestoreRestDocument[] };
    const docs = Array.isArray(payload.documents) ? payload.documents : [];
    return docs
      .filter((d) => Boolean(d.fields))
      .map((d) => ({
        id: String(d.name || '').split('/').pop() || '',
        fields: decodeFirestoreFields(d.fields),
      }));
  } catch {
    return [];
  }
}

export async function resolveAuthoritativePricing(params: {
  projectId: string;
  databaseId: string;
  serviceId: string;
  referenceDateStr?: string;
}): Promise<{
  service: ServiceItem;
  settings: SiteSettings;
  pricing: ServicePricingResult;
  source: 'firestore' | 'seed';
} | null> {
  const cleanId = params.serviceId.trim();
  if (!/^[a-zA-Z0-9_\-]+$/.test(cleanId)) {
    return null;
  }

  const [serviceFields, settingsFields, discountDocs] = await Promise.all([
    fetchPublicFirestoreDoc(params.projectId, params.databaseId, `services/${cleanId}`),
    fetchPublicFirestoreDoc(params.projectId, params.databaseId, 'settings/site'),
    fetchPublicFirestoreCollection(params.projectId, params.databaseId, 'discounts'),
  ]);

  const seedMatch = SEED_SERVICES.find((s) => s.id === cleanId);
  let service: ServiceItem | null = null;
  let source: 'firestore' | 'seed' = 'seed';

  if (serviceFields && typeof serviceFields.name === 'string') {
    const raw = serviceFields as Partial<ServiceItem>;
    const resolvedPrice =
      typeof raw.originalPrice === 'number' && Number.isFinite(raw.originalPrice)
        ? raw.originalPrice
        : raw.price;
    service = {
      id: cleanId,
      name: String(raw.name || seedMatch?.name || cleanId),
      category: String(raw.category || seedMatch?.category || 'Other Designing Services'),
      categoryId: typeof raw.categoryId === 'string' ? raw.categoryId : seedMatch?.categoryId,
      ...normalizeServiceDiscountFields({ ...raw, price: resolvedPrice }),
      description: String(raw.description || seedMatch?.description || ''),
      imageUrl: String(raw.imageUrl || seedMatch?.imageUrl || ''),
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      displayOrder: Number(raw.displayOrder) || seedMatch?.displayOrder || 1,
      turnaround: String(raw.turnaround || seedMatch?.turnaround || '24 hrs'),
      deliverables: Array.isArray(raw.deliverables)
        ? (raw.deliverables as string[])
        : seedMatch?.deliverables || [],
    };
    source = 'firestore';
  } else if (seedMatch) {
    service = {
      ...seedMatch,
      ...normalizeServiceDiscountFields(seedMatch),
    };
    source = 'seed';
  }

  if (!service) {
    return null;
  }

  const rawSettings = (settingsFields || {}) as Partial<SiteSettings>;
  const settings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ...rawSettings,
    discountPercent: Number(rawSettings.discountPercent) || 0,
    discountFlat: Number(rawSettings.discountFlat) || 0,
    discountLabel: typeof rawSettings.discountLabel === 'string' ? rawSettings.discountLabel : '',
    discountStartDate:
      typeof rawSettings.discountStartDate === 'string' ? rawSettings.discountStartDate : '',
    discountEndDate:
      typeof rawSettings.discountEndDate === 'string' ? rawSettings.discountEndDate : '',
  };

  const discounts: DiscountRule[] = discountDocs.map((d) =>
    normalizeDiscountRule(d.fields as Partial<DiscountRule>, d.id)
  );

  const pricing = calculateServicePricing(
    service,
    settings,
    params.referenceDateStr,
    discounts
  );

  return {
    service,
    settings,
    pricing,
    source,
  };
}
