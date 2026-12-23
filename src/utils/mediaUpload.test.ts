import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendCacheBustVersion,
  buildUniqueStorageFileName,
  computeTargetDimensions,
  dedupeSelectedFiles,
  fetchAdminMediaStorageStatus,
  formatStorageUploadError,
  getDefaultMaxWidthForFolder,
  validateImageFileForUpload,
  validateVideoFileForUpload,
} from './mediaUpload';

test.after(() => {
  setTimeout(() => process.exit(0), 10);
});

test('validateImageFileForUpload validates image formats and sizes strictly', () => {
  // Empty file
  const emptyFile = new File([], 'empty.png', { type: 'image/png' });
  assert.equal(validateImageFileForUpload(emptyFile), 'Selected photo file is empty.');

  // Valid png
  const validPng = new File([new Uint8Array([1, 2, 3, 4])], 'photo.png', { type: 'image/png' });
  assert.equal(validateImageFileForUpload(validPng), null);

  // Valid webp
  const validWebp = new File([new Uint8Array([1, 2, 3, 4])], 'photo.webp', { type: 'image/webp' });
  assert.equal(validateImageFileForUpload(validWebp), null);

  // Valid jpeg
  const validJpg = new File([new Uint8Array([1, 2, 3, 4])], 'photo.jpg', { type: 'image/jpeg' });
  assert.equal(validateImageFileForUpload(validJpg), null);

  // Invalid mime/ext
  const invalidPdf = new File([new Uint8Array([1, 2, 3, 4])], 'doc.pdf', { type: 'application/pdf' });
  assert.equal(
    validateImageFileForUpload(invalidPdf),
    'Only PNG, JPG, JPEG, WEBP, and GIF photos are supported.'
  );

  // File exceeding 15MB
  const oversizeBytes = 16 * 1024 * 1024;
  const oversizedFile = {
    name: 'giant.png',
    type: 'image/png',
    size: oversizeBytes,
  } as unknown as File;
  assert.equal(
    validateImageFileForUpload(oversizedFile),
    'Photo is larger than 15 MB. Please choose a smaller image or compress it.'
  );
});

test('validateVideoFileForUpload validates MP4 video strictly', () => {
  // Empty video
  const emptyVideo = new File([], 'empty.mp4', { type: 'video/mp4' });
  assert.equal(validateVideoFileForUpload(emptyVideo), 'Selected video file is empty.');

  // Valid mp4
  const validMp4 = new File([new Uint8Array([1, 2, 3, 4])], 'promo.mp4', { type: 'video/mp4' });
  assert.equal(validateVideoFileForUpload(validMp4), null);

  // Non-mp4 video
  const invalidAvi = new File([new Uint8Array([1, 2, 3, 4])], 'video.avi', { type: 'video/avi' });
  assert.equal(validateVideoFileForUpload(invalidAvi), 'Only MP4 video files are supported.');

  // Video exceeding 50MB
  const oversizeVideo = {
    name: 'movie.mp4',
    type: 'video/mp4',
    size: 55 * 1024 * 1024,
  } as unknown as File;
  assert.equal(
    validateVideoFileForUpload(oversizeVideo),
    'MP4 video is larger than 50 MB. Please compress or trim the video before uploading.'
  );
});

test('fetchAdminMediaStorageStatus reports safe unauthenticated local descriptor without crashing', async () => {
  const status = await fetchAdminMediaStorageStatus();
  assert.equal(status.storageMode, 'local');
  assert.equal(status.configured, false);
  assert.equal(status.r2Host, null);
});

test('buildUniqueStorageFileName produces collision-proof sanitized filenames', () => {
  const a = buildUniqueStorageFileName('My Brand Logo (Final)!!.PNG', 'webp');
  const b = buildUniqueStorageFileName('My Brand Logo (Final)!!.PNG', 'webp');
  assert.notEqual(a, b);
  assert.ok(a.endsWith('.png'));
  assert.ok(a.length <= 140);
  assert.match(a, /^[a-z0-9_]+_[a-zA-Z0-9_]+\.png$/);
});

test('dedupeSelectedFiles removes duplicate files while preserving order', () => {
  const f1 = { name: 'banner.png', size: 1024, lastModified: 100 };
  const f1Dup = { name: 'banner.png', size: 1024, lastModified: 100 };
  const f2 = { name: 'logo.webp', size: 512, lastModified: 200 };
  const res = dedupeSelectedFiles([f1, f1Dup, f2]);
  assert.equal(res.length, 2);
  assert.equal(res[0].name, 'banner.png');
  assert.equal(res[1].name, 'logo.webp');
});

test('computeTargetDimensions and folder max widths downscale oversized images without upscaling small ones', () => {
  assert.equal(getDefaultMaxWidthForFolder('brand'), 1024);
  assert.equal(getDefaultMaxWidthForFolder('categories'), 1024);
  assert.equal(getDefaultMaxWidthForFolder('services'), 900);
  assert.equal(getDefaultMaxWidthForFolder('slider'), 1600);

  assert.deepEqual(computeTargetDimensions(4000, 2000, 1600), { width: 1600, height: 800 });
  assert.deepEqual(computeTargetDimensions(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(computeTargetDimensions(1200, 2400, 900), { width: 450, height: 900 });
});

test('formatStorageUploadError translates Firebase Storage codes to actionable messages', () => {
  assert.ok(
    formatStorageUploadError({ code: 'storage/unauthorized' }).includes('shubhpatel909455@gmail.com')
  );
  assert.ok(
    formatStorageUploadError({ code: 'storage/bucket-not-found' }).includes('unavailable')
  );
  assert.ok(
    formatStorageUploadError({ code: 'storage/retry-limit-exceeded' }).includes('Retry')
  );
  assert.ok(
    formatStorageUploadError(new Error('Upload timed out')).includes('timed out')
  );
});

test('storage.rules enforces strict owner email verification and separate delete rules', () => {
  const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf-8');
  assert.ok(storageRules.includes('request.auth.token.email_verified == true'));
  assert.ok(storageRules.includes("request.auth.token.email.lower() == 'shubhpatel909455@gmail.com'"));
  assert.ok(!storageRules.includes('rakeshpatel144589@gmail.com'));
  assert.ok(storageRules.includes('allow create, update: if isAuthorizedAdmin()'));
  assert.ok(storageRules.includes('allow delete: if isAuthorizedAdmin();'));
});

test('appendCacheBustVersion adds or replaces ?v= cache-bust parameter without corrupting URLs', () => {
  assert.equal(appendCacheBustVersion('/media/brand/logo.png', 170000), '/media/brand/logo.png?v=170000');
  assert.equal(
    appendCacheBustVersion('https://firebasestorage.googleapis.com/v0/b/app/o/logo.png?alt=media', 42),
    'https://firebasestorage.googleapis.com/v0/b/app/o/logo.png?alt=media&v=42'
  );
  assert.equal(
    appendCacheBustVersion('https://cdn.example.com/logo.png?alt=media&v=10', 99),
    'https://cdn.example.com/logo.png?alt=media&v=99'
  );
  assert.equal(appendCacheBustVersion('data:image/png;base64,AAAA', 99), 'data:image/png;base64,AAAA');
  assert.equal(appendCacheBustVersion('blob:https://example.com/123', 99), 'blob:https://example.com/123');
});

