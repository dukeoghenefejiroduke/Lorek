/**
 * Cloudflare R2 Storage Service (S3-compatible) using native Node.js crypto and fetch.
 * 
 * Required Environment Variables (.env):
 * R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
 * R2_ACCESS_KEY_ID=<YOUR_ACCESS_KEY>
 * R2_SECRET_ACCESS_KEY=<YOUR_SECRET_KEY>
 * R2_BUCKET_NAME=lorek-media                 (public bucket for APPROVED audio only)
 * R2_PRIVATE_BUCKET_NAME=lorek-media-private (non-public bucket for PENDING/REJECTED audio — NO public access / NO r2.dev / NO custom domain)
 * R2_PUBLIC_URL=https://media.lorek.app      (optional public domain attached ONLY to R2_BUCKET_NAME)
 */

const crypto = require('crypto');
const { URL } = require('url');
const { logger } = require('../config/logger');

const ENDPOINT = process.env.R2_ENDPOINT;
const ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const BUCKET_NAME = process.env.R2_BUCKET_NAME || 'lorek-media';
const PUBLIC_URL = process.env.R2_PUBLIC_URL;

function isStrictEnvironment() {
  const env = String(process.env.NODE_ENV || '').trim().toLowerCase();
  return env === 'staging' || env === 'production';
}

function resolvePrivateBucket() {
  const configured = String(process.env.R2_PRIVATE_BUCKET_NAME || '').trim();
  if (configured) {
    return configured;
  }
  if (isStrictEnvironment()) {
    const message = `Private R2 storage refused: R2_PRIVATE_BUCKET_NAME is not set while NODE_ENV=${process.env.NODE_ENV}. Will not fall back to R2_BUCKET_NAME.`;
    logger.error(message);
    throw new Error(message);
  }
  return BUCKET_NAME;
}

if (process.env.R2_ENDPOINT && !String(process.env.R2_PRIVATE_BUCKET_NAME || '').trim()) {
  if (isStrictEnvironment()) {
    logger.error(
      'R2_PRIVATE_BUCKET_NAME is not set in staging/production. Private uploads will fail closed until a separate non-public bucket is configured.'
    );
  } else {
    logger.warn(
      '⚠️ R2_PRIVATE_BUCKET_NAME is not set. Local/dev will fall back to R2_BUCKET_NAME. Configure a separate non-public R2_PRIVATE_BUCKET_NAME bucket (with no r2.dev or custom domain) before staging/production.'
    );
  }
}

// Helper: Hmacsha256
function hmac(key, string) {
  return crypto.createHmac('sha256', key).update(string, 'utf8').digest();
}

function hash(string) {
  return crypto.createHash('sha256').update(string, 'utf8').digest('hex');
}

function getBucketForKey(cleanKey, isPrivateHint = false) {
  if (isPrivateHint || cleanKey.startsWith('private/')) {
    return resolvePrivateBucket();
  }
  return BUCKET_NAME;
}

/**
 * Generate AWS Signature V4 for Cloudflare R2
 */
function getR2Headers(method, canonicalUri, payloadBuffer, datetime, datestamp) {
  const parsedUrl = new URL(ENDPOINT);
  const host = parsedUrl.host;
  
  const payloadHash = hash(payloadBuffer);
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${datetime}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    '', // canonical query string
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const algorithm = 'AWS4-HMAC-SHA256';
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${datestamp}/${region}/${service}/aws4_request`;

  const stringToSign = [
    algorithm,
    datetime,
    credentialScope,
    hash(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`AWS4${SECRET_ACCESS_KEY}`, datestamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  const authorizationHeader = `${algorithm} Credential=${ACCESS_KEY_ID}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    'Authorization': authorizationHeader,
    'x-amz-date': datetime,
    'x-amz-content-sha256': payloadHash,
    'Host': host
  };
}

function extractKey(keyOrUrl) {
  if (!keyOrUrl) return '';
  let cleanKey = String(keyOrUrl);
  if (cleanKey.startsWith('http')) {
    try {
      const parsed = new URL(cleanKey);
      const parts = parsed.pathname.split('/').filter(Boolean);
      const configuredPrivate = String(process.env.R2_PRIVATE_BUCKET_NAME || '').trim();
      if (parts[0] === BUCKET_NAME || (configuredPrivate && parts[0] === configuredPrivate)) parts.shift();
      cleanKey = parts.join('/');
    } catch (e) {
      logger.warn('Failed to parse R2 URL:', e);
    }
  }
  return cleanKey.startsWith('/') ? cleanKey.slice(1) : cleanKey;
}

/**
 * Upload a file buffer to Cloudflare R2
 * @param {Buffer} buffer - File buffer
 * @param {String} key - Object key (e.g. private/pending/IZON/word123-123456.m4a)
 * @param {String} contentType - MIME type (default audio/m4a)
 * @param {Object} options - { isPrivate?: boolean }
 * @returns {Promise<String>} Object key (if private) or public URL (if approved/public)
 */
async function uploadAudio(buffer, key, contentType = 'audio/m4a', options = {}) {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
    throw new Error('R2 storage configuration missing in environment variables.');
  }

  const cleanKey = extractKey(key);
  const isPrivate = options.isPrivate === true || cleanKey.startsWith('private/');
  const targetBucket = getBucketForKey(cleanKey, isPrivate);
  const canonicalUri = `/${targetBucket}/${cleanKey}`;
  const uploadUrl = `${ENDPOINT}/${targetBucket}/${cleanKey}`;

  const now = new Date();
  const datetime = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = datetime.slice(0, 8);

  const headers = getR2Headers('PUT', canonicalUri, buffer, datetime, datestamp);
  headers['Content-Type'] = contentType;
  headers['Content-Length'] = buffer.length.toString();

  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: headers,
    body: buffer
  });

  if (!response.ok) {
    const errorText = await response.text();
    logger.error(`R2 upload failed: ${response.status} ${errorText}`);
    throw new Error(`Failed to upload to R2 storage: ${response.statusText}`);
  }

  // NEVER expose a public URL for private/pending recordings
  if (isPrivate) {
    return cleanKey;
  }

  if (PUBLIC_URL) {
    const base = PUBLIC_URL.endsWith('/') ? PUBLIC_URL.slice(0, -1) : PUBLIC_URL;
    return `${base}/${cleanKey}`;
  }

  return uploadUrl;
}

/**
 * Generate a short-lived presigned GET URL (AWS SigV4) for private reviewer playback
 */
function getSignedAudioUrl(keyOrUrl, expiresInSeconds = 300) {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY || !keyOrUrl) return null;
  const cleanKey = extractKey(keyOrUrl);
  const targetBucket = getBucketForKey(cleanKey, cleanKey.startsWith('private/'));
  const parsedUrl = new URL(ENDPOINT);
  const host = parsedUrl.host;
  const canonicalUri = `/${targetBucket}/${cleanKey}`;
  const now = new Date();
  const datetime = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = datetime.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${datestamp}/${region}/${service}/aws4_request`;
  const expires = Math.max(60, Math.min(3600, Number(expiresInSeconds) || 300));

  const queryParams = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${ACCESS_KEY_ID}/${credentialScope}`],
    ['X-Amz-Date', datetime],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host']
  ].sort((a, b) => a[0].localeCompare(b[0]));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD'
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    datetime,
    credentialScope,
    hash(canonicalRequest)
  ].join('\n');

  const kDate = hmac(`AWS4${SECRET_ACCESS_KEY}`, datestamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  return `${ENDPOINT}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Promote an approved private recording from PRIVATE_BUCKET_NAME to public BUCKET_NAME
 */
async function promotePendingToApproved(privateKeyOrUrl, destKey) {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
    throw new Error('R2 storage configuration missing in environment variables.');
  }
  const sourceKey = extractKey(privateKeyOrUrl);
  const targetKey = extractKey(destKey);
  const sourceBucket = getBucketForKey(sourceKey, true);
  const canonicalUri = `/${BUCKET_NAME}/${targetKey}`;
  const copyUrl = `${ENDPOINT}/${BUCKET_NAME}/${targetKey}`;

  const now = new Date();
  const datetime = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = datetime.slice(0, 8);
  const emptyBuffer = Buffer.from('');
  const headers = getR2Headers('PUT', canonicalUri, emptyBuffer, datetime, datestamp);
  headers['x-amz-copy-source'] = `/${sourceBucket}/${sourceKey}`;

  const response = await fetch(copyUrl, { method: 'PUT', headers });
  if (!response.ok) {
    const errorText = await response.text();
    logger.error(`R2 promote copy failed: ${response.status} ${errorText}`);
    throw new Error(`Failed to promote approved audio: ${response.statusText}`);
  }

  if (PUBLIC_URL) {
    const base = PUBLIC_URL.endsWith('/') ? PUBLIC_URL.slice(0, -1) : PUBLIC_URL;
    return `${base}/${targetKey}`;
  }
  return copyUrl;
}

/**
 * Delete a file from Cloudflare R2 by key or URL
 * @param {String} keyOrUrl
 */
async function deleteAudio(keyOrUrl) {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY || !keyOrUrl) return;

  const cleanKey = extractKey(keyOrUrl);
  const targetBucket = getBucketForKey(cleanKey, cleanKey.startsWith('private/'));
  const canonicalUri = `/${targetBucket}/${cleanKey}`;
  const deleteUrl = `${ENDPOINT}/${targetBucket}/${cleanKey}`;

  const now = new Date();
  const datetime = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = datetime.slice(0, 8);

  const emptyBuffer = Buffer.from('');
  const headers = getR2Headers('DELETE', canonicalUri, emptyBuffer, datetime, datestamp);

  const response = await fetch(deleteUrl, {
    method: 'DELETE',
    headers: headers
  });

  if (!response.ok && response.status !== 404) {
    logger.warn(`R2 delete failed: ${response.status} ${response.statusText}`);
  }
}

module.exports = {
  uploadAudio,
  deleteAudio,
  getSignedAudioUrl,
  promotePendingToApproved,
  extractKey,
  hasSeparatePrivateBucket: () => Boolean(process.env.R2_PRIVATE_BUCKET_NAME && process.env.R2_PRIVATE_BUCKET_NAME !== BUCKET_NAME)
};
