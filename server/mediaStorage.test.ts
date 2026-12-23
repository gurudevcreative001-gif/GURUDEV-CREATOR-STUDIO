import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import {
  classifyR2Error,
  createR2S3Client,
  deleteUploadedMediaUrl,
  detectFontMagicBytes,
  detectImageMagicBytes,
  detectPdfMagicBytes,
  getContentTypeForExtension,
  getR2Config,
  getR2DiagnosticStatus,
  probeR2Connection,
  resolveSafeUploadPath,
  sanitizeMediaFolder,
  saveCustomerOrderAttachment,
  saveUploadedMedia,
  setR2ClientFactoryForTest,
  UpstreamStorageError,
} from './mediaStorage.ts';

const VALID_ACCOUNT_ID = '0123456789abcdef0123456789abcdef';

function withR2Env(
  overrides: Partial<Record<string, string>>,
  fn: () => Promise<void> | void
): Promise<void> | void {
  const prev = { ...process.env };
  process.env.R2_ACCOUNT_ID = VALID_ACCOUNT_ID;
  process.env.R2_ACCESS_KEY_ID = 'test-access-key';
  process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
  process.env.R2_BUCKET_NAME = 'gurudev-media';
  process.env.R2_PUBLIC_URL = 'https://cdn.gurudevdesigns.in';
  delete process.env.R2_ENDPOINT;

  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  const restore = () => {
    setR2ClientFactoryForTest(null);
    process.env = prev;
  };

  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).then === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
    return;
  } catch (err) {
    restore();
    throw err;
  }
}

const PNG_SAMPLE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const JPG_SAMPLE = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0xff, 0xd9,
]);
const JPEG_EXIF_SAMPLE = Buffer.from([
  0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x01, 0x00, 0xff, 0xd9,
]);
const WEBP_SAMPLE = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 \x04\x00\x00\x00\x00\x00\x00\x00', 'binary');

test('detectImageMagicBytes validates PNG/JPG/JPEG/WEBP/GIF and rejects SVG/HTML scripts', () => {
  assert.deepEqual(detectImageMagicBytes(PNG_SAMPLE), { kind: 'image', ext: 'png', mime: 'image/png' });
  assert.deepEqual(detectImageMagicBytes(JPG_SAMPLE), { kind: 'image', ext: 'jpg', mime: 'image/jpeg' });
  assert.deepEqual(detectImageMagicBytes(JPEG_EXIF_SAMPLE), { kind: 'image', ext: 'jpg', mime: 'image/jpeg' });
  assert.deepEqual(detectImageMagicBytes(WEBP_SAMPLE), { kind: 'image', ext: 'webp', mime: 'image/webp' });

  const gifHeader = Buffer.from('GIF89a123456', 'ascii');
  assert.deepEqual(detectImageMagicBytes(gifHeader), { kind: 'image', ext: 'gif', mime: 'image/gif' });

  const svgPayload = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
  assert.equal(detectImageMagicBytes(svgPayload), null);
});

test('R2 S3 client uses canonical endpoint, region auto, and path-style addressing', async () => {
  await withR2Env(
    {
      R2_ACCOUNT_ID: `"${VALID_ACCOUNT_ID}"`,
      R2_ENDPOINT: `https://gurudev-media.${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com/`,
    },
    async () => {
      const cfg = getR2Config();
      assert.ok(cfg);
      assert.equal(cfg.accountId, VALID_ACCOUNT_ID);
      assert.equal(cfg.region, 'auto');
      assert.equal(cfg.endpointHost, `${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);
      assert.equal(cfg.endpointUrl, `https://${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);

      const s3 = createR2S3Client(cfg);
      assert.equal(await s3.config.region(), 'auto');
      assert.equal(s3.config.forcePathStyle, true);
      const endpoint = await s3.config.endpoint?.();
      assert.equal(endpoint?.hostname, `${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);
      assert.equal(endpoint?.protocol, 'https:');
    }
  );
});

test('R2 S3 SDK uploads PNG, JPG, JPEG, and WEBP with proper metadata and supports HeadBucket probe + DeleteObject', async () => {
  await withR2Env({}, async () => {
    const sentCommands: unknown[] = [];
    setR2ClientFactoryForTest(() => ({
      send: async (cmd: unknown) => {
        sentCommands.push(cmd);
        return {} as never;
      },
    }));

    const probe = await probeR2Connection();
    assert.equal(probe.ok, true);
    assert.equal(probe.region, 'auto');
    assert.equal(probe.bucketName, 'gurudev-media');
    assert.ok(sentCommands[0] instanceof HeadBucketCommand);

    const samples = [
      { label: 'PNG', buffer: PNG_SAMPLE, expectedExt: 'png', expectedMime: 'image/png' },
      { label: 'JPG', buffer: JPG_SAMPLE, expectedExt: 'jpg', expectedMime: 'image/jpeg' },
      { label: 'JPEG', buffer: JPEG_EXIF_SAMPLE, expectedExt: 'jpg', expectedMime: 'image/jpeg' },
      { label: 'WEBP', buffer: WEBP_SAMPLE, expectedExt: 'webp', expectedMime: 'image/webp' },
    ];

    for (const sample of samples) {
      const result = await saveUploadedMedia({
        buffer: sample.buffer,
        folderInput: 'services',
      });
      assert.equal(result.storage, 'r2', `${sample.label} should use R2`);
      assert.equal(result.folder, 'services');
      assert.equal(result.mime, sample.expectedMime);
      assert.equal(result.bytes, sample.buffer.length);
      assert.ok(result.filename.endsWith(`.${sample.expectedExt}`));
      assert.equal(result.objectKey, `services/${result.filename}`);
      assert.equal(result.url, `https://cdn.gurudevdesigns.in/services/${result.filename}`);
      assert.ok(!Number.isNaN(Date.parse(result.uploadedAt)));

      const lastCmd = sentCommands[sentCommands.length - 1];
      assert.ok(lastCmd instanceof PutObjectCommand);
      assert.equal(lastCmd.input.Bucket, 'gurudev-media');
      assert.equal(lastCmd.input.Key, result.objectKey);
      assert.equal(lastCmd.input.ContentType, sample.expectedMime);
      assert.equal(lastCmd.input.ContentLength, sample.buffer.length);
      assert.equal(
        lastCmd.input.CacheControl,
        'public, max-age=300, stale-while-revalidate=600, must-revalidate'
      );

      const deleted = await deleteUploadedMediaUrl(`${result.url}?v=1700000000`);
      assert.equal(deleted, true);
      const deleteCmd = sentCommands[sentCommands.length - 1];
      assert.ok(deleteCmd instanceof DeleteObjectCommand);
      assert.equal(deleteCmd.input.Key, result.objectKey);
    }
  });
});

test('R2 error classifier maps SSL/TLS handshake failure, auth error, and missing bucket accurately without faking success', async () => {
  await withR2Env({}, async () => {
    const cfg = getR2Config()!;
    const tlsErr = new Error('fetch failed');
    (tlsErr as Error & { cause?: unknown }).cause = {
      code: 'ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE',
      message: 'SSL routines:ssl3_read_bytes:ssl/tls alert handshake failure',
    };

    setR2ClientFactoryForTest(() => ({
      send: async () => {
        throw tlsErr;
      },
    }));

    await assert.rejects(
      () => saveUploadedMedia({ buffer: PNG_SAMPLE, folderInput: 'services' }),
      (err: unknown) => {
        assert.ok(err instanceof UpstreamStorageError);
        assert.equal(err.statusCode, 502);
        assert.equal(err.errorCode, 'ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE');
        assert.match(err.message, /SSL\/TLS handshake failed/i);
        assert.match(err.message, /32-character Cloudflare Account ID/i);
        return true;
      }
    );

    const probeFail = await probeR2Connection();
    assert.equal(probeFail.ok, false);
    assert.equal(probeFail.errorCode, 'ERR_SSL_SSL/TLS_ALERT_HANDSHAKE_FAILURE');

    const authErr = Object.assign(new Error('SignatureDoesNotMatch'), {
      name: 'SignatureDoesNotMatch',
      $metadata: { httpStatusCode: 403 },
    });
    const mappedAuth = classifyR2Error(authErr, cfg, 'upload');
    assert.equal(mappedAuth.statusCode, 502);
    assert.match(mappedAuth.message, /authentication failed/i);

    const bucketErr = Object.assign(new Error('The specified bucket does not exist'), {
      name: 'NoSuchBucket',
      $metadata: { httpStatusCode: 404 },
    });
    const mappedBucket = classifyR2Error(bucketErr, cfg, 'upload');
    assert.equal(mappedBucket.errorCode, 'NoSuchBucket');
  });
});

test('getR2DiagnosticStatus warns when R2_ACCOUNT_ID is malformed or R2_ENDPOINT uses r2.dev', async () => {
  await withR2Env(
    {
      R2_ACCOUNT_ID: 'short-invalid-account',
      R2_ENDPOINT: 'https://pub-123456.r2.dev',
    },
    () => {
      const status = getR2DiagnosticStatus();
      assert.equal(status.configured, true);
      assert.equal(status.r2Host, 'short-invalid-account.r2.cloudflarestorage.com');
      assert.ok(status.warnings.some((w) => w.includes('32-character hexadecimal')));
      assert.ok(status.warnings.some((w) => w.includes('r2.dev')));
    }
  );
});

test('R2 endpoint normalizer auto-corrects bucket-name subdomains to canonical account endpoint to prevent TLS handshake failure', async () => {
  await withR2Env(
    {
      R2_ACCOUNT_ID: VALID_ACCOUNT_ID,
      R2_ENDPOINT: 'https://gurudev-bucket.r2.cloudflarestorage.com',
    },
    () => {
      const cfg = getR2Config();
      assert.ok(cfg);
      assert.equal(cfg.accountId, VALID_ACCOUNT_ID);
      assert.equal(cfg.endpointHost, `${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);
      assert.equal(cfg.endpointUrl, `https://${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);

      const status = getR2DiagnosticStatus();
      assert.equal(status.configured, true);
      assert.ok(status.warnings.some((w) => w.includes('auto-corrected to canonical endpoint')));
    }
  );
});

test('R2 configuration auto-extracts account ID when R2_ACCOUNT_ID is omitted but canonical endpoint is provided', async () => {
  await withR2Env(
    {
      R2_ACCOUNT_ID: undefined,
      R2_ENDPOINT: `https://${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    },
    () => {
      const cfg = getR2Config();
      assert.ok(cfg);
      assert.equal(cfg.accountId, VALID_ACCOUNT_ID);
      assert.equal(cfg.endpointHost, `${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);

      const status = getR2DiagnosticStatus();
      assert.equal(status.configured, true);
      assert.equal(status.missingFields.length, 0);
      assert.ok(status.warnings.some((w) => w.includes('auto-extracted from R2_ENDPOINT')));
    }
  );
});

test('R2 diagnostic detects and warns on account ID mismatch between R2_ACCOUNT_ID and R2_ENDPOINT', async () => {
  const OTHER_ACCOUNT_ID = 'fedcba9876543210fedcba9876543210';
  await withR2Env(
    {
      R2_ACCOUNT_ID: VALID_ACCOUNT_ID,
      R2_ENDPOINT: `https://${OTHER_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    },
    () => {
      const status = getR2DiagnosticStatus();
      assert.equal(status.configured, true);
      assert.ok(status.warnings.some((w) => w.includes('Account ID mismatch')));
      const cfg = getR2Config();
      assert.ok(cfg);
      assert.equal(cfg.accountId, VALID_ACCOUNT_ID);
      assert.equal(cfg.endpointHost, `${VALID_ACCOUNT_ID}.r2.cloudflarestorage.com`);
    }
  );
});

test('detectPdfMagicBytes and saveCustomerOrderAttachment support order PDFs/images and reject SVG', async () => {
  const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF', 'ascii');
  assert.deepEqual(detectPdfMagicBytes(pdfBuf), {
    kind: 'pdf',
    ext: 'pdf',
    mime: 'application/pdf',
  });
  assert.equal(detectPdfMagicBytes(Buffer.from('<svg></svg>', 'utf8')), null);

  const savedPdf = await saveCustomerOrderAttachment({ buffer: pdfBuf });
  assert.equal(savedPdf.folder, 'order-uploads');
  assert.equal(savedPdf.mime, 'application/pdf');
  assert.ok(savedPdf.url.startsWith('/media/order-uploads/'));
  const diskPath = resolveSafeUploadPath('order-uploads', savedPdf.filename);
  assert.ok(diskPath && fs.existsSync(diskPath));
  assert.equal(await deleteUploadedMediaUrl(savedPdf.url), true);

  await assert.rejects(() =>
    saveCustomerOrderAttachment({ buffer: Buffer.from('<svg onload="x"></svg>', 'utf8') })
  );
});

test('resolveSafeUploadPath prevents directory traversal outside upload root', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-media-test-'));
  try {
    const valid = resolveSafeUploadPath('gallery', '170000-abcdef.png', tmpRoot);
    assert.ok(valid);
    assert.ok(valid.startsWith(tmpRoot + path.sep));

    assert.equal(resolveSafeUploadPath('gallery', '../secret.png', tmpRoot), null);
    assert.equal(resolveSafeUploadPath('../etc', 'passwd.png', tmpRoot), null);
    assert.equal(resolveSafeUploadPath('unknown', 'test.png', tmpRoot), null);
    assert.equal(resolveSafeUploadPath('gallery', 'bad.svg', tmpRoot), null);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('sanitizeMediaFolder defaults invalid folders safely to gallery', () => {
  assert.equal(sanitizeMediaFolder('banner'), 'banner');
  assert.equal(sanitizeMediaFolder('SLIDER'), 'slider');
  assert.equal(sanitizeMediaFolder('fonts'), 'fonts');
  assert.equal(sanitizeMediaFolder('../../evil'), 'gallery');
});

test('detectFontMagicBytes and saveUploadedMedia validate ttf, otf, woff, woff2 and reject fakes', async () => {
  const ttfBuf = Buffer.from([0x00, 0x01, 0x00, 0x00, 0x00, 0x0f, 0x00, 0x80, 0x00, 0x03, 0x00, 0x70]);
  const otfBuf = Buffer.from('OTTO\x00\x0a\x00\x80\x00\x03\x00\x20', 'binary');
  const woffBuf = Buffer.from('wOFF\x00\x01\x00\x00\x00\x00\x00\x10', 'binary');
  const woff2Buf = Buffer.from('wOF2\x00\x01\x00\x00\x00\x00\x00\x10', 'binary');
  const htmlFake = Buffer.from('<!doctype html><script>alert(1)</script>', 'utf8');

  assert.deepEqual(detectFontMagicBytes(ttfBuf), { kind: 'font', ext: 'ttf', mime: 'font/ttf' });
  assert.deepEqual(detectFontMagicBytes(otfBuf), { kind: 'font', ext: 'otf', mime: 'font/otf' });
  assert.deepEqual(detectFontMagicBytes(woffBuf), { kind: 'font', ext: 'woff', mime: 'font/woff' });
  assert.deepEqual(detectFontMagicBytes(woff2Buf), { kind: 'font', ext: 'woff2', mime: 'font/woff2' });
  assert.equal(detectFontMagicBytes(htmlFake), null);

  assert.equal(getContentTypeForExtension('brand.ttf'), 'font/ttf');
  assert.equal(getContentTypeForExtension('brand.otf'), 'font/otf');
  assert.equal(getContentTypeForExtension('brand.woff'), 'font/woff');
  assert.equal(getContentTypeForExtension('brand.woff2'), 'font/woff2');

  const saved = await saveUploadedMedia({ buffer: woff2Buf, folderInput: 'fonts' });
  assert.equal(saved.folder, 'fonts');
  assert.equal(saved.mime, 'font/woff2');
  assert.ok(saved.url.startsWith('/media/fonts/') && saved.url.endsWith('.woff2'));
  const diskPath = resolveSafeUploadPath('fonts', saved.filename);
  assert.ok(diskPath && fs.existsSync(diskPath));
  assert.equal(await deleteUploadedMediaUrl(saved.url), true);

  await assert.rejects(() => saveUploadedMedia({ buffer: htmlFake, folderInput: 'fonts' }));
  await assert.rejects(() => saveUploadedMedia({ buffer: PNG_SAMPLE, folderInput: 'fonts' }));
  await assert.rejects(() => saveUploadedMedia({ buffer: woff2Buf, folderInput: 'gallery' }));
});
