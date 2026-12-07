/**
 * Cloudflare R2 Storage Service (S3-compatible) using native Node.js crypto and fetch.
 * 
 * Required Environment Variables (.env):
 * R2_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
 * R2_ACCESS_KEY_ID=<YOUR_ACCESS_KEY>
 * R2_SECRET_ACCESS_KEY=<YOUR_SECRET_KEY>
 * R2_BUCKET_NAME=lorek-media
 * R2_PUBLIC_URL=https://media.lorek.app (optional public domain or R2 public dev URL)
 */

const crypto = require('crypto');
const { URL } = require('url');
const { logger } = require('../config/logger');

const ENDPOINT = process.env.R2_ENDPOINT;
const ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID;
const SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY;
const BUCKET_NAME = process.env.R2_BUCKET_NAME || 'lorek-media';
const PUBLIC_URL = process.env.R2_PUBLIC_URL;

// Helper: Hmacsha256
function hmac(key, string) {
  return crypto.createHmac('sha256', key).update(string, 'utf8').digest();
}

function hash(string) {
  return crypto.createHash('sha256').update(string, 'utf8').digest('hex');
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

/**
 * Upload a file buffer to Cloudflare R2
 * @param {Buffer} buffer - File buffer
 * @param {String} key - Object key (e.g. audio/IZON/word123-123456.m4a)
 * @param {String} contentType - MIME type (default audio/m4a)
 * @returns {Promise<String>} Public or endpoint URL of uploaded file
 */
async function uploadAudio(buffer, key, contentType = 'audio/m4a') {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
    throw new Error('R2 storage configuration missing in environment variables.');
  }

  const cleanKey = key.startsWith('/') ? key.slice(1) : key;
  const canonicalUri = `/${BUCKET_NAME}/${cleanKey}`;
  const uploadUrl = `${ENDPOINT}/${BUCKET_NAME}/${cleanKey}`;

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

  // Return public URL or direct endpoint URL
  if (PUBLIC_URL) {
    const base = PUBLIC_URL.endsWith('/') ? PUBLIC_URL.slice(0, -1) : PUBLIC_URL;
    return `${base}/${cleanKey}`;
  }

  return uploadUrl;
}

/**
 * Delete a file from Cloudflare R2 by key or URL
 * @param {String} keyOrUrl 
 */
async function deleteAudio(keyOrUrl) {
  if (!ENDPOINT || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY || !keyOrUrl) return;

  let cleanKey = keyOrUrl;
  if (keyOrUrl.startsWith('http')) {
    try {
      const parsed = new URL(keyOrUrl);
      // Path is usually /bucket-name/key
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] === BUCKET_NAME) {
        parts.shift();
      }
      cleanKey = parts.join('/');
    } catch (e) {
      logger.warn('Failed to parse R2 URL for deletion:', e);
    }
  }

  cleanKey = cleanKey.startsWith('/') ? cleanKey.slice(1) : cleanKey;
  const canonicalUri = `/${BUCKET_NAME}/${cleanKey}`;
  const deleteUrl = `${ENDPOINT}/${BUCKET_NAME}/${cleanKey}`;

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
  deleteAudio
};
