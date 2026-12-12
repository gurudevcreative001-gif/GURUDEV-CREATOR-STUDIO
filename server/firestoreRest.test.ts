import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeFirestoreFields } from './firestoreRest';

test('decodeFirestoreFields decodes numbers, strings, booleans, nulls, and arrays cleanly', () => {
  const decoded = decodeFirestoreFields({
    id: { stringValue: 'instagram-story' },
    price: { integerValue: '150' },
    discountType: { stringValue: 'fixed' },
    discountValue: { doubleValue: 80 },
    customOfferPrice: { nullValue: null },
    offerEnabled: { booleanValue: true },
    offerStartDate: { stringValue: '2026-11-20' },
    deliverables: {
      arrayValue: {
        values: [{ stringValue: 'HD Story' }, { stringValue: '2 Revisions' }],
      },
    },
  });

  assert.equal(decoded.id, 'instagram-story');
  assert.equal(decoded.price, 150);
  assert.equal(decoded.discountType, 'fixed');
  assert.equal(decoded.discountValue, 80);
  assert.equal(decoded.customOfferPrice, null);
  assert.equal(decoded.offerEnabled, true);
  assert.equal(decoded.offerStartDate, '2026-11-20');
  assert.deepEqual(decoded.deliverables, ['HD Story', '2 Revisions']);
});
