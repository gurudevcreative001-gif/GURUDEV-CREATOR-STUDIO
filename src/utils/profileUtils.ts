export const OFFICIAL_OWNER_EMAIL = 'shubhpatel909455@gmail.com';
export const OFFICIAL_OWNER_NAME = 'Shubh Patel';
export const OFFICIAL_OWNER_ROLE = 'Website Owner / Super Admin';
export const OFFICIAL_OWNER_BADGE = 'Verified Admin';

export const CUSTOMER_PROFILE_STORAGE_KEY = 'gd_customer_profile';
export const CUSTOMER_MOBILE_STORAGE_KEY = 'gd_last_order_mobile';

export interface CustomerLocalProfile {
  name: string;
  mobile: string;
  socialMediaAccount?: string;
}

export interface OfficialOwnerProfileInfo {
  name: string;
  email: string;
  role: string;
  verifiedBadge: string;
  photoUrl: string;
}

export function isOfficialOwnerEmail(email: string | null | undefined): boolean {
  return String(email || '').trim().toLowerCase() === OFFICIAL_OWNER_EMAIL;
}

/**
 * Resolves the Official Website Owner profile strictly from canonical owner constants
 * and the Admin-saved ownerProfilePhotoUrl, ignoring any non-owner or sample values.
 */
export function resolveOfficialOwnerProfile(
  ownerProfilePhotoUrl?: string
): OfficialOwnerProfileInfo {
  return {
    name: OFFICIAL_OWNER_NAME,
    email: OFFICIAL_OWNER_EMAIL,
    role: OFFICIAL_OWNER_ROLE,
    verifiedBadge: OFFICIAL_OWNER_BADGE,
    photoUrl: String(ownerProfilePhotoUrl || '').trim().slice(0, 1000),
  };
}

export function sanitizeCustomerProfileInput(
  input: Partial<CustomerLocalProfile> | undefined
): CustomerLocalProfile {
  const name = String(input?.name || '').trim().slice(0, 80);
  const digits = String(input?.mobile || '').replace(/\D/g, '').slice(-10);
  const socialMediaAccount = String(input?.socialMediaAccount || '').trim().slice(0, 150);
  return {
    name,
    mobile: digits,
    socialMediaAccount,
  };
}

export function loadCustomerLocalProfile(): CustomerLocalProfile {
  if (typeof window === 'undefined') return { name: '', mobile: '' };
  try {
    const raw = window.localStorage.getItem(CUSTOMER_PROFILE_STORAGE_KEY);
    const savedMobile = window.localStorage.getItem(CUSTOMER_MOBILE_STORAGE_KEY) || '';
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CustomerLocalProfile>;
      return sanitizeCustomerProfileInput({
        name: parsed.name || '',
        mobile: parsed.mobile || savedMobile,
      });
    }
    return sanitizeCustomerProfileInput({ name: '', mobile: savedMobile });
  } catch {
    return { name: '', mobile: '' };
  }
}

export function saveCustomerLocalProfile(
  profile: Partial<CustomerLocalProfile>
): CustomerLocalProfile {
  const clean = sanitizeCustomerProfileInput(profile);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOMER_PROFILE_STORAGE_KEY, JSON.stringify(clean));
      if (clean.mobile) {
        window.localStorage.setItem(CUSTOMER_MOBILE_STORAGE_KEY, clean.mobile);
      } else {
        window.localStorage.removeItem(CUSTOMER_MOBILE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return clean;
}

export function clearCustomerLocalSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
    window.localStorage.removeItem(CUSTOMER_MOBILE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const CUSTOMER_WALLET_STORAGE_KEY = 'gd_wallet_balance';

export function loadCustomerWalletBalance(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(CUSTOMER_WALLET_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.round(parsed * 100) / 100;
  } catch {
    return 0;
  }
}

