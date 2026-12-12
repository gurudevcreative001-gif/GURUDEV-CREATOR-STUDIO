import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOfficialOwnerEmail,
  OFFICIAL_OWNER_EMAIL,
  OFFICIAL_OWNER_NAME,
  resolveOfficialOwnerProfile,
  sanitizeCustomerProfileInput,
} from './profileUtils.ts';

test('resolveOfficialOwnerProfile strictly locks official owner to Shubh Patel', () => {
  const owner = resolveOfficialOwnerProfile('https://cdn.example.com/shubh.jpg');
  assert.equal(owner.name, OFFICIAL_OWNER_NAME);
  assert.equal(owner.email, OFFICIAL_OWNER_EMAIL);
  assert.equal(owner.role, 'Website Owner / Super Admin');
  assert.equal(owner.verifiedBadge, 'Verified Admin');
  assert.equal(owner.photoUrl, 'https://cdn.example.com/shubh.jpg');
});

test('isOfficialOwnerEmail strictly validates official owner email case-insensitively', () => {
  assert.equal(isOfficialOwnerEmail('SHUBHPATEL909455@GMAIL.COM'), true);
  assert.equal(isOfficialOwnerEmail('customer@example.com'), false);
  assert.equal(isOfficialOwnerEmail(null), false);
});

test('sanitizeCustomerProfileInput strips non-digits from mobile and keeps last 10 digits', () => {
  const clean = sanitizeCustomerProfileInput({ name: 'Aarav', mobile: '+91 98765-43210' });
  assert.equal(clean.name, 'Aarav');
  assert.equal(clean.mobile, '9876543210');
});
