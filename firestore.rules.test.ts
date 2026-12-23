import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesContent = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

test('firestore.rules enforces Eight Pillars and covers every collection in blueprint', () => {
  assert.ok(rulesContent.includes("rules_version = '2';"), 'Rules version 2 required');
  assert.ok(
    rulesContent.includes('match /{document=**} {\n      allow read, write: if false;'),
    'Global default-deny catch-all required'
  );

  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const baseCollection = collectionPath.split('/')[1];
    assert.ok(
      rulesContent.includes(`match /${baseCollection}/`),
      `Missing match block for ${baseCollection}`
    );
  }
});

test('orders collection prevents non-admin PII reads and isolates manual vs Razorpay payment status', () => {
  assert.ok(rulesContent.includes('allow get, list: if isAdmin();'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/order_tracking/$(incoming().trackingKey))'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/phone_indexes/$(incoming().phoneKey))'));
  assert.ok(rulesContent.includes("data.paymentStatus == 'PAYMENT VERIFICATION PENDING'"));
  assert.ok(rulesContent.includes("data.paymentMethod == 'Razorpay'"));
  assert.ok(rulesContent.includes("data.adminNotes == ''"));
});

test('only admins can verify/reject manual payment statuses, edit order details, or advance order statuses', () => {
  assert.ok(rulesContent.includes('allow update: if isAdmin()'));
  assert.ok(rulesContent.includes("'Pending'"));
  assert.ok(rulesContent.includes("'In Progress'"));
  assert.ok(rulesContent.includes("'Processing'"));
  assert.ok(rulesContent.includes("'Completed'"));
  assert.ok(rulesContent.includes("'Cancelled'"));
  assert.ok(rulesContent.includes("'quantity', 'startCount', 'orderLink'"));
  assert.ok(rulesContent.includes("'designSize', 'language', 'requirements', 'referencePhotos'"));
  assert.ok(rulesContent.includes('isValidOrderTrackingAdminCreate(incoming())'));
});

test('order_tracking, order_id_indexes, and phone_indexes forbid listing, exclude PII, and enforce 64-char SHA-256 keys', () => {
  assert.ok(rulesContent.includes('match /order_tracking/{trackingKey}'));
  assert.ok(rulesContent.includes('match /order_id_indexes/{orderIdKey}'));
  assert.ok(rulesContent.includes('match /phone_indexes/{phoneKey}'));
  assert.ok(rulesContent.includes('allow list: if false;'));
  assert.ok(rulesContent.includes('isValidOrderIdIndexCreate(orderIdKey, incoming())'));
  assert.ok(rulesContent.includes('data.trackingKeys.hasAll(existing().trackingKeys)'));
  assert.ok(rulesContent.includes("key.matches('^[a-f0-9]{64}$')"));
  // OrderTracking schema must never expose private payment screenshots, UTRs, or raw mobile numbers
  assert.ok(!blueprint.entities.OrderTracking.properties.paymentReference);
  assert.ok(!blueprint.entities.OrderTracking.properties.paymentScreenshotUrl);
  assert.ok(!blueprint.entities.OrderTracking.properties.mobile);
  assert.ok(blueprint.entities.OrderTracking.properties.referencePhotos);
  assert.ok(blueprint.entities.OrderTracking.properties.orderLink);
});

test('isAdmin verifies email_verified == true, UID validity, and /admins/{uid} role verification', () => {
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.ok(!rulesContent.includes("!('email_verified' in request.auth.token)"), 'Must strictly mandate email_verified == true');
  assert.ok(rulesContent.includes('isValidId(request.auth.uid)'));
  assert.ok(rulesContent.includes("request.auth.token.email == 'shubhpatel909455@gmail.com'"));
  assert.ok(rulesContent.includes('isRegisteredAdminDoc()'));
  assert.ok(rulesContent.includes('exists(/databases/$(database)/documents/admins/$(request.auth.uid))'));
  assert.ok(rulesContent.includes("get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.role == 'admin'"));
  assert.ok(!rulesContent.includes('rakeshpatel144589@gmail.com'));
  assert.ok(!rulesContent.includes('request.auth.token.role'));
  assert.ok(!rulesContent.includes('request.auth.token.admin'));
});

test('services rules validate per-service discount fields and canonical category/pricing fields safely', () => {
  assert.ok(rulesContent.includes("'discountType', 'discountValue', 'customOfferPrice', 'offerEnabled', 'offerStartDate', 'offerEndDate'"));
  assert.ok(rulesContent.includes("data.discountType in ['none', 'fixed', 'percentage', 'custom_price']"));
  assert.ok(rulesContent.includes("'serviceId'"));
  assert.ok(rulesContent.includes("'serviceName'"));
  assert.ok(rulesContent.includes("'categoryId'"));
  assert.ok(rulesContent.includes("'originalPrice'"));
  assert.ok(rulesContent.includes("'discountedPrice'"));
  assert.ok(rulesContent.includes("'isActive'"));
  assert.ok(rulesContent.includes("'status'"));
  assert.ok(rulesContent.includes("'createdAt'"));
  assert.ok(rulesContent.includes("data.status in ['active', 'inactive']"));
  assert.ok(rulesContent.includes("'logoUrl', 'iconKey'"));
  assert.ok(rulesContent.includes("'photos'"));
  assert.ok(rulesContent.includes("'features'"));
  assert.ok(rulesContent.includes('data.description.size() <= 2000'));
});

test('settings/site validates website photo collections, 10-category cap, and notifications enforce Admin writes', () => {
  assert.ok(rulesContent.includes('match /settings/{settingId}'));
  assert.ok(rulesContent.includes("settingId == 'site'"));
  assert.ok(rulesContent.includes('data.categories.size() <= 10'));
  assert.ok(rulesContent.includes("'sliderImages', 'galleryImages', 'sectionPhotos'"));
  assert.ok(rulesContent.includes("'videoEditingSeeded', 'defaultPricesSeeded'"));
  assert.ok(rulesContent.includes("'logoEditorSettings'"));
  assert.ok(rulesContent.includes("data.logoEditorSettings.defaultPosition in ['center', 'top-left', 'top-right', 'bottom-left', 'bottom-right']"));
  assert.ok(blueprint.entities.SiteSettings.properties.logoEditorSettings);
  assert.ok(rulesContent.includes("(!('defaultPricesSeeded' in data.keys()) || data.defaultPricesSeeded is bool)"));
  assert.ok(rulesContent.includes("'whatsappCommunityEnabled', 'whatsappCommunityUrl', 'whatsappCommunityMarqueeText'"));
  assert.ok(blueprint.entities.SiteSettings.properties.whatsappCommunityEnabled);
  assert.ok(blueprint.entities.SiteSettings.properties.whatsappCommunityMarqueeText);
  assert.ok(rulesContent.includes("'iconBackgroundSettings'"));
  assert.ok(rulesContent.includes('isValidIconBackgroundSettings'));
  assert.ok(blueprint.entities.SiteSettings.properties.iconBackgroundSettings);
  assert.ok(rulesContent.includes('match /notifications/{notificationId}'));
  assert.ok(rulesContent.includes('allow get, list: if true;'));
  assert.ok(rulesContent.includes('isAdmin() && isValidId(notificationId) && isValidNotification(incoming())'));
});

test('admin_permissions and Admin Channel rules are completely removed', () => {
  assert.ok(!rulesContent.includes('match /admin_permissions/'));
  assert.ok(!rulesContent.includes('isValidAdminPermissions'));
  assert.ok(!blueprint.entities.AdminPermissions);
});

test('Cash on Delivery (COD) rules permit COD orders with Confirmed status, Pending/Paid payment statuses, and codEnabled toggle', () => {
  assert.ok(rulesContent.includes('hasValidCodCreate(data)'));
  assert.ok(rulesContent.includes("data.paymentMethod == 'COD'"));
  assert.ok(rulesContent.includes("'Confirmed'"));
  assert.ok(rulesContent.includes("'Pending'"));
  assert.ok(rulesContent.includes("'Paid'"));
  assert.ok(rulesContent.includes("'codEnabled'"));
  assert.ok(rulesContent.includes("(data.paymentMethod == 'COD' && data.paymentStatus == 'Pending' && data.status == 'Confirmed')"));
  assert.ok(blueprint.entities.Order.properties.paymentMethod.enum.includes('COD'));
  assert.ok(blueprint.entities.OrderTracking.properties.paymentMethod.enum.includes('COD'));
  assert.ok(blueprint.entities.SiteSettings.properties.codEnabled);
});

test('service_logos rules enforce public read, Admin-only write/delete, dynamic targetId, and numeric crop/transform bounds', () => {
  assert.ok(rulesContent.includes('match /service_logos/{targetId}'));
  assert.ok(rulesContent.includes('isValidServiceLogo(incoming())'));
  assert.ok(rulesContent.includes("data.targetType in ['service', 'category']"));
  assert.ok(rulesContent.includes('data.crop.keys().hasOnly([\'x\', \'y\', \'width\', \'height\'])'));
  assert.ok(rulesContent.includes('data.widthPercent >= 10 && data.widthPercent <= 160'));
  assert.ok(rulesContent.includes('data.zoom >= 0.4 && data.zoom <= 3.0'));
  assert.ok(rulesContent.includes('data.rotation >= -180 && data.rotation <= 180'));
  assert.ok(blueprint.entities.ServiceLogo);
  assert.ok(blueprint.firestore['/service_logos/{targetId}']);
});

test('menu_items rules enforce public read, Admin-only write/delete, URL protocol safety, and immutable createdAt', () => {
  assert.ok(rulesContent.includes('match /menu_items/{menuItemId}'));
  assert.ok(rulesContent.includes('isValidDynamicMenuItem(incoming())'));
  assert.ok(rulesContent.includes("data.linkType in ['instagram', 'youtube', 'facebook', 'telegram', 'whatsapp', 'custom']"));
  assert.ok(rulesContent.includes("data.url.matches('^https?://.+')"));
  assert.ok(rulesContent.includes('incoming().createdAt == existing().createdAt'));
  assert.ok(blueprint.entities.DynamicMenuItem);
  assert.ok(blueprint.firestore['/menu_items/{menuItemId}']);
});

test('settings/site enforces isValidSplashScreenSettings and blueprint documents splashScreenSettings', () => {
  assert.ok(rulesContent.includes('function isValidSplashScreenSettings(cfg)'));
  assert.ok(rulesContent.includes("'splashScreenSettings'"));
  assert.ok(rulesContent.includes('isValidSplashScreenSettings(data.splashScreenSettings)'));
  assert.ok(rulesContent.includes('isValidSplashScreenSettings(incoming().splashScreenSettings)'));
  assert.ok(rulesContent.includes("cfg.logoSize in ['sm', 'md', 'lg', 'xl']"));
  assert.ok(blueprint.entities.SiteSettings.properties.splashScreenSettings);
});

