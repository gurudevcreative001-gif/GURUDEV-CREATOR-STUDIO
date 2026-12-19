export const DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL = 'shubhpatel909455@gmail.com';

export interface AdminTokenClaimsLike {
  email?: unknown;
  email_verified?: unknown;
  role?: unknown;
  admin?: unknown;
}

export interface AdminRegistryDocLike {
  uid?: unknown;
  email?: unknown;
  role?: unknown;
  active?: unknown;
  emailVerified?: unknown;
  addedAt?: unknown;
}

export interface AdminAuthorizationInput {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
  tokenClaims?: AdminTokenClaimsLike | null;
  adminDoc?: AdminRegistryDocLike | null;
  bootstrappedOwnerEmail?: string;
}

export type AdminAuthorizationReason =
  | 'authorized-owner-bootstrapped'
  | 'authorized-registered-admin'
  | 'missing-or-invalid-uid'
  | 'missing-email'
  | 'email-not-verified'
  | 'token-claim-mismatch'
  | 'admin-doc-invalid'
  | 'not-authorized-admin';

export interface AdminAuthorizationResult {
  authorized: boolean;
  reason: AdminAuthorizationReason;
  uid: string;
  email: string;
  emailVerified: boolean;
  isBootstrappedOwner: boolean;
  hasValidAdminDoc: boolean;
  needsAdminDocSync: boolean;
  message: string;
}

export function isValidAdminUid(uid: unknown): uid is string {
  return typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid.trim());
}

export function normalizeAuthEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function evaluateAdminAuthorization(
  input: AdminAuthorizationInput
): AdminAuthorizationResult {
  const cleanUid = typeof input.uid === 'string' ? input.uid.trim() : '';
  const cleanEmail = normalizeAuthEmail(input.email);
  const emailVerified = input.emailVerified === true;
  const ownerEmail = normalizeAuthEmail(
    input.bootstrappedOwnerEmail || DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL
  );

  if (!isValidAdminUid(cleanUid)) {
    return {
      authorized: false,
      reason: 'missing-or-invalid-uid',
      uid: cleanUid,
      email: cleanEmail,
      emailVerified,
      isBootstrappedOwner: false,
      hasValidAdminDoc: false,
      needsAdminDocSync: false,
      message: 'Authenticated Firebase UID is missing or invalid.',
    };
  }

  if (!cleanEmail) {
    return {
      authorized: false,
      reason: 'missing-email',
      uid: cleanUid,
      email: '',
      emailVerified,
      isBootstrappedOwner: false,
      hasValidAdminDoc: false,
      needsAdminDocSync: false,
      message: 'Signed-in account does not have a valid email address.',
    };
  }

  if (!emailVerified) {
    return {
      authorized: false,
      reason: 'email-not-verified',
      uid: cleanUid,
      email: cleanEmail,
      emailVerified: false,
      isBootstrappedOwner: cleanEmail === ownerEmail,
      hasValidAdminDoc: false,
      needsAdminDocSync: false,
      message: 'Account email is not verified. Verify your email in Google/Firebase Auth.',
    };
  }

  if (input.tokenClaims) {
    const claimVerified = input.tokenClaims.email_verified === true;
    const claimEmail = normalizeAuthEmail(input.tokenClaims.email);
    if (!claimVerified || (claimEmail && claimEmail !== cleanEmail)) {
      return {
        authorized: false,
        reason: 'token-claim-mismatch',
        uid: cleanUid,
        email: cleanEmail,
        emailVerified,
        isBootstrappedOwner: cleanEmail === ownerEmail,
        hasValidAdminDoc: false,
        needsAdminDocSync: false,
        message:
          'Firebase ID token email or verification claim does not match the signed-in session.',
      };
    }
  }

  const isBootstrappedOwner = cleanEmail === ownerEmail;
  let hasValidAdminDoc = false;

  if (input.adminDoc) {
    const docUid =
      typeof input.adminDoc.uid === 'string' ? input.adminDoc.uid.trim() : '';
    const docEmail = normalizeAuthEmail(input.adminDoc.email);
    const docActive = input.adminDoc.active !== false;
    const docRole = input.adminDoc.role;
    const roleOk = docRole === undefined || docRole === 'admin';
    const uidOk = !docUid || docUid === cleanUid;
    const emailOk = Boolean(docEmail) && docEmail === cleanEmail;

    if (!docActive || !roleOk || !uidOk || !emailOk) {
      return {
        authorized: false,
        reason: 'admin-doc-invalid',
        uid: cleanUid,
        email: cleanEmail,
        emailVerified,
        isBootstrappedOwner,
        hasValidAdminDoc: false,
        needsAdminDocSync: false,
        message:
          'Admin role record (/admins/' +
          cleanUid +
          ') is inactive, role-mismatched, or does not match this UID/email.',
      };
    }

    hasValidAdminDoc = true;
  }

  const hasCustomAdminClaim =
    input.tokenClaims?.admin === true || input.tokenClaims?.role === 'admin';

  if (hasValidAdminDoc) {
    const needsSync =
      input.adminDoc?.role !== 'admin' ||
      input.adminDoc?.active !== true ||
      input.adminDoc?.emailVerified !== true ||
      input.adminDoc?.uid !== cleanUid;
    return {
      authorized: true,
      reason: isBootstrappedOwner
        ? 'authorized-owner-bootstrapped'
        : 'authorized-registered-admin',
      uid: cleanUid,
      email: cleanEmail,
      emailVerified: true,
      isBootstrappedOwner,
      hasValidAdminDoc: true,
      needsAdminDocSync: needsSync,
      message: 'Verified admin UID, email, and Firestore role record confirmed.',
    };
  }

  if (isBootstrappedOwner || hasCustomAdminClaim) {
    return {
      authorized: true,
      reason: isBootstrappedOwner
        ? 'authorized-owner-bootstrapped'
        : 'authorized-registered-admin',
      uid: cleanUid,
      email: cleanEmail,
      emailVerified: true,
      isBootstrappedOwner,
      hasValidAdminDoc: false,
      needsAdminDocSync: true,
      message: isBootstrappedOwner
        ? 'Verified owner UID & email confirmed. Syncing /admins/' + cleanUid + ' role record.'
        : 'Verified admin claim confirmed. Syncing /admins/' + cleanUid + ' role record.',
    };
  }

  return {
    authorized: false,
    reason: 'not-authorized-admin',
    uid: cleanUid,
    email: cleanEmail,
    emailVerified: true,
    isBootstrappedOwner: false,
    hasValidAdminDoc: false,
    needsAdminDocSync: false,
    message: `Account ${cleanEmail} (UID: ${cleanUid}) is not registered as an authorized admin.`,
  };
}
