import {
  DeleteObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { HttpsProxyAgent } from 'https-proxy-agent';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';

export const ALLOWED_MEDIA_FOLDERS = [
  'banner',
  'slider',
  'gallery',
  'demo-gallery',
  'brand',
  'qr',
  'sections',
  'categories',
  'owner',
  'services',
  'service-logos',
  'menu-icons',
  'icons',
  'website-bg',
  'order-uploads',
  'fonts',
] as const;

export type MediaFolder = (typeof ALLOWED_MEDIA_FOLDERS)[number];

export interface DetectedMediaType {
  kind: 'image' | 'video' | 'pdf' | 'font';
  ext: 'png' | 'jpg' | 'webp' | 'gif' | 'svg' | 'mp4' | 'pdf' | 'ttf' | 'otf' | 'woff' | 'woff2';
  mime:
    | 'image/png'
    | 'image/jpeg'
    | 'image/webp'
    | 'image/gif'
    | 'image/svg+xml'
    | 'video/mp4'
    | 'application/pdf'
    | 'font/ttf'
    | 'font/otf'
    | 'font/woff'
    | 'font/woff2';
}

export type DetectedImageType = DetectedMediaType;

export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_FONT_BYTES = 10 * 1024 * 1024;
const SAFE_FILENAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,110}\.(png|jpg|jpeg|webp|gif|svg|mp4|pdf|ttf|otf|woff|woff2)$/;
const CLOUDFLARE_ACCOUNT_ID_PATTERN = /^[a-f0-9]{32}$/i;

export function getUploadRootDir(): string {
  return path.resolve(process.cwd(), 'uploads');
}

export function sanitizeMediaFolder(raw?: string): MediaFolder {
  const normalized = String(raw || '').trim().toLowerCase();
  if ((ALLOWED_MEDIA_FOLDERS as readonly string[]).includes(normalized)) {
    return normalized as MediaFolder;
  }
  return 'gallery';
}

export function detectImageMagicBytes(buffer: Buffer): DetectedMediaType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { kind: 'image', ext: 'png', mime: 'image/png' };
  }
  // JPEG / JPG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'image', ext: 'jpg', mime: 'image/jpeg' };
  }
  // GIF87a / GIF89a
  const header6 = buffer.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return { kind: 'image', ext: 'gif', mime: 'image/gif' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { kind: 'image', ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function detectSvgIconBuffer(buffer: Buffer): DetectedMediaType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 20 || buffer.length > 1024 * 1024) {
    return null;
  }
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  if (!lower.includes('<svg') || !lower.includes('</svg>')) {
    return null;
  }
  // Reject active script/event vectors inside SVG icons
  if (
    /<script[\s>]/i.test(text) ||
    /<foreignobject[\s>]/i.test(text) ||
    /\son[a-z]+\s*=/i.test(text) ||
    /javascript\s*:/i.test(text)
  ) {
    return null;
  }
  return { kind: 'image', ext: 'svg', mime: 'image/svg+xml' };
}

export function detectVideoMagicBytes(buffer: Buffer): DetectedMediaType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  // ISO Base Media File Format (MP4 / M4V): bytes 4..8 == 'ftyp'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { kind: 'video', ext: 'mp4', mime: 'video/mp4' };
  }
  return null;
}

export function detectPdfMagicBytes(buffer: Buffer): DetectedMediaType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return null;
  }
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { kind: 'pdf', ext: 'pdf', mime: 'application/pdf' };
  }
  return null;
}

export function detectFontMagicBytes(buffer: Buffer): DetectedMediaType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  const tag = buffer.subarray(0, 4).toString('ascii');
  // WOFF2: 'wOF2'
  if (tag === 'wOF2') {
    return { kind: 'font', ext: 'woff2', mime: 'font/woff2' };
  }
  // WOFF: 'wOFF'
  if (tag === 'wOFF') {
    return { kind: 'font', ext: 'woff', mime: 'font/woff' };
  }
  // OpenType CFF: 'OTTO'
  if (tag === 'OTTO') {
    return { kind: 'font', ext: 'otf', mime: 'font/otf' };
  }
  // TrueType SFNT: 0x00010000, 'true', or 'typ1'
  if (
    (buffer[0] === 0x00 && buffer[1] === 0x01 && buffer[2] === 0x00 && buffer[3] === 0x00) ||
    tag === 'true' ||
    tag === 'typ1'
  ) {
    return { kind: 'font', ext: 'ttf', mime: 'font/ttf' };
  }
  return null;
}

export function resolveSafeUploadPath(
  folder: string,
  filename: string,
  uploadRoot: string = getUploadRootDir(),
): string | null {
  const safeFolder = String(folder || '').trim().toLowerCase();
  if (!(ALLOWED_MEDIA_FOLDERS as readonly string[]).includes(safeFolder)) {
    return null;
  }
  const safeName = String(filename || '').trim();
  if (!SAFE_FILENAME_PATTERN.test(safeName)) {
    return null;
  }
  const resolvedRoot = path.resolve(uploadRoot);
  const resolvedTarget = path.resolve(resolvedRoot, safeFolder, safeName);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function getContentTypeForExtension(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.woff2')) return 'font/woff2';
  if (lower.endsWith('.woff')) return 'font/woff';
  if (lower.endsWith('.otf')) return 'font/otf';
  if (lower.endsWith('.ttf')) return 'font/ttf';
  return 'application/octet-stream';
}

export interface R2Config {
  accountId: string;
  endpointHost: string;
  endpointUrl: string;
  region: 'auto';
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

export interface R2DiagnosticStatus {
  configured: boolean;
  storageMode: 'r2' | 'local';
  missingFields: string[];
  r2Host: string | null;
  endpointUrl: string | null;
  region: 'auto';
  bucketName: string | null;
  publicUrl: string | null;
  warnings: string[];
}

export interface R2ProbeResult {
  ok: boolean;
  endpointUrl: string | null;
  region: 'auto';
  bucketName: string | null;
  message: string;
  errorCode?: string;
}

function cleanEnvValue(raw?: string): string {
  let clean = String(raw || '').trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith("'") && clean.endsWith("'"))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

export function isValidCloudflareAccountId(accountId: string): boolean {
  return CLOUDFLARE_ACCOUNT_ID_PATTERN.test(cleanEnvValue(accountId));
}

export function extractAccountIdFromEndpoint(endpointEnv?: string): string {
  const raw = cleanEnvValue(endpointEnv);
  if (!raw) return '';
  const match = /([a-f0-9]{32})(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com/i.exec(raw);
  return match ? match[1].toLowerCase() : '';
}

export function extractJurisdictionFromEndpoint(endpointEnv?: string): string {
  const raw = cleanEnvValue(endpointEnv);
  if (!raw) return '';
  const match = /\.(eu|fedramp)\.r2\.cloudflarestorage\.com/i.exec(raw);
  return match ? match[1].toLowerCase() : '';
}

export function normalizeR2AccountId(raw?: string): string {
  let clean = cleanEnvValue(raw);
  if (!clean) return '';
  clean = clean.replace(/^https?:\/\//i, '');
  clean = clean.split('/')[0] || '';
  clean = clean.replace(/\.(?:eu\.|fedramp\.)?r2\.cloudflarestorage\.com$/i, '');
  const hexMatch = /([a-f0-9]{32})/i.exec(clean);
  if (hexMatch) {
    return hexMatch[1].toLowerCase();
  }
  return clean.trim().toLowerCase();
}

export function normalizeR2EndpointHost(endpointEnv: string, accountId: string): string {
  const cleanAccount = normalizeR2AccountId(accountId);
  const rawEndpoint = cleanEnvValue(endpointEnv);
  const jurisdiction = extractJurisdictionFromEndpoint(rawEndpoint);
  const jurisdictionSuffix = jurisdiction ? `.${jurisdiction}` : '';

  if (cleanAccount && isValidCloudflareAccountId(cleanAccount)) {
    return `${cleanAccount}${jurisdictionSuffix}.r2.cloudflarestorage.com`;
  }

  const extractedFromEndpoint = extractAccountIdFromEndpoint(rawEndpoint);
  if (extractedFromEndpoint) {
    return `${extractedFromEndpoint}${jurisdictionSuffix}.r2.cloudflarestorage.com`;
  }

  if (rawEndpoint) {
    let stripped = rawEndpoint.replace(/^https?:\/\//i, '').split('/')[0] || '';
    stripped = stripped.replace(/:\d+$/, '').trim().toLowerCase();
    if (stripped) {
      if (/\.r2\.dev$/i.test(stripped) && cleanAccount) {
        return `${cleanAccount}.r2.cloudflarestorage.com`;
      }
      return stripped;
    }
  }

  return cleanAccount ? `${cleanAccount}.r2.cloudflarestorage.com` : '';
}

export function normalizeR2PublicUrl(raw: string): string {
  let clean = cleanEnvValue(raw).replace(/\/+$/, '');
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  return clean;
}

export function resolveR2EffectiveCredentials(env = process.env): {
  accountId: string;
  endpointHost: string;
  endpointUrl: string | null;
  region: 'auto';
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
  missingFields: string[];
  warnings: string[];
} {
  const rawAccount = cleanEnvValue(env.R2_ACCOUNT_ID);
  const rawEndpoint = cleanEnvValue(env.R2_ENDPOINT);
  const accountFromEndpoint = extractAccountIdFromEndpoint(rawEndpoint);
  let accountId = normalizeR2AccountId(rawAccount);

  const warnings: string[] = [];

  if (!accountId && accountFromEndpoint) {
    accountId = accountFromEndpoint;
    warnings.push(`R2_ACCOUNT_ID was omitted and auto-extracted from R2_ENDPOINT ("${accountFromEndpoint}").`);
  } else if (accountId && accountFromEndpoint && accountId !== accountFromEndpoint) {
    warnings.push(
      `Cloudflare Account ID mismatch: R2_ACCOUNT_ID is "${accountId}" but R2_ENDPOINT contains "${accountFromEndpoint}". Using R2_ACCOUNT_ID to ensure TLS certificate validity.`
    );
  }

  const endpointHost = normalizeR2EndpointHost(rawEndpoint, accountId);
  const accessKeyId = cleanEnvValue(env.R2_ACCESS_KEY_ID);
  const secretAccessKey = cleanEnvValue(env.R2_SECRET_ACCESS_KEY);
  const bucketName = cleanEnvValue(env.R2_BUCKET_NAME).replace(/^\/+|\/+$/g, '');
  const publicUrl = normalizeR2PublicUrl(env.R2_PUBLIC_URL || '');

  const missingFields: string[] = [];
  if (!accountId && !endpointHost) {
    missingFields.push('R2_ACCOUNT_ID');
  }
  if (!accessKeyId) missingFields.push('R2_ACCESS_KEY_ID');
  if (!secretAccessKey) missingFields.push('R2_SECRET_ACCESS_KEY');
  if (!bucketName) missingFields.push('R2_BUCKET_NAME');
  if (!publicUrl) missingFields.push('R2_PUBLIC_URL');

  if (rawAccount && rawAccount.includes('r2.cloudflarestorage.com')) {
    warnings.push('R2_ACCOUNT_ID contained a full URL/domain and was auto-normalized to account ID.');
  }
  if (accountId && !isValidCloudflareAccountId(accountId)) {
    warnings.push(
      'R2_ACCOUNT_ID does not look like a 32-character hexadecimal Cloudflare Account ID. Incorrect account IDs cause TLS handshake failures (EPROTO / alert 40) on Cloudflare R2.'
    );
  }
  if (rawEndpoint && /\.r2\.dev\b/i.test(rawEndpoint)) {
    warnings.push(
      'R2_ENDPOINT was set to an r2.dev public domain and was ignored; S3 API uploads must use https://ACCOUNT_ID.r2.cloudflarestorage.com.'
    );
  }
  if (rawEndpoint && rawEndpoint.includes('r2.cloudflarestorage.com')) {
    const rawHost = rawEndpoint.replace(/^https?:\/\//i, '').split('/')[0] || '';
    if (endpointHost && rawHost.toLowerCase() !== endpointHost.toLowerCase()) {
      warnings.push(
        `R2_ENDPOINT "${rawHost}" was auto-corrected to canonical endpoint "${endpointHost}" to prevent SSL/TLS handshake failures.`
      );
    }
  }
  if (endpointHost && /\.r2\.cloudflarestorage\.com$/i.test(endpointHost)) {
    const hostPrefix = endpointHost.replace(/\.(?:eu\.|fedramp\.)?r2\.cloudflarestorage\.com$/i, '');
    if (!isValidCloudflareAccountId(hostPrefix)) {
      warnings.push(
        `R2 endpoint host "${endpointHost}" does not start with a valid 32-character Cloudflare Account ID.`
      );
    }
  }
  if (publicUrl && !/^https:\/\//i.test(publicUrl)) {
    warnings.push('R2_PUBLIC_URL should use HTTPS.');
  }

  return {
    accountId,
    endpointHost,
    endpointUrl: endpointHost ? `https://${endpointHost}` : null,
    region: 'auto',
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
    missingFields,
    warnings,
  };
}

export function getR2DiagnosticStatus(): R2DiagnosticStatus {
  const resolved = resolveR2EffectiveCredentials();
  const configured = resolved.missingFields.length === 0;
  return {
    configured,
    storageMode: configured ? 'r2' : 'local',
    missingFields: resolved.missingFields,
    r2Host: resolved.endpointHost || null,
    endpointUrl: resolved.endpointUrl,
    region: 'auto',
    bucketName: resolved.bucketName || null,
    publicUrl: resolved.publicUrl || null,
    warnings: resolved.warnings,
  };
}

export function getR2Config(): R2Config | null {
  const resolved = resolveR2EffectiveCredentials();
  if (
    !resolved.endpointHost ||
    !resolved.accessKeyId ||
    !resolved.secretAccessKey ||
    !resolved.bucketName ||
    !resolved.publicUrl
  ) {
    return null;
  }
  return {
    accountId: resolved.accountId,
    endpointHost: resolved.endpointHost,
    endpointUrl: resolved.endpointUrl!,
    region: 'auto',
    accessKeyId: resolved.accessKeyId,
    secretAccessKey: resolved.secretAccessKey,
    bucketName: resolved.bucketName,
    publicUrl: resolved.publicUrl,
  };
}

function shouldBypassProxy(hostname: string, noProxyRaw?: string): boolean {
  const noProxy = String(noProxyRaw || '').trim();
  if (!noProxy) return false;
  if (noProxy === '*') return true;
  const hostLower = hostname.toLowerCase();
  return noProxy
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .some((pattern) => {
      if (pattern === hostLower) return true;
      const normalized = pattern.startsWith('.') ? pattern : `.${pattern}`;
      return hostLower.endsWith(normalized);
    });
}

export function createR2HttpsAgent(endpointHost: string): https.Agent {
  const proxyUrl = cleanEnvValue(process.env.HTTPS_PROXY || process.env.https_proxy);
  const noProxy = process.env.NO_PROXY || process.env.no_proxy;

  const tlsOptions: https.AgentOptions = {
    keepAlive: true,
    maxSockets: 16,
    minVersion: 'TLSv1.2',
    maxVersion: 'TLSv1.3',
    servername: endpointHost,
    ALPNProtocols: ['http/1.1'],
  };

  if (proxyUrl && !shouldBypassProxy(endpointHost, noProxy)) {
    return new HttpsProxyAgent(proxyUrl, {
      keepAlive: true,
      minVersion: 'TLSv1.2',
      maxVersion: 'TLSv1.3',
      servername: endpointHost,
      ALPNProtocols: ['http/1.1'],
    }) as unknown as https.Agent;
  }

  return new https.Agent(tlsOptions);
}

export function createR2S3Client(config: R2Config): S3Client {
  const httpsAgent = createR2HttpsAgent(config.endpointHost);
  return new S3Client({
    region: 'auto',
    endpoint: config.endpointUrl,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    maxAttempts: 3,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    requestHandler: new NodeHttpHandler({
      httpsAgent,
      connectionTimeout: 12_000,
      requestTimeout: 30_000,
    }),
  });
}

export type R2S3ClientFactory = (config: R2Config) => Pick<S3Client, 'send'>;
let customR2ClientFactory: R2S3ClientFactory | null = null;

export function setR2ClientFactoryForTest(factory: R2S3ClientFactory | null): void {
  customR2ClientFactory = factory;
}

function resolveR2Client(config: R2Config): Pick<S3Client, 'send'> {
  return customR2ClientFactory ? customR2ClientFactory(config) : createR2S3Client(config);
}

export function extractErrorDetails(err: unknown): {
  code: string;
  name: string;
  httpStatus?: number;
  message: string;
} {
  if (!err || typeof err !== 'object') {
    return { code: '', name: '', message: String(err || 'Unknown network error') };
  }
  const errObj = err as {
    name?: string;
    code?: string;
    message?: string;
    $metadata?: { httpStatusCode?: number };
    cause?: unknown;
  };
  const cause =
    errObj.cause && typeof errObj.cause === 'object'
      ? (errObj.cause as { code?: string; message?: string })
      : null;

  const code = String(errObj.code || cause?.code || '');
  const name = String(errObj.name || '');
  const httpStatus = errObj.$metadata?.httpStatusCode;
  const parts = [errObj.message, cause?.message].filter(Boolean);
  return {
    code,
    name,
    httpStatus,
    message: parts.join(' - ') || 'Unknown network error',
  };
}

export class UpstreamStorageError extends Error {
  public readonly statusCode: number;
  public readonly errorCode?: string;

  constructor(message: string, statusCode = 502, errorCode?: string) {
    super(message);
    this.name = 'UpstreamStorageError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export function classifyR2Error(
  err: unknown,
  config: R2Config,
  operation: 'upload' | 'delete' | 'probe'
): UpstreamStorageError {
  const details = extractErrorDetails(err);
  const combined = `${details.code} ${details.name} ${details.message}`.toLowerCase();

  if (
    combined.includes('handshake failure') ||
    combined.includes('tls_alert_handshake_failure') ||
    combined.includes('ssl alert number 40') ||
    combined.includes('alert 40') ||
    combined.includes('ssl3_read_bytes') ||
    combined.includes('tlsv1 alert') ||
    combined.includes('err_ssl_protocol_error') ||
    combined.includes('cert_altname_invalid') ||
    combined.includes('hostname/ip does not match') ||
    combined.includes('eproto')
  ) {
    return new UpstreamStorageError(
      `Cloudflare R2 SSL/TLS handshake failed for ${config.endpointHost} (${details.code || 'TLS_HANDSHAKE_FAILURE'}). Verify that R2_ACCOUNT_ID is your exact 32-character Cloudflare Account ID (no quotes or bucket prefix), R2_ENDPOINT is canonical https://${config.accountId || 'ACCOUNT_ID'}.r2.cloudflarestorage.com, and R2 is active on the account.`,
      502,
      details.code || 'ERR_SSL_TLS_ALERT_HANDSHAKE_FAILURE'
    );
  }

  if (
    combined.includes('cert_has_expired') ||
    combined.includes('err_tls_cert') ||
    combined.includes('unable_to_verify_leaf_signature')
  ) {
    return new UpstreamStorageError(
      `Cloudflare R2 TLS certificate verification failed for ${config.endpointHost} (${details.code || 'TLS_CERT_ERROR'}). Check server clock and R2 endpoint URL (${config.endpointUrl}).`,
      502,
      details.code || 'TLS_CERT_ERROR'
    );
  }

  if (
    details.httpStatus === 401 ||
    details.httpStatus === 403 ||
    combined.includes('invalidaccesskeyid') ||
    combined.includes('signaturedoesnotmatch') ||
    combined.includes('accessdenied')
  ) {
    return new UpstreamStorageError(
      `Cloudflare R2 authentication failed (HTTP ${details.httpStatus || 403}${details.name ? ` - ${details.name}` : ''}). Verify R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and Object Read & Write permissions for bucket "${config.bucketName}".`,
      502,
      details.name || 'R2_AUTH_ERROR'
    );
  }

  if (details.httpStatus === 404 || combined.includes('nosuchbucket')) {
    return new UpstreamStorageError(
      `Cloudflare R2 bucket "${config.bucketName}" was not found at ${config.endpointUrl}. Verify R2_BUCKET_NAME matches your bucket exactly.`,
      502,
      'NoSuchBucket'
    );
  }

  if (
    combined.includes('enotfound') ||
    combined.includes('eai_again') ||
    combined.includes('econnrefused') ||
    combined.includes('etimedout') ||
    combined.includes('timeout')
  ) {
    return new UpstreamStorageError(
      `Cloudflare R2 ${operation} network connection failed for ${config.endpointHost}: ${details.code || details.message}. Verify outbound HTTPS connectivity to Cloudflare R2.`,
      502,
      details.code || 'R2_NETWORK_ERROR'
    );
  }

  return new UpstreamStorageError(
    `Cloudflare R2 ${operation} failed (${details.httpStatus ? `HTTP ${details.httpStatus}` : details.code || details.name || 'S3_ERROR'}): ${details.message}`,
    502,
    details.code || details.name || 'R2_ERROR'
  );
}

export async function probeR2Connection(): Promise<R2ProbeResult> {
  const config = getR2Config();
  if (!config) {
    const status = getR2DiagnosticStatus();
    return {
      ok: false,
      endpointUrl: status.endpointUrl,
      region: 'auto',
      bucketName: status.bucketName,
      message: `Cloudflare R2 is not configured. Missing: ${status.missingFields.join(', ')}.`,
      errorCode: 'R2_NOT_CONFIGURED',
    };
  }

  const client = resolveR2Client(config);
  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucketName }));
    return {
      ok: true,
      endpointUrl: config.endpointUrl,
      region: 'auto',
      bucketName: config.bucketName,
      message: `Connected to Cloudflare R2 bucket "${config.bucketName}" via ${config.endpointUrl} (region: auto).`,
    };
  } catch (err) {
    const mapped = classifyR2Error(err, config, 'probe');
    return {
      ok: false,
      endpointUrl: config.endpointUrl,
      region: 'auto',
      bucketName: config.bucketName,
      message: mapped.message,
      errorCode: mapped.errorCode,
    };
  }
}

export interface StoredMediaResult {
  url: string;
  storage: 'r2' | 'local';
  folder: MediaFolder;
  filename: string;
  objectKey: string;
  mime: string;
  bytes: number;
  uploadedAt: string;
}

export async function saveUploadedMedia(params: {
  buffer: Buffer;
  folderInput?: string;
}): Promise<StoredMediaResult> {
  const { buffer, folderInput } = params;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty media payload received.');
  }

  const folder = sanitizeMediaFolder(folderInput);
  if (folder === 'fonts') {
    const detectedFont = detectFontMagicBytes(buffer);
    if (!detectedFont) {
      throw new Error(
        'Invalid font file. Only valid TTF, OTF, WOFF, and WOFF2 font files are supported.'
      );
    }
    if (buffer.length > MAX_FONT_BYTES) {
      throw new Error('Font file exceeds the 10MB maximum upload size.');
    }
    return persistDetectedMedia({ buffer, folder, detected: detectedFont });
  }

  const isIconFolder =
    folder === 'icons' ||
    folder === 'menu-icons' ||
    folder === 'service-logos' ||
    folder === 'categories';
  const detected =
    detectImageMagicBytes(buffer) ||
    (isIconFolder ? detectSvgIconBuffer(buffer) : null) ||
    detectVideoMagicBytes(buffer);
  if (!detected) {
    throw new Error(
      isIconFolder
        ? 'Invalid icon file. Only PNG, JPG, JPEG, WEBP, GIF, and safe SVG files are supported.'
        : 'Invalid media file. Only PNG, JPG, JPEG, WEBP, GIF images and MP4 videos are supported.'
    );
  }

  if (detected.kind === 'image' && buffer.length > MAX_MEDIA_BYTES) {
    throw new Error('Image exceeds the 8MB maximum upload size.');
  }
  if (detected.kind === 'video' && buffer.length > MAX_VIDEO_BYTES) {
    throw new Error('MP4 video exceeds the 50MB maximum upload size.');
  }

  return persistDetectedMedia({ buffer, folder, detected });
}

export async function saveCustomerOrderAttachment(params: {
  buffer: Buffer;
}): Promise<StoredMediaResult> {
  const { buffer } = params;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Empty attachment payload received.');
  }

  const detected =
    detectImageMagicBytes(buffer) ||
    detectVideoMagicBytes(buffer) ||
    detectPdfMagicBytes(buffer);
  if (!detected) {
    throw new Error(
      'Invalid attachment file. Only PNG, JPG, JPEG, WEBP, GIF images, MP4 videos, and PDF files are supported.'
    );
  }

  const maxAllowed = detected.kind === 'video' ? MAX_VIDEO_BYTES : MAX_MEDIA_BYTES;
  if (buffer.length > maxAllowed) {
    throw new Error(
      detected.kind === 'video'
        ? 'MP4 video exceeds the 50MB maximum upload size.'
        : 'Attachment exceeds the 8MB maximum upload size.'
    );
  }

  return persistDetectedMedia({ buffer, folder: 'order-uploads', detected });
}

async function persistDetectedMedia(params: {
  buffer: Buffer;
  folder: MediaFolder;
  detected: DetectedMediaType;
}): Promise<StoredMediaResult> {
  const { buffer, folder, detected } = params;
  const randomId = crypto.randomBytes(6).toString('hex');
  const filename = `${Date.now()}-${randomId}.${detected.ext}`;
  const objectKey = `${folder}/${filename}`;
  const uploadedAt = new Date().toISOString();

  const r2Config = getR2Config();
  if (r2Config) {
    const client = resolveR2Client(r2Config);
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: r2Config.bucketName,
          Key: objectKey,
          Body: buffer,
          ContentLength: buffer.length,
          ContentType: detected.mime,
          CacheControl: 'public, max-age=300, stale-while-revalidate=600, must-revalidate',
        })
      );
    } catch (err) {
      throw classifyR2Error(err, r2Config, 'upload');
    }

    return {
      url: `${r2Config.publicUrl}/${objectKey}`,
      storage: 'r2',
      folder,
      filename,
      objectKey,
      mime: detected.mime,
      bytes: buffer.length,
      uploadedAt,
    };
  }

  const uploadRoot = getUploadRootDir();
  const safePath = resolveSafeUploadPath(folder, filename, uploadRoot);
  if (!safePath) {
    throw new Error('Failed to allocate safe upload destination.');
  }
  await fs.promises.mkdir(path.dirname(safePath), { recursive: true });
  await fs.promises.writeFile(safePath, buffer);

  return {
    url: `/media/${folder}/${filename}`,
    storage: 'local',
    folder,
    filename,
    objectKey,
    mime: detected.mime,
    bytes: buffer.length,
    uploadedAt,
  };
}

export async function deleteUploadedMediaUrl(rawUrl: string): Promise<boolean> {
  const trimmed = String(rawUrl || '').trim().split(/[?#]/)[0];
  if (!trimmed) return false;

  const localMatch = /^\/media\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9._-]+)$/.exec(trimmed);
  if (localMatch) {
    const [, folder, filename] = localMatch;
    const safePath = resolveSafeUploadPath(folder, filename);
    if (!safePath) return false;
    try {
      await fs.promises.unlink(safePath);
      return true;
    } catch {
      return false;
    }
  }

  const r2Config = getR2Config();
  if (r2Config && trimmed.startsWith(`${r2Config.publicUrl}/`)) {
    const objectKey = trimmed.slice(r2Config.publicUrl.length + 1);
    const keyParts = /^([a-z0-9-]+)\/([a-zA-Z0-9._-]+)$/.exec(objectKey);
    if (!keyParts || !(ALLOWED_MEDIA_FOLDERS as readonly string[]).includes(keyParts[1])) {
      return false;
    }
    const client = resolveR2Client(r2Config);
    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: r2Config.bucketName,
          Key: objectKey,
        })
      );
      return true;
    } catch (err) {
      const details = extractErrorDetails(err);
      if (details.httpStatus === 404 || details.name === 'NoSuchKey') {
        return true;
      }
      throw classifyR2Error(err, r2Config, 'delete');
    }
  }

  return false;
}
