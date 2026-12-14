import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeServerOrderIdKey,
  computeServerPhoneKey,
  maskMobileNumber,
  normalizeIndianMobileLast10,
  normalizeOrderIdInput,
  SlidingWindowRateLimiter,
  verifyFirebaseAdminIdToken,
  verifyRazorpaySignature,
} from './server/securityUtils.ts';
import { resolveAuthoritativePricing } from './server/firestoreRest.ts';
import {
  deleteUploadedMediaUrl,
  getContentTypeForExtension,
  getR2DiagnosticStatus,
  MAX_MEDIA_BYTES,
  MAX_VIDEO_BYTES,
  probeR2Connection,
  resolveSafeUploadPath,
  saveCustomerOrderAttachment,
  saveUploadedMedia,
  UpstreamStorageError,
} from './server/mediaStorage.ts';
import { isAllowedProxyMediaUrl } from './server/mediaProxy.ts';

const PORT = Number(process.env.PORT) || 3000;
const BOOTSTRAPPED_ADMIN_EMAIL = 'shubhpatel909455@gmail.com';

function readFirebaseConfig(): { projectId: string; databaseId: string } {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: parsed.projectId || 'mercurial-region-hct7q',
      databaseId: parsed.firestoreDatabaseId || '(default)',
    };
  } catch {
    return {
      projectId: 'mercurial-region-hct7q',
      databaseId: '(default)',
    };
  }
}

const FIREBASE_CONFIG = readFirebaseConfig();
const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId;
const FIREBASE_DATABASE_ID = FIREBASE_CONFIG.databaseId;
const rateLimiter = new SlidingWindowRateLimiter();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return { keyId, keySecret };
}

function buildRazorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

function computeLiveBuildId(): string {
  try {
    const distHtml = path.resolve(process.cwd(), 'dist', 'index.html');
    if (fs.existsSync(distHtml)) {
      const content = fs.readFileSync(distHtml, 'utf8');
      return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
    }
  } catch {
    // Fall back to server boot fingerprint
  }
  return crypto.createHash('sha256').update(String(process.pid) + ':' + Date.now()).digest('hex').slice(0, 16);
}

const LIVE_BUILD_ID = computeLiveBuildId();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const configuredOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const appUrlOrigin = (() => {
    const raw = (process.env.APP_URL || '').trim();
    if (!raw || raw === 'MY_APP_URL') return '';
    try {
      return new URL(raw).origin;
    } catch {
      return '';
    }
  })();

  const isAllowedCorsOrigin = (originHeader: string | undefined): string | null => {
    if (!originHeader) return null;
    try {
      const parsed = new URL(originHeader);
      const origin = parsed.origin;
      if (appUrlOrigin && origin === appUrlOrigin) return origin;
      if (configuredOrigins.includes(origin)) return origin;
      if (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.endsWith('.run.app') ||
        parsed.hostname.endsWith('.aistudio.google.com') ||
        parsed.hostname.endsWith('.web.app') ||
        parsed.hostname.endsWith('.firebaseapp.com')
      ) {
        return origin;
      }
    } catch {
      return null;
    }
    return null;
  };

  // Origin-aware CORS & no-cache headers for /api and /media endpoints
  app.use(['/api', '/media'], (req: Request, res: Response, next) => {
    const allowedOrigin = isAllowedCorsOrigin(req.headers.origin);
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Media-Folder');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Ensure API endpoints are never cached by Android WebView or intermediate proxies
  app.use('/api', (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const { keyId, keySecret } = getRazorpayCredentials();
    res.json({
      ok: true,
      razorpayConfigured: Boolean(keyId && keySecret),
    });
  });

  app.get('/api/version', (_req: Request, res: Response) => {
    res.json({
      buildId: LIVE_BUILD_ID,
      timestamp: Date.now(),
    });
  });

  // Rate-limited phone lookup resolver -> returns hashed phoneKey for live Firestore onSnapshot
  app.post('/api/orders/lookup-phone', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { mobile?: string; honeypot?: string };

    if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
      res.status(400).json({ error: 'Invalid lookup request.' });
      return;
    }

    const ipLimit = rateLimiter.check(`lookup-ip:${ip}`, 25, 60_000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        error: `Too many order lookups. Please wait ${ipLimit.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }

    const mobileLast10 = normalizeIndianMobileLast10(body.mobile || '');
    if (!mobileLast10) {
      res.status(400).json({
        error: 'Please enter a valid 10-digit WhatsApp mobile number.',
      });
      return;
    }

    const phoneKey = computeServerPhoneKey(mobileLast10);
    const phoneLimit = rateLimiter.check(`lookup-phone:${phoneKey}`, 15, 60_000);
    if (!phoneLimit.allowed) {
      res.setHeader('Retry-After', String(phoneLimit.retryAfterSeconds));
      res.status(429).json({
        error: `Lookup rate limit reached for this number. Retry in ${phoneLimit.retryAfterSeconds}s.`,
      });
      return;
    }

    res.json({
      phoneKey,
      maskedMobile: maskMobileNumber(mobileLast10),
    });
  });

  // Rate-limited Order ID lookup resolver -> returns hashed orderIdKey for live Firestore onSnapshot
  app.post('/api/orders/lookup-id', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const body = (req.body || {}) as { orderId?: string; honeypot?: string };

    if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
      res.status(400).json({ error: 'Invalid lookup request.' });
      return;
    }

    const ipLimit = rateLimiter.check(`lookup-ip:${ip}`, 30, 60_000);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        error: `Too many order lookups. Please wait ${ipLimit.retryAfterSeconds} seconds and try again.`,
      });
      return;
    }

    const orderId = normalizeOrderIdInput(body.orderId || '');
    if (!orderId) {
      res.status(400).json({
        error: 'Please enter a valid Order ID (e.g. GD-261127-4829).',
      });
      return;
    }

    const orderIdKey = computeServerOrderIdKey(orderId);
    const orderLimit = rateLimiter.check(`lookup-order:${orderIdKey}`, 25, 60_000);
    if (!orderLimit.allowed) {
      res.setHeader('Retry-After', String(orderLimit.retryAfterSeconds));
      res.status(429).json({
        error: `Lookup rate limit reached for this order. Retry in ${orderLimit.retryAfterSeconds}s.`,
      });
      return;
    }

    res.json({
      orderId,
      orderIdKey,
    });
  });

  // Centralized server-side pricing calculation endpoint (reads live Firestore catalog & settings)
  app.post('/api/pricing/calculate', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { serviceId?: string };
    const serviceId = String(body.serviceId || '').trim();
    if (!serviceId || !/^[a-zA-Z0-9_\-]+$/.test(serviceId)) {
      res.status(400).json({ error: 'Valid serviceId is required.' });
      return;
    }

    const resolved = await resolveAuthoritativePricing({
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID,
      serviceId,
    });

    if (!resolved) {
      res.status(404).json({ error: 'Design service not found.' });
      return;
    }

    res.json({
      serviceId: resolved.service.id,
      serviceName: resolved.service.name,
      pricing: resolved.pricing,
      source: resolved.source,
    });
  });

  // Publishable Razorpay capability check (never exposes keySecret)
  app.get('/api/payments/razorpay/config', (_req: Request, res: Response) => {
    const { keyId, keySecret } = getRazorpayCredentials();
    res.json({
      configured: Boolean(keyId && keySecret),
      keyId: keyId && keySecret ? keyId : '',
    });
  });

  // Creates a real Razorpay Order server-side before launching Razorpay Checkout
  app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const limit = rateLimiter.check(`rzp-create:${ip}`, 20, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({ error: 'Too many payment attempts. Please wait a moment.' });
      return;
    }

    const { keyId, keySecret } = getRazorpayCredentials();
    if (!keyId || !keySecret) {
      res.status(503).json({
        error:
          'Razorpay server credentials are not configured yet. Please pay using Scan & Pay QR / UPI Payment, or add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment secrets.',
        code: 'RAZORPAY_NOT_CONFIGURED',
      });
      return;
    }

    const body = (req.body || {}) as {
      amountInInr?: number;
      receipt?: string;
      serviceId?: string;
      serviceName?: string;
      customerName?: string;
    };

    const clientAmount = Math.round(Number(body.amountInInr) || 0);
    let amountInInr = clientAmount;
    const serviceId = String(body.serviceId || '').trim();

    if (serviceId) {
      const resolved = await resolveAuthoritativePricing({
        projectId: FIREBASE_PROJECT_ID,
        databaseId: FIREBASE_DATABASE_ID,
        serviceId,
      });
      if (!resolved) {
        res.status(404).json({ error: 'Selected design service could not be verified.' });
        return;
      }
      amountInInr = resolved.pricing.finalOfferPrice;
      if (clientAmount > 0 && clientAmount !== amountInInr) {
        res.status(409).json({
          error: `Service price updated to ₹${amountInInr}. Please review the updated payable amount before paying.`,
          authoritativePricing: resolved.pricing,
        });
        return;
      }
    }

    if (amountInInr < 1 || amountInInr > 1_000_000) {
      res.status(400).json({ error: 'Invalid payable amount for Razorpay checkout.' });
      return;
    }

    const receipt = String(body.receipt || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9\-_]/g, '')
      .slice(0, 40);

    if (receipt.length < 4) {
      res.status(400).json({ error: 'Valid order receipt ID is required.' });
      return;
    }

    try {
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: buildRazorpayAuthHeader(keyId, keySecret),
        },
        body: JSON.stringify({
          amount: amountInInr * 100,
          currency: 'INR',
          receipt,
          payment_capture: 1,
          notes: {
            serviceName: String(body.serviceName || '').slice(0, 100),
            customerName: String(body.customerName || '').slice(0, 80),
          },
        }),
      });

      const rzpJson = (await rzpRes.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        error?: { description?: string };
      };

      if (!rzpRes.ok || !rzpJson.id) {
        res.status(502).json({
          error: rzpJson.error?.description || 'Failed to initialize Razorpay order.',
        });
        return;
      }

      res.json({
        razorpayOrderId: rzpJson.id,
        amountPaise: rzpJson.amount ?? amountInInr * 100,
        currency: rzpJson.currency || 'INR',
        keyId,
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Razorpay payment gateway right now.' });
    }
  });

  // Verifies HMAC-SHA256 signature AND checks live Razorpay Payments API for captured status
  app.post('/api/payments/razorpay/verify', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const limit = rateLimiter.check(`rzp-verify:${ip}`, 25, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      res.status(429).json({ error: 'Too many verification attempts. Please wait a moment.' });
      return;
    }

    const { keyId, keySecret } = getRazorpayCredentials();
    if (!keyId || !keySecret) {
      res.status(503).json({ error: 'Razorpay verification is not configured on the server.' });
      return;
    }

    const body = (req.body || {}) as {
      razorpayOrderId?: string;
      razorpayPaymentId?: string;
      razorpaySignature?: string;
      expectedAmountInInr?: number;
      serviceId?: string;
    };

    const razorpayOrderId = String(body.razorpayOrderId || '').trim();
    const razorpayPaymentId = String(body.razorpayPaymentId || '').trim();
    const razorpaySignature = String(body.razorpaySignature || '').trim();
    let expectedAmountInInr = Math.round(Number(body.expectedAmountInInr) || 0);
    const serviceId = String(body.serviceId || '').trim();

    if (serviceId) {
      const resolved = await resolveAuthoritativePricing({
        projectId: FIREBASE_PROJECT_ID,
        databaseId: FIREBASE_DATABASE_ID,
        serviceId,
      });
      if (!resolved) {
        res.status(404).json({ error: 'Selected design service could not be verified.' });
        return;
      }
      expectedAmountInInr = resolved.pricing.finalOfferPrice;
    }

    if (
      !/^order_[A-Za-z0-9]{6,40}$/.test(razorpayOrderId) ||
      !/^pay_[A-Za-z0-9]{6,40}$/.test(razorpayPaymentId) ||
      expectedAmountInInr < 1
    ) {
      res.status(400).json({ error: 'Invalid Razorpay payment verification payload.' });
      return;
    }

    const sigValid = verifyRazorpaySignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret,
    });

    if (!sigValid) {
      res.status(400).json({ error: 'Razorpay signature verification failed.' });
      return;
    }

    try {
      const authHeader = buildRazorpayAuthHeader(keyId, keySecret);
      const payRes = await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`, {
        headers: { Authorization: authHeader },
      });

      if (!payRes.ok) {
        res.status(502).json({ error: 'Unable to confirm payment status with Razorpay API.' });
        return;
      }

      let paymentData = (await payRes.json()) as {
        id?: string;
        order_id?: string;
        status?: string;
        amount?: number;
        currency?: string;
        method?: string;
      };

      if (
        paymentData.order_id !== razorpayOrderId ||
        paymentData.currency !== 'INR' ||
        paymentData.amount !== expectedAmountInInr * 100
      ) {
        res.status(400).json({ error: 'Razorpay payment details do not match order amount.' });
        return;
      }

      if (paymentData.status === 'authorized') {
        const capRes = await fetch(
          `https://api.razorpay.com/v1/payments/${razorpayPaymentId}/capture`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
            },
            body: JSON.stringify({
              amount: expectedAmountInInr * 100,
              currency: 'INR',
            }),
          }
        );
        if (capRes.ok) {
          paymentData = (await capRes.json()) as typeof paymentData;
        }
      }

      if (paymentData.status !== 'captured') {
        res.status(400).json({
          error: `Payment is not captured yet (current status: ${paymentData.status || 'unknown'}).`,
        });
        return;
      }

      res.json({
        verified: true,
        paymentStatus: 'PAYMENT VERIFIED',
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
        method: paymentData.method || 'razorpay',
      });
    } catch {
      res.status(502).json({ error: 'Payment gateway verification request failed.' });
    }
  });

  // Admin-only live Razorpay payment lookup from Admin Dashboard
  app.post('/api/payments/razorpay/verify-admin', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }

    try {
      await verifyFirebaseAdminIdToken(token, FIREBASE_PROJECT_ID, BOOTSTRAPPED_ADMIN_EMAIL);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Admin verification failed.',
      });
      return;
    }

    const { keyId, keySecret } = getRazorpayCredentials();
    if (!keyId || !keySecret) {
      res.status(503).json({ error: 'Razorpay server keys are not configured.' });
      return;
    }

    const body = (req.body || {}) as { razorpayPaymentId?: string };
    const paymentId = String(body.razorpayPaymentId || '').trim();
    if (!/^pay_[A-Za-z0-9]{6,40}$/.test(paymentId)) {
      res.status(400).json({ error: 'Invalid Razorpay Payment ID.' });
      return;
    }

    try {
      const payRes = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, {
        headers: { Authorization: buildRazorpayAuthHeader(keyId, keySecret) },
      });
      const payData = (await payRes.json()) as {
        id?: string;
        status?: string;
        amount?: number;
        currency?: string;
        method?: string;
        error?: { description?: string };
      };
      if (!payRes.ok) {
        res.status(502).json({
          error: payData.error?.description || 'Failed to fetch payment from Razorpay.',
        });
        return;
      }
      res.json({
        id: payData.id,
        status: payData.status,
        amountInInr: Math.round((Number(payData.amount) || 0) / 100),
        currency: payData.currency || 'INR',
        method: payData.method || '',
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Razorpay API.' });
    }
  });

  // Serve uploaded website photos & gallery assets cleanly before Vite/static fallbacks
  app.get('/media/:folder/:filename', async (req: Request, res: Response) => {
    const safePath = resolveSafeUploadPath(req.params.folder, req.params.filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    const contentType = getContentTypeForExtension(safePath);
    res.setHeader('Content-Type', contentType);
    if (contentType === 'application/pdf') {
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(safePath);
  });

  // Rate-limited customer payment screenshot / attachment upload endpoint (image or PDF up to 8MB)
  app.post(
    '/api/orders/media/upload',
    express.raw({
      type: [
        'image/png',
        'image/x-png',
        'image/jpeg',
        'image/jpg',
        'image/pjpeg',
        'image/webp',
        'image/gif',
        'application/pdf',
        'application/octet-stream',
      ],
      limit: MAX_MEDIA_BYTES + 1024 * 1024,
    }),
    async (req: Request, res: Response) => {
      const ip = getClientIp(req);
      const limit = rateLimiter.check(`order-upload:${ip}`, 25, 60_000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSeconds));
        res.status(429).json({ error: 'Too many uploads. Please wait a moment and try again.' });
        return;
      }

      const rawBody = req.body;
      if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        res.status(400).json({ error: 'Please select a valid screenshot image or PDF.' });
        return;
      }

      try {
        const result = await saveCustomerOrderAttachment({ buffer: rawBody });
        res.json(result);
      } catch (err) {
        const statusCode = err instanceof UpstreamStorageError ? err.statusCode : 400;
        const errorCode = err instanceof UpstreamStorageError ? err.errorCode : undefined;
        res.status(statusCode).json({
          error: err instanceof Error ? err.message : 'Failed to process payment attachment.',
          ...(errorCode ? { errorCode } : {}),
        });
      }
    }
  );

  // Admin-only media storage diagnostic check (never exposes credentials)
  app.get('/api/admin/media/status', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }

    try {
      await verifyFirebaseAdminIdToken(token, FIREBASE_PROJECT_ID, BOOTSTRAPPED_ADMIN_EMAIL);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Admin verification failed.',
      });
      return;
    }

    const status = getR2DiagnosticStatus();
    const shouldProbe = req.query.probe === '1' || req.query.probe === 'true';
    if (shouldProbe) {
      const probe = await probeR2Connection();
      res.json({ ...status, probe });
      return;
    }

    res.json(status);
  });

  // Admin-only authenticated binary media upload endpoint (images + MP4 videos)
  app.post(
    '/api/admin/media/upload',
    express.raw({
      type: [
        'image/png',
        'image/x-png',
        'image/jpeg',
        'image/jpg',
        'image/pjpeg',
        'image/webp',
        'image/gif',
        'video/mp4',
        'application/octet-stream',
      ],
      limit: MAX_VIDEO_BYTES + 2 * 1024 * 1024,
    }),
    async (req: Request, res: Response) => {
      const ip = getClientIp(req);
      const limit = rateLimiter.check(`admin-upload:${ip}`, 40, 60_000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSeconds));
        res.status(429).json({ error: 'Too many uploads. Please wait a moment.' });
        return;
      }

      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Admin authentication required to upload website photos.' });
        return;
      }

      try {
        await verifyFirebaseAdminIdToken(token, FIREBASE_PROJECT_ID, BOOTSTRAPPED_ADMIN_EMAIL);
      } catch (err) {
        res.status(403).json({
          error: err instanceof Error ? err.message : 'Admin verification failed.',
        });
        return;
      }

      const rawBody = req.body;
      if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
        res.status(400).json({ error: 'Please select a valid image file to upload.' });
        return;
      }

      const folderHeader = String(req.headers['x-media-folder'] || req.query.folder || 'gallery');
      try {
        const result = await saveUploadedMedia({
          buffer: rawBody,
          folderInput: folderHeader,
        });
        res.json(result);
      } catch (err) {
        const statusCode = err instanceof UpstreamStorageError ? err.statusCode : 400;
        const errorCode = err instanceof UpstreamStorageError ? err.errorCode : undefined;
        res.status(statusCode).json({
          error: err instanceof Error ? err.message : 'Failed to process uploaded image.',
          ...(errorCode ? { errorCode } : {}),
        });
      }
    }
  );

  // Admin-only authenticated media deletion endpoint
  app.delete('/api/admin/media/delete', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }

    try {
      await verifyFirebaseAdminIdToken(token, FIREBASE_PROJECT_ID, BOOTSTRAPPED_ADMIN_EMAIL);
    } catch (err) {
      res.status(403).json({
        error: err instanceof Error ? err.message : 'Admin verification failed.',
      });
      return;
    }

    const body = (req.body || {}) as { url?: string };
    const url = String(body.url || '').trim();
    if (!url) {
      res.status(400).json({ error: 'Media URL is required.' });
      return;
    }

    try {
      const deleted = await deleteUploadedMediaUrl(url);
      res.json({ deleted });
    } catch (err) {
      const statusCode = err instanceof UpstreamStorageError ? err.statusCode : 500;
      res.status(statusCode).json({
        error: err instanceof Error ? err.message : 'Failed to delete stored media asset.',
      });
    }
  });

  // Same-origin image proxy for Canvas rendering/export (Firebase Storage & configured R2 CDN only)
  app.get('/api/media/proxy', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    const extraOrigins = [process.env.R2_PUBLIC_URL || ''].filter(Boolean);
    if (!isAllowedProxyMediaUrl(rawUrl, extraOrigins)) {
      res.status(400).json({ error: 'Unsupported media URL for canvas proxy.' });
      return;
    }

    try {
      const upstream = await fetch(rawUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Upstream image returned HTTP ${upstream.status}.` });
        return;
      }
      const contentType = upstream.headers.get('content-type') || '';
      if (!contentType.toLowerCase().startsWith('image/')) {
        res.status(415).json({ error: 'Upstream asset is not a valid image.' });
        return;
      }
      const arrayBuffer = await upstream.arrayBuffer();
      if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 15 * 1024 * 1024) {
        res.status(413).json({ error: 'Image size exceeds canvas proxy limits.' });
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrayBuffer));
    } catch {
      res.status(502).json({ error: 'Could not load remote image for editor canvas.' });
    }
  });

  app.use(['/api', '/media'], (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint or media asset not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    app.use((req: Request, res: Response, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/media/') && !req.path.includes('.')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.includes(`${path.sep}src${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`gurudev_designs server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
