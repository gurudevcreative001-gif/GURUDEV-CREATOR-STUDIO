import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT,
  ORDER_MEDIA_WHATSAPP_NUMBER,
  WHATSAPP_COMMUNITY_URL,
  WHATSAPP_SUPPORT_NUMBERS,
  buildOrderConfirmationWhatsAppUrl,
  buildWhatsAppMediaSubmissionUrl,
  buildWhatsAppSupportChatUrl,
  resolveWhatsAppCommunityEnabled,
  resolveWhatsAppCommunityMarqueeText,
  resolveWhatsAppCommunityUrl,
} from './whatsappConfig';

test('WHATSAPP_COMMUNITY_URL matches the exact Gurudev Studio community invite link', () => {
  assert.equal(
    WHATSAPP_COMMUNITY_URL,
    'https://chat.whatsapp.com/BjEKKyj7cuIClYj0eOMG0h?s=cl&p=a&iam=2'
  );
});

test('WHATSAPP_SUPPORT_NUMBERS contains all three required support numbers in exact display format', () => {
  assert.equal(WHATSAPP_SUPPORT_NUMBERS.length, 3);
  assert.deepEqual(
    WHATSAPP_SUPPORT_NUMBERS.map((n) => n.displayNumber),
    ['+91 63538 94486', '+91 99094 04141', '+91 97141 71301']
  );
  assert.deepEqual(
    WHATSAPP_SUPPORT_NUMBERS.map((n) => n.digits),
    ['916353894486', '919909404141', '919714171301']
  );
});

test('buildWhatsAppSupportChatUrl generates valid wa.me URLs with stripped digits and encoded message', () => {
  const url = buildWhatsAppSupportChatUrl('+91 99094 04141', 'gurudev_designs');
  assert.ok(url.startsWith('https://wa.me/919909404141?text='));
  assert.ok(url.includes('gurudev_designs'));
});

test('buildWhatsAppMediaSubmissionUrl includes Order ID and Customer Name when provided', () => {
  const url = buildWhatsAppMediaSubmissionUrl('919714171301', {
    brandName: 'gurudev_designs',
    orderId: 'GD-123456',
    customerName: 'Rakesh Patel',
  });
  assert.ok(url.startsWith('https://wa.me/919714171301?text='));
  const decoded = decodeURIComponent(url.split('text=')[1]);
  assert.ok(decoded.includes('GD-123456'));
  assert.ok(decoded.includes('Rakesh Patel'));
});

test('buildOrderConfirmationWhatsAppUrl always targets +91 6353894486 with pre-filled media submission text', () => {
  assert.equal(ORDER_MEDIA_WHATSAPP_NUMBER, '916353894486');
  const url = buildOrderConfirmationWhatsAppUrl('GD-261128-7777', 'Shubh Patel');
  assert.ok(url.startsWith('https://wa.me/916353894486?text='));
  const decoded = decodeURIComponent(url.split('text=')[1]);
  assert.equal(
    decoded,
    'Hello, I want to send photos/videos for my order.\nOrder ID: GD-261128-7777\nCustomer Name: Shubh Patel'
  );
});

test('resolveWhatsAppCommunityUrl uses custom https URL when valid and safely falls back otherwise', () => {
  assert.equal(
    resolveWhatsAppCommunityUrl('https://chat.whatsapp.com/CustomCommunity123'),
    'https://chat.whatsapp.com/CustomCommunity123'
  );
  assert.equal(resolveWhatsAppCommunityUrl('   '), WHATSAPP_COMMUNITY_URL);
  assert.equal(resolveWhatsAppCommunityUrl('javascript:alert(1)'), WHATSAPP_COMMUNITY_URL);
});

test('resolveWhatsAppCommunityMarqueeText and resolveWhatsAppCommunityEnabled handle custom and default values', () => {
  assert.equal(
    resolveWhatsAppCommunityMarqueeText(''),
    DEFAULT_WHATSAPP_COMMUNITY_MARQUEE_TEXT
  );
  assert.equal(
    resolveWhatsAppCommunityMarqueeText('  Diwali Offers Live Now!  '),
    'Diwali Offers Live Now!'
  );
  assert.equal(resolveWhatsAppCommunityMarqueeText('X'.repeat(500)).length, 400);
  assert.equal(resolveWhatsAppCommunityEnabled(undefined), true);
  assert.equal(resolveWhatsAppCommunityEnabled(true), true);
  assert.equal(resolveWhatsAppCommunityEnabled(false), false);
});

