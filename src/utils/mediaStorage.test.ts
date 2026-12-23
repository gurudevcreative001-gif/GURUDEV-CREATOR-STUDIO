import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  deleteUploadedMediaUrl,
  detectImageMagicBytes,
  detectSvgIconBuffer,
  detectVideoMagicBytes,
  getR2DiagnosticStatus,
  isValidCloudflareAccountId,
  normalizeR2AccountId,
  normalizeR2EndpointHost,
  normalizeR2PublicUrl,
  resolveSafeUploadPath,
  sanitizeMediaFolder,
  saveUploadedMedia,
} from '../../server/mediaStorage.ts';

test('R2 config normalizers strip URLs, quotes, and virtual-hosted bucket prefixes safely', () => {
  const sampleId = '0123456789abcdef0123456789abcdef';
  assert.equal(
    normalizeR2AccountId(`"https://${sampleId}.r2.cloudflarestorage.com/bucket"`),
    sampleId
  );
  assert.equal(normalizeR2AccountId(sampleId), sampleId);
  assert.equal(isValidCloudflareAccountId(sampleId), true);
  assert.equal(isValidCloudflareAccountId('invalid-id'), false);
  assert.equal(
    normalizeR2EndpointHost(`https://bucket-name.${sampleId}.r2.cloudflarestorage.com/`, sampleId),
    `${sampleId}.r2.cloudflarestorage.com`
  );
  assert.equal(
    normalizeR2EndpointHost(`https://${sampleId}.eu.r2.cloudflarestorage.com/`, 'ignored'),
    `${sampleId}.eu.r2.cloudflarestorage.com`
  );
  assert.equal(normalizeR2EndpointHost('', sampleId), `${sampleId}.r2.cloudflarestorage.com`);
  assert.equal(normalizeR2EndpointHost('https://pub-xyz.r2.dev', sampleId), `${sampleId}.r2.cloudflarestorage.com`);
  assert.equal(normalizeR2PublicUrl('pub-xyz.r2.dev/'), 'https://pub-xyz.r2.dev');
  assert.equal(normalizeR2PublicUrl('https://cdn.example.com///'), 'https://cdn.example.com');
});

test('getR2DiagnosticStatus reports local mode cleanly when R2 secrets are unset', () => {
  const prev = { ...process.env };
  delete process.env.R2_ACCOUNT_ID;
  delete process.env.R2_ACCESS_KEY_ID;
  delete process.env.R2_SECRET_ACCESS_KEY;
  delete process.env.R2_BUCKET_NAME;
  delete process.env.R2_PUBLIC_URL;
  delete process.env.R2_ENDPOINT;

  const status = getR2DiagnosticStatus();
  assert.equal(status.configured, false);
  assert.equal(status.storageMode, 'local');
  assert.equal(status.region, 'auto');
  assert.equal(status.missingFields.length, 5);

  process.env = prev;
});

test('detectImageMagicBytes and detectVideoMagicBytes validate supported formats strictly', () => {
  const pngHeader = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ]);
  assert.deepEqual(detectImageMagicBytes(pngHeader), {
    kind: 'image',
    ext: 'png',
    mime: 'image/png',
  });

  const jpgHeader = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]);
  assert.deepEqual(detectImageMagicBytes(jpgHeader), {
    kind: 'image',
    ext: 'jpg',
    mime: 'image/jpeg',
  });

  const webpHeader = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary');
  assert.deepEqual(detectImageMagicBytes(webpHeader), {
    kind: 'image',
    ext: 'webp',
    mime: 'image/webp',
  });

  const mp4Header = Buffer.from('\x00\x00\x00\x18ftypmp42', 'binary');
  assert.deepEqual(detectVideoMagicBytes(mp4Header), {
    kind: 'video',
    ext: 'mp4',
    mime: 'video/mp4',
  });

  assert.equal(detectImageMagicBytes(Buffer.from('not-an-image-file')), null);
  assert.equal(detectVideoMagicBytes(Buffer.from('not-a-video-file')), null);
});

test('sanitizeMediaFolder and resolveSafeUploadPath reject traversal', () => {
  assert.equal(sanitizeMediaFolder('demo-gallery'), 'demo-gallery');
  assert.equal(sanitizeMediaFolder('../etc'), 'gallery');
  assert.equal(resolveSafeUploadPath('../etc', 'passwd.png'), null);
  assert.equal(resolveSafeUploadPath('gallery', '../evil.png'), null);
  assert.ok(resolveSafeUploadPath('gallery', '170000-test.png')?.endsWith('/gallery/170000-test.png'));
});

test('saveUploadedMedia and deleteUploadedMediaUrl round-trip PNG, JPG, JPEG, and WEBP locally', async () => {
  const samples = [
    {
      bytes: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      ),
      mime: 'image/png',
      ext: 'png',
    },
    {
      bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]),
      mime: 'image/jpeg',
      ext: 'jpg',
    },
    {
      bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xd9]),
      mime: 'image/jpeg',
      ext: 'jpg',
    },
    {
      bytes: Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 \x04\x00\x00\x00\x00\x00\x00\x00', 'binary'),
      mime: 'image/webp',
      ext: 'webp',
    },
  ];

  for (const sample of samples) {
    const stored = await saveUploadedMedia({
      buffer: sample.bytes,
      folderInput: 'services',
    });
    assert.equal(stored.storage, 'local');
    assert.equal(stored.folder, 'services');
    assert.equal(stored.mime, sample.mime);
    assert.equal(stored.bytes, sample.bytes.length);
    assert.ok(stored.url.startsWith('/media/services/'));
    assert.ok(stored.filename.endsWith(`.${sample.ext}`));

    const diskPath = resolveSafeUploadPath('services', stored.filename);
    assert.ok(diskPath && fs.existsSync(diskPath));

    const deleted = await deleteUploadedMediaUrl(stored.url);
    assert.equal(deleted, true);
    assert.equal(fs.existsSync(diskPath!), false);
  }
});

test('detectSvgIconBuffer permits safe SVG icons and blocks unsafe script/event payloads', async () => {
  const safeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>');
  const unsafeScriptSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const unsafeEventSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>');

  assert.deepEqual(detectSvgIconBuffer(safeSvg), {
    kind: 'image',
    ext: 'svg',
    mime: 'image/svg+xml',
  });
  assert.equal(detectSvgIconBuffer(unsafeScriptSvg), null);
  assert.equal(detectSvgIconBuffer(unsafeEventSvg), null);

  assert.equal(sanitizeMediaFolder('icons'), 'icons');
  assert.equal(sanitizeMediaFolder('website-bg'), 'website-bg');

  const storedSvg = await saveUploadedMedia({
    buffer: safeSvg,
    folderInput: 'icons',
  });
  assert.equal(storedSvg.mime, 'image/svg+xml');
  assert.ok(storedSvg.url.startsWith('/media/icons/'));
  assert.ok(storedSvg.filename.endsWith('.svg'));

  const deleted = await deleteUploadedMediaUrl(storedSvg.url);
  assert.equal(deleted, true);
});
