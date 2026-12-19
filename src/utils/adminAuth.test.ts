import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
  evaluateAdminAuthorization,
  isValidAdminUid,
} from './adminAuth.ts';

test('isValidAdminUid accepts valid Firebase UIDs and rejects blank/malformed values', () => {
  assert.equal(isValidAdminUid('9TLI6HgGvFXoTp9fh1I9NWpNJYM2'), true);
  assert.equal(isValidAdminUid('owner_uid-123'), true);
  assert.equal(isValidAdminUid(''), false);
  assert.equal(isValidAdminUid('   '), false);
  assert.equal(isValidAdminUid(null), false);
  assert.equal(isValidAdminUid('bad/uid/with/slashes'), false);
});

test('evaluateAdminAuthorization rejects missing UID or unverified email even for owner email', () => {
  const missingUid = evaluateAdminAuthorization({
    uid: '',
    email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
  });
  assert.equal(missingUid.authorized, false);
  assert.equal(missingUid.reason, 'missing-or-invalid-uid');

  const unverified = evaluateAdminAuthorization({
    uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
    email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: false,
  });
  assert.equal(unverified.authorized, false);
  assert.equal(unverified.reason, 'email-not-verified');
});

test('evaluateAdminAuthorization validates Firebase ID token claims against user session', () => {
  const claimUnverified = evaluateAdminAuthorization({
    uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
    email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
    tokenClaims: {
      email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
      email_verified: false,
    },
  });
  assert.equal(claimUnverified.authorized, false);
  assert.equal(claimUnverified.reason, 'token-claim-mismatch');

  const claimEmailMismatch = evaluateAdminAuthorization({
    uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
    email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
    tokenClaims: {
      email: 'someone-else@gmail.com',
      email_verified: true,
    },
  });
  assert.equal(claimEmailMismatch.authorized, false);
  assert.equal(claimEmailMismatch.reason, 'token-claim-mismatch');
});

test('evaluateAdminAuthorization authorizes verified owner and flags /admins/{uid} sync when missing', () => {
  const res = evaluateAdminAuthorization({
    uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
    email: 'ShubhPatel909455@gmail.com',
    emailVerified: true,
    tokenClaims: {
      email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
      email_verified: true,
    },
    adminDoc: null,
  });
  assert.equal(res.authorized, true);
  assert.equal(res.isBootstrappedOwner, true);
  assert.equal(res.hasValidAdminDoc, false);
  assert.equal(res.needsAdminDocSync, true);
});

test('evaluateAdminAuthorization authorizes registered admin via /admins/{uid} role record and blocks inactive/mismatched records', () => {
  const registered = evaluateAdminAuthorization({
    uid: 'delegateUid123',
    email: 'studio-manager@example.com',
    emailVerified: true,
    tokenClaims: {
      email: 'studio-manager@example.com',
      email_verified: true,
    },
    adminDoc: {
      uid: 'delegateUid123',
      email: 'studio-manager@example.com',
      role: 'admin',
      active: true,
      emailVerified: true,
    },
  });
  assert.equal(registered.authorized, true);
  assert.equal(registered.reason, 'authorized-registered-admin');
  assert.equal(registered.needsAdminDocSync, false);

  const deactivatedOwner = evaluateAdminAuthorization({
    uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
    email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
    adminDoc: {
      uid: '9TLI6HgGvFXoTp9fh1I9NWpNJYM2',
      email: DEFAULT_BOOTSTRAPPED_ADMIN_EMAIL,
      role: 'admin',
      active: false,
    },
  });
  assert.equal(deactivatedOwner.authorized, false);
  assert.equal(deactivatedOwner.reason, 'admin-doc-invalid');

  const unrelatedCustomer = evaluateAdminAuthorization({
    uid: 'custUid999',
    email: 'customer@gmail.com',
    emailVerified: true,
    tokenClaims: {
      email: 'customer@gmail.com',
      email_verified: true,
    },
    adminDoc: null,
  });
  assert.equal(unrelatedCustomer.authorized, false);
  assert.equal(unrelatedCustomer.reason, 'not-authorized-admin');
});
