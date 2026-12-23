import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderEmailDraft,
  buildRawMimeEmail,
  decodeBase64UrlToUtf8,
  encodeUtf8ToBase64Url,
  extractGmailMessageBody,
  getGmailHeader,
  isValidEmailAddress,
  parseSenderDisplay,
  stripHtmlToReadableText,
} from './gmailUtils.ts';

test('UTF-8 base64url encode and decode round-trips English and Gujarati text', () => {
  const sample = 'ગુરુદેવ સ્ટુડિયો — Order #GD-101 ₹499';
  const encoded = encodeUtf8ToBase64Url(sample);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  assert.equal(encoded.includes('='), false);
  assert.equal(decodeBase64UrlToUtf8(encoded), sample);
});

test('buildRawMimeEmail formats RFC 2822 headers and UTF-8 subject/body cleanly', () => {
  const rawEncoded = buildRawMimeEmail({
    to: 'client@example.com',
    subject: 'શુભ દિવાળી Poster Order',
    body: 'નમસ્તે! Your poster design is ready.',
    inReplyTo: '<abc@mail.gmail.com>',
  });
  const decoded = decodeBase64UrlToUtf8(rawEncoded);
  assert.match(decoded, /^To: client@example\.com\r\n/);
  assert.match(decoded, /Subject: =\?UTF-8\?B\?/);
  assert.match(decoded, /In-Reply-To: <abc@mail\.gmail\.com>/);
  assert.match(decoded, /નમસ્તે! Your poster design is ready\./);
});

test('extractGmailMessageBody prioritizes text/plain in multipart payloads and falls back to cleaned HTML', () => {
  const plain = encodeUtf8ToBase64Url('Hello from plain part');
  const html = encodeUtf8ToBase64Url('<p>Hello <b>from HTML</b></p><script>bad()</script>');

  const fromMultipart = extractGmailMessageBody({
    mimeType: 'multipart/alternative',
    parts: [
      { mimeType: 'text/plain', body: { data: plain } },
      { mimeType: 'text/html', body: { data: html } },
    ],
  });
  assert.equal(fromMultipart, 'Hello from plain part');

  const fromHtmlOnly = extractGmailMessageBody({
    mimeType: 'text/html',
    body: { data: html },
  });
  assert.equal(fromHtmlOnly, 'Hello from HTML');
  assert.equal(stripHtmlToReadableText('<div>Line 1</div><p>Line 2</p>'), 'Line 1\nLine 2');
});

test('getGmailHeader, parseSenderDisplay, and isValidEmailAddress handle edge cases', () => {
  const headers = [
    { name: 'From', value: '"Gurudev Studio" <studio@example.com>' },
    { name: 'Subject', value: 'Poster Proof Ready' },
  ];
  assert.equal(getGmailHeader(headers, 'from'), '"Gurudev Studio" <studio@example.com>');
  assert.equal(getGmailHeader(headers, 'SUBJECT'), 'Poster Proof Ready');
  assert.deepEqual(parseSenderDisplay('"Gurudev Studio" <studio@example.com>'), {
    name: 'Gurudev Studio',
    email: 'studio@example.com',
  });
  assert.equal(isValidEmailAddress('rakeshpatel144589@gmail.com'), true);
  assert.equal(isValidEmailAddress('bad email@'), false);
});

test('buildOrderEmailDraft creates prefilled subject and body with INR amount', () => {
  const draft = buildOrderEmailDraft({
    orderId: 'GD-2026-001',
    customerName: 'Rakesh Patel',
    serviceName: 'Instagram Post',
    finalAmount: 75,
    servicePrice: 150,
    status: 'Completed',
    paymentStatus: 'PAYMENT VERIFIED',
  });
  assert.match(draft.subject, /GD-2026-001/);
  assert.match(draft.body, /Rakesh Patel/);
  assert.match(draft.body, /₹75/);
  assert.match(draft.body, /PAYMENT VERIFIED/);
});
